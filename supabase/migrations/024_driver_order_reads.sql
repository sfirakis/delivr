-- ============================================================
-- 024 — Driver app: read own orders through an RPC, not the table
-- ============================================================
-- orders_store_read (004) let a driver SELECT the whole row of an order
-- assigned to them. That row carries store_token, the key of /s/<token>: with
-- it a driver could act as the store (delivr_store_action: reject, move status)
-- and go around the steps of 023. It also carries guest_email, platform_fee and
-- the customer's public_token, which the driver has no use for.
--
--   * delivr_driver_orders() returns the caller's own delivery orders (every open
--     one, and those of the last 24 hours), only with the fields the driver card
--     shows. The address is rebuilt key by key: the stored one also has
--     property_code, which opens the house's page for good,
--   * orders_store_read loses its driver branch. The driver branches of
--     order_items_store_read and order_events_read look the order up under the
--     caller's own RLS, so they stop matching too; /driver reads neither,
--   * store_users_own (002) goes. It had no WITH CHECK, so on a database built
--     from these files any signed-in user could insert themselves as a store's
--     owner. The live database does not have it (checked 2027-01-02): no-op there.
--     Reads stay with store_users_read, writes with store_users_admin_write.
--
-- Not changed: store staff, admins and customers read exactly what they did.
-- A driver who is also store staff keeps the staff access. Free orders are
-- still not listed for drivers (that needs a decision).
--
-- Order: run 023, then 024, then deploy the app. An old /driver tab shows no
-- orders after 024; nothing else reads orders as a driver.
-- Rollback: first put the previous app back (the new /driver calls this function),
-- then the statements below. store_users_own must not come back.
--   DROP POLICY orders_store_read ON orders;
--   CREATE POLICY orders_store_read ON orders FOR SELECT TO authenticated
--     USING (delivr_is_admin() OR delivr_is_store_member(store_id) OR driver_id = auth.uid());
--   DROP FUNCTION delivr_driver_orders();
-- ============================================================

CREATE OR REPLACE FUNCTION delivr_driver_orders()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = v_uid AND p.role = 'driver') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', o.id,
      'order_number', o.order_number,
      'status', o.status,
      'delivery_type', o.delivery_type,
      'guest_name', o.guest_name,
      'guest_phone', o.guest_phone,
      'delivery_address', CASE WHEN o.delivery_address IS NULL THEN NULL ELSE jsonb_build_object(
        'label', o.delivery_address->'label', 'street', o.delivery_address->'street',
        'area', o.delivery_address->'area', 'city', o.delivery_address->'city',
        'floor', o.delivery_address->'floor', 'doorbell', o.delivery_address->'doorbell',
        'notes', o.delivery_address->'notes',
        'lat', o.delivery_address->'lat', 'lng', o.delivery_address->'lng') END,
      'customer_notes', o.customer_notes,
      'total', o.total,
      'delivery_fee', o.delivery_fee,
      'payment_method', o.payment_method,
      'payment_status', o.payment_status,
      'driver_id', o.driver_id,
      'created_at', o.created_at,
      'delivered_at', o.delivered_at,
      'stores', jsonb_build_object(
        'name', s.name, 'address', s.address, 'phone', s.phone, 'lat', s.lat, 'lng', s.lng)
    ) ORDER BY o.created_at DESC)
    FROM orders o JOIN stores s ON s.id = o.store_id
    WHERE o.driver_id = v_uid
      AND o.delivery_type = 'delivery'
      AND (o.created_at >= now() - interval '24 hours' OR o.status NOT IN ('delivered', 'cancelled'))
  ), '[]'::JSONB);
END $$;

REVOKE EXECUTE ON FUNCTION delivr_driver_orders() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION delivr_driver_orders() TO authenticated;

DROP POLICY IF EXISTS "store_users_own" ON store_users;

DROP POLICY IF EXISTS orders_store_read ON orders;
CREATE POLICY orders_store_read ON orders FOR SELECT TO authenticated
  USING (delivr_is_admin() OR delivr_is_store_member(store_id));
