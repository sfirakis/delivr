-- ============================================================
-- 023 — Driver app: take an order and move it through an RPC
-- ============================================================
-- Since 011a, clients can only SELECT orders, and order_events never had an
-- INSERT policy, but /driver still wrote to both tables: every press ended in
-- "permission denied for table orders". This is the driver's equivalent of
-- delivr_merchant_set_order_status (016):
--   * the caller must have profiles.role = 'driver' (only the service role can
--     set it, 011a),
--   * 'take' works on an unassigned delivery order the store has accepted;
--     the row lock makes two drivers queue, and the second gets ALREADY_TAKEN,
--   * 'on_the_way' and 'delivered' work only on the driver's own order and only
--     as the next step,
--   * the client sends an order id and an action, nothing else. Timestamps, the
--     order_events row and "cash is paid on delivery" are set here, as in 016.
--     A pending card order (card at the door) also becomes paid on 'delivered',
--     through the trigger trg_card_paid_on_delivery (018).
--
-- 'take' does not change the status, so it writes no order_events row: that
-- table is the status timeline the customer sees on /t/<token>.
--
-- Not changed: who can SEE an order. orders_store_read (004) shows a driver only
-- orders already assigned to them. 024 replaces that read with an RPC; run both.
--
-- Additive only: no existing object is changed or dropped.
-- Rollback: DROP FUNCTION delivr_driver_order_action(UUID, TEXT);
-- ============================================================

CREATE OR REPLACE FUNCTION delivr_driver_order_action(p_order_id UUID, p_action TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  o     orders%ROWTYPE;
  v_new order_status;
  v_ok  BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = v_uid AND p.role = 'driver') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('take', 'on_the_way', 'delivered') THEN
    RAISE EXCEPTION 'BAD_ACTION' USING ERRCODE = '22023';
  END IF;

  -- Two drivers pressing at once queue here; the second reads the first's result.
  SELECT * INTO o FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;

  -- Somebody else's order: say so, and nothing more about it.
  IF o.driver_id IS DISTINCT FROM v_uid THEN
    IF p_action <> 'take' THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    ELSIF o.driver_id IS NOT NULL THEN
      RAISE EXCEPTION 'ALREADY_TAKEN' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF o.status IN ('delivered', 'cancelled') THEN
    RAISE EXCEPTION 'ORDER_CLOSED' USING ERRCODE = '22023';
  END IF;

  -- A double tap on "take": the order is already this driver's.
  IF p_action = 'take' AND o.driver_id = v_uid THEN
    RETURN jsonb_build_object('ok', true, 'status', o.status::TEXT);
  END IF;

  v_ok := o.delivery_type = 'delivery' AND CASE p_action
    WHEN 'take'       THEN o.status IN ('confirmed', 'preparing', 'ready')
    WHEN 'on_the_way' THEN o.status = 'ready'
    WHEN 'delivered'  THEN o.status IN ('on_the_way', 'picked_up')
    ELSE false END;
  IF NOT coalesce(v_ok, false) THEN
    RAISE EXCEPTION 'BAD_TRANSITION' USING ERRCODE = '22023',
      DETAIL = format('%s → %s', o.status, p_action);
  END IF;

  IF p_action = 'take' THEN
    UPDATE orders SET driver_id = v_uid, updated_at = now() WHERE id = o.id;
    RETURN jsonb_build_object('ok', true, 'status', o.status::TEXT);
  END IF;

  v_new := p_action::order_status;
  UPDATE orders SET
    status = v_new,
    picked_up_at = CASE WHEN p_action = 'on_the_way' THEN now() ELSE picked_up_at END,
    delivered_at = CASE WHEN p_action = 'delivered'  THEN now() ELSE delivered_at END,
    payment_status = CASE WHEN p_action = 'delivered' AND payment_method = 'cash'
                          THEN 'paid'::payment_status ELSE payment_status END,
    updated_at = now()
  WHERE id = o.id;

  INSERT INTO order_events (order_id, status, actor) VALUES (o.id, v_new::TEXT, 'driver');

  RETURN jsonb_build_object('ok', true, 'status', v_new::TEXT);
END $$;

REVOKE EXECUTE ON FUNCTION delivr_driver_order_action(UUID, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION delivr_driver_order_action(UUID, TEXT) TO authenticated;
