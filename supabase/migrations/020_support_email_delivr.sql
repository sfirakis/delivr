-- 020: the platform support address is Delivr's own mailbox (forms & email audit, 19/12/2026).
-- 011b had set it to hello@auditbnb.com (another product). notify-order copies this address on
-- order emails and uses it as Reply-To, and the store help page shows it.
-- Changes only that one value, only while it is still the old one (an admin edit is kept).
-- Sends nothing and changes no sending configuration.
update public.platform_settings
   set support_email = 'delivr@actionweb.gr'
 where id = 1
   and support_email = 'hello@auditbnb.com';
