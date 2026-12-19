/**
 * Public contact for shops (/join, the store's help page). One place, so a
 * placeholder never reaches a shop again (the HQ review of 12/11/2026 found
 * only `you@email.com` / `+306900000000` in the live bundle).
 *
 * The mailbox delivr@actionweb.gr is opened by George in cPanel, like the
 * auditbnb@ / staylink@ ones. No phone line until there is a real number.
 *
 * platform_settings.support_email (which notify-order copies on order emails
 * and uses as Reply-To) is the same mailbox since migration 020 (19/12/2026;
 * 011b had set hello@auditbnb.com). An admin can still change it in Settings.
 */
export const DELIVR_CONTACT_EMAIL = 'delivr@actionweb.gr'
