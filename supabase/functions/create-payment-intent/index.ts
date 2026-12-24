// supabase/functions/create-payment-intent/index.ts
// Creates a Stripe PaymentIntent for an order
// Called by: frontend CartPage before checkout — body { orderId } (ΤΙΠΟΤΑ άλλο: ποσό/metadata μόνο από τη βάση)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Stripe from 'https://esm.sh/stripe@14.5.0?target=deno'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
})

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 1. Authenticate user
    const authHeader = req.headers.get('Authorization')!
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // 2. Parse request — ΜΟΝΟ το id της παραγγελίας. Ποσό, νόμισμα και metadata ΔΕΝ έρχονται ποτέ από τον browser:
    //    αλλιώς κάποιος πληρώνει 0,50 € για παραγγελία 50 € ή γράφει metadata (π.χ. app) σε πληρωμή του λογαριασμού μας.
    const { orderId } = await req.json()
    if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderId)) {
      throw new Error('Μη έγκυρη παραγγελία')
    }

    // 3. Η παραγγελία από τη βάση: του ίδιου χρήστη, με κάρτα, απλήρωτη. Το ποσό = orders.total.
    const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: order, error: orderError } = await supabaseAdmin
      .from('orders')
      .select('id, user_id, store_id, total, payment_method, payment_status')
      .eq('id', orderId)
      .single()
    if (orderError || !order || order.user_id !== user.id) throw new Error('Η παραγγελία δεν βρέθηκε')
    if (order.payment_method !== 'card' || order.payment_status !== 'pending') throw new Error('Η παραγγελία δεν πληρώνεται με κάρτα')
    const amount = Math.round(Number(order.total) * 100)
    if (!Number.isFinite(amount) || amount < 50) throw new Error('Μη έγκυρο ποσό') // Stripe minimum 0.50€

    // 4. Get or create Stripe customer
    const { data: profile } = await supabase
      .from('profiles')
      .select('stripe_customer_id, full_name')
      .eq('id', user.id)
      .single()

    let customerId = profile?.stripe_customer_id

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name:  profile?.full_name ?? undefined,
        metadata: { supabase_user_id: user.id },
      })
      customerId = customer.id

      // Save customer ID to profile
      await supabase
        .from('profiles')
        .update({ stripe_customer_id: customerId })
        .eq('id', user.id)
    }

    // 5. Create PaymentIntent — ένα ανά παραγγελία (idempotency), metadata μόνο από τον server.
    //    ΚΑΝΕΝΑ `app`: παραγγελία φαγητού = λεφτά του καταστήματος, ποτέ παραστατικό ActionWeb (CentralBilling → UNMAPPED).
    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: 'eur',
      customer: customerId,
      automatic_payment_methods: { enabled: true },
      metadata: {
        source:           'delivr_order',
        order_id:         order.id,
        store_id:         order.store_id,
        supabase_user_id: user.id,
      },
      // Save card for future use
      setup_future_usage: 'off_session',
    }, { idempotencyKey: `delivr-order-${order.id}-${amount}` })

    return new Response(
      JSON.stringify({
        clientSecret:     paymentIntent.client_secret,
        paymentIntentId:  paymentIntent.id,
        amount:           paymentIntent.amount,
        currency:         paymentIntent.currency,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (err) {
    console.error('create-payment-intent error:', err)
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
