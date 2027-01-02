# Delivr

Delivery & take away πλατφόρμα με **δύο γραμμές προϊόντος** (απόφαση George
30/10/2026 — **μην το στενέψεις ξανά** σε «μόνο καταλύματα»):
**A. Delivr Stores** = ανοιχτό marketplace + SaaS σαν το efood (όποιο μαγαζί
γράφεται μόνο του στο `/join`· ο πελάτης διαλέγει περιοχή στο `/` και
παραγγέλνει χωρίς λογαριασμό) και **B. Delivr QR** = guest καταλύματος
σκανάρει QR → παραγγέλνει από τοπικά καταστήματα. Έσοδα: **μόνο
συνδρομές καταστημάτων** με όριο παραγγελιών/μήνα, χωρίς προμήθεια (George
30/10/2026, migration 018)· πληρωμή πελάτη μετρητά ή κάρτα απευθείας στο
κατάστημα, ποτέ online. Live: https://delivr-ten.vercel.app · Supabase `ifgzciraogohycuvujip`.
Status & εκκρεμότητες: [`ROADMAP.md`](ROADMAP.md) · σχέδιο επαναφοράς:
[`docs/RESTORE-PLAN.md`](docs/RESTORE-PLAN.md).

## Stack

- **Vite + React 18 + TS** SPA (default branch **master**). EL/EN μέσω
  `src/lib/i18n`. React Query + Supabase JS.
- **A. Marketplace** `src/market/**` (routes `/`, `/stores/:slug/*`,
  `/orders`, `/join`) — RPCs `delivr_marketplace_*`, `delivr_public_plans`,
  `delivr_register_store` (migrations 014/015). Το `/stores/:slug` είναι το
  `src/shop/**` σε `market` mode (`shopMode.tsx`, channel `app`).
- **B. QR guest flow** `src/guest/**` (routes `/qr/:code/*`, `/qr` landing,
  `/t/:token`, `/s/:token`) — όλα μέσω `delivr_*` SECURITY DEFINER RPCs
  (migrations 005-007). ΠΟΤΕ τιμολόγηση στον client.
- **Standalone store** `src/shop/**` (route `/store/:slug`): το ίδιο flow για
  κατάστημα χωρίς δικά μας καταλύματα — ο πελάτης γράφει διεύθυνση, η ζώνη
  ελέγχεται με `delivr_match_address` (migrations 012/013). Απαιτεί
  `stores.standalone_enabled`.
- Merchant/Driver/Admin apps: `src/{merchant,driver,admin}` (auth-guarded).
- Edge function `notify-order` (Resend) — μόνο αυτή είναι deployed.

## Run locally

```bash
npm install && npm run dev     # θέλει .env με VITE_SUPABASE_URL/ANON_KEY/VITE_APP_URL
npm run build                  # production build (πρέπει πάντα πράσινο)
```

## Κανόνες

- Γράψιμο παραγγελιών ΜΟΝΟ μέσω `delivr_place_order` — τα orders/order_items
  είναι SELECT-only για clients (security 011a, 2026-09-12). Μην ξαναδώσεις
  ποτέ table-level INSERT/UPDATE σε authenticated.
  Αλλαγές κατάστασης: `delivr_store_action` (token, `/s/<token>`) ή
  `delivr_merchant_set_order_status` (POS, migration 016) ή
  `delivr_driver_order_action` (διανομέας, migration 023). Ο διανομέας διαβάζει
  ΜΟΝΟ με `delivr_driver_orders` (024): ποτέ `store_token` σε διανομέα.
- `profiles.role`/`loyalty_points` αλλάζουν ΜΟΝΟ από service role (011a).
- Το όριο παραγγελιών του πακέτου ΔΕΝ μπλοκάρει ποτέ παραγγελία· η αλλαγή
  πακέτου γίνεται μόνο από `delivr_apply_plan_upgrades()` (018) — ή, για
  συνδρομή με κάρτα, μόνο από το Stripe μέσω `stripe-webhook` →
  `delivr_stripe_apply()` (019). Metadata `app=delivr` (+plan, store_id) σε
  session ΚΑΙ subscription· ΠΟΤΕ `app` σε παραγγελίες πελατών.
- Νέες SQL functions: πάντα `REVOKE EXECUTE ... FROM PUBLIC, anon` (το μάθημα
  των migrations 009/010 που ξανάνοιξαν ό,τι έκλεισε η 008).
- Τηλέφωνα σε E.164 πριν από wa.me/tel.
- Ό,τι βγαίνει στον guest: EL + EN.
- Το `supabase/migrations/` πρέπει να καθρεφτίζει τη live βάση: ό,τι
  εφαρμόζεται με MCP, γράφεται και σε αρχείο (το μάθημα των 011a/011b που
  έζησαν 10 μέρες μόνο στη βάση).

## Project memory

`.claude/memory/MEMORY.md` πρώτα · status στο `ROADMAP.md` · commit & push
μετά από κάθε ενημέρωση (portable across machines).
