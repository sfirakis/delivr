# Delivr Roadmap

**Δύο γραμμές προϊόντος σε μία πλατφόρμα** (απόφαση George 30/10/2026 — μην
το στενέψεις ξανά σε «μόνο καταλύματα»):

- **A. Delivr Stores** — ανοιχτό marketplace + SaaS σαν το efood: όποιο μαγαζί
  θέλει γράφεται μόνο του (`/join`, πακέτο, έγκριση admin)· ο πελάτης διαλέγει
  περιοχή στο `/`, βλέπει ποια μαγαζιά φέρνουν εκεί ή κάνουν take away,
  παραγγέλνει χωρίς λογαριασμό (`/stores/<slug>`). Κάθε μαγαζί έχει και δικό
  του σύνδεσμο (`/store/<slug>`).
- **B. Delivr QR** — ο guest καταλύματος σκανάρει το QR του δωματίου →
  `/qr/<κωδικός>` → τα μαγαζιά της ζώνης του. Αμετάβλητο.

Κοινά: παραγγελία μόνο μέσω `delivr_place_order`, επιβεβαίωση καταστήματος
από tokenized σελίδα χωρίς login (`/s/<token>`), tracking `/t/<token>`.
Έσοδα: **μόνο συνδρομές καταστημάτων, χωρίς προμήθεια** (απόφαση George
30/10/2026, migration 018 — ✅ live 13/11/2026).
Το κατάλυμα (Host Partner) κρατά το 8% του.

## 🎯 Τώρα — Open marketplace (2026-10-30)

- 🔄 **26/12/2026 — Υποχρεωτικές επιλογές και «έως Χ» και στον server (branch `fix/server-required-options`, PR ανοιχτό).**
  Το #32 τα ελέγχει μόνο στην οθόνη. Migration `022_enforce_item_options`: η `delivr_place_order` απορρίπτει
  με `OPTION_REQUIRED` / `TOO_MANY_OPTIONS`, με μήνυμα EL/EN. Τιμές ίδιες. ⬜ Για live: πρώτα το web, μετά η 022.

- 🔄 **23/12/2026 — Ασφάλεια εργαλείων build (branch `chore/security-deps`, PR ανοιχτό).** Vite 5 → 6.4 (κλείνει critical),
  typescript-eslint 6 → 7, `npm audit fix`: 19 → 6 (0 high/critical· production ήδη 0). Διορθώθηκαν 2 τεστ: `test:db`
  κοκκίνιζε από 1/12 (συνδρομή με `started_on` = σήμερα) και το `shop-flow` διάβαζε το καλάθι πριν σχεδιαστεί.

- 🔄 **22/12/2026 — «Ξέχασα κωδικό» (branch `feat/password-reset`, PR ανοιχτό).** Στο `/auth` (κοινή
  σύνδεση admin/καταστημάτων/οδηγών) → email μέσω Supabase Auth (`resetPasswordForEmail`) → `/auth/reset`
  «Νέος κωδικός» (≥10 χαρακτήρες, `updateUser`, μετά `signOut({ scope: 'others' })`). Ίδιο μήνυμα είτε υπάρχει
  λογαριασμός είτε όχι. ⬜ Για live: Redirect URL `https://delivr-ten.vercel.app/auth/reset` + Custom SMTP
  (delivr@actionweb.gr) + ελληνικό template στο Supabase Auth (καμία auth email δεν έχει σταλεί ποτέ ως τώρα).

- ✅ **19/12/2026 — ΔΟΥ για τιμολόγιο + support email (PR #24, 438c5ea).** Το Checkout
  ζητά προαιρετικά ΔΟΥ (custom field `doy`) δίπλα στο ΑΦΜ· το `stripe-webhook` αντιγράφει
  `doy` + `company` στη συνδρομή (μόνο με ΑΦΜ) για τις ανανεώσεις του CentralBilling, timeout 8″,
  σφάλμα = μόνο log. Το ΑΦΜ μένει στα tax_ids του πελάτη. Migration `020_support_email_delivr`
  **στη live βάση 19/12** (`hello@auditbnb.com` → `delivr@actionweb.gr`· backup: η παλιά τιμή,
  updated_at 2026-08-25). ⬜ Οι live `plan-billing`/`stripe-webhook` τρέχουν ακόμα την 57aaee8
  (αδρανείς χωρίς κλειδιά): **redeploy και των δύο μαζί με τα κλειδιά** (`stripe-webhook --no-verify-jwt`).

- 🔄 **Πληρωμή πακέτων με κάρτα (18/11/2026, `feat/plan-billing`, PR ανοιχτό):**
  Stripe Checkout σε subscription mode ανά πακέτο (Pro/Plus/Premium,
  `STRIPE_PRICE_*`, τιμή + ΦΠΑ 24% exclusive), `stripe-webhook` (υπογραφή,
  paid / failed / updated / deleted, αγνοεί ό,τι δεν έχει `app=delivr` —
  κοινός λογαριασμός), customer portal για ακύρωση, metadata για
  CentralBilling (`app=delivr`, `plan`, `store_id` σε session + subscription).
  Migration `019_stripe_plan_billing.sql` (μόνο προσθήκες· ο μηνιαίος
  λογαριασμός του admin και η αυτόματη αλλαγή πακέτου αφήνουν τις συνδρομές
  Stripe). Merchant → Ρυθμίσεις → «Πακέτο & πληρωμή»: «Κάρτα: σύντομα» μέχρι
  να μπουν τα κλειδιά. DB 19/19 (υπογεγραμμένα events), e2e 73/73.
  ⬜ Για live: κλειδιά/Prices/Tax Rate στο Stripe + secrets στο Supabase,
  019 στη βάση, deploy `plan-billing` + `stripe-webhook --no-verify-jwt`,
  webhook endpoint στο Stripe, Customer Portal με ακύρωση.

- ✅ **Ειλικρίνεια 18/11/2026 (fix/qr-demo-label):** τα 5 καταστήματα + 3
  καταλύματα του seed (24/08) δεν είναι πραγματικά. `src/lib/demo.ts` (λίστα
  slugs/κωδικών) → banner «Demo» EL+EN στο `/qr/<κωδικός>`, στη σελίδα
  καταστήματος και στο `/store(s)/<slug>`, σήμα «Demo» αντί για τα ψεύτικα
  αστέρια/κριτικές. Καμία γραμμή της βάσης δεν σβήστηκε. `/join`: κάθε
  επί πληρωμή πακέτο γράφει «Πληρωμή online με κάρτα: σύντομα» μέχρι να
  ανάψει το Stripe (PR `feat/plan-billing`). e2e 71/71, build/lint πράσινα.

- ✅ **Μόνο συνδρομή, καμία προμήθεια (απόφαση George 30/10/2026) — LIVE
  13/11/2026** (PR #8, 097f3a5). Migration `018_subscription_tiers.sql`:
  - ✅ Πακέτα (ίδια ids, τίποτα δεν σβήνεται): Basic 0€ / 15 παραγγελίες τον
    μήνα · Pro 39€ / 100 · **Plus 79€ / 250 (νέο)** · Premium 150€ / 500 ·
    πάνω από 500 «Κατόπιν συμφωνίας». 14 μέρες δοκιμή στα επί πληρωμή. Όλα
    `commission_mode = none` + προεπιλογή πλατφόρμας για καταστήματα `none`.
    Host Partner (κατάλυμα) 8% αμετάβλητο.
  - ✅ Βρέθηκε & διορθώθηκε: η live `delivr_place_order` αγνοούσε το πακέτο
    και χρέωνε σε όλα τα μαγαζιά την προεπιλογή πλατφόρμας (10%, 4 χρεώσεις /
    10,32€ ως τώρα). Τώρα περνά από `delivr_resolve_billing` (ατομική ρύθμιση →
    πακέτο → πλατφόρμα) → 0€ ανά παραγγελία.
  - ✅ Μετρητής μήνα (Europe/Athens, χωρίς ακυρωμένες): στο merchant
    «X / όριο παραγγελίες αυτόν τον μήνα» + banner στο ≥80% και πάνω από το
    όριο. **Οι παραγγελίες δεν μπλοκάρονται ποτέ.**
  - ✅ `delivr_apply_plan_upgrades()` (admin/service/pg_cron): όποιο μαγαζί
    ξεπέρασε το όριο τον προηγούμενο μήνα πάει στο μικρότερο πακέτο που το
    καλύπτει· >500 μόνο σήμανση. Admin → Συνδρομές → «Όρια παραγγελιών» +
    κουμπί «Εφαρμογή αλλαγών πακέτων». Μία αλλαγή/μαγαζί/μήνα (ασφαλές ×2).
  - ✅ **Προσθήκες review marketing 12/11/2026** (`hq/departments/delivr/ONBOARDING_READY.md`):
    (1) η ίδια `delivr_apply_plan_upgrades()` κατεβάζει κιόλας: μικρότερο πακέτο
    που χωρά τον προηγούμενο μήνα (εποχικά μαγαζιά), μόνο μετά από ολόκληρο μήνα
    στο πακέτο, `kind = 'downgrade'`· (2) «Προβολή στην κορυφή» αυτόματα για
    Plus/Premium (`subscription_plans.promoted` → πρώτα σε marketplace και QR
    λίστα), το χειροκίνητο `is_promoted` του admin μένει· (3) `/join`: «Χωρίς
    προμήθεια…», παράδειγμα 1.500 €, «+ ΦΠΑ» (προεπιλογή HQ, απόφαση 4 του
    BILLING_MAP εκκρεμεί), επαφή `delivr@actionweb.gr` (το mailbox το ανοίγει ο
    George)· διόρθωση βοήθειας «ζώνες από τον διαχειριστή». DB 87/87 (tiers 46),
    e2e 70/70.
  - ✅ Πληρωμή «Μετρητά» ή «Κάρτα» (EL+EN) σε QR/link/marketplace: take away
    κάρτα πάντα (ταμείο)· delivery κάρτα μόνο με `stores.accepts_card_on_delivery`
    (ρύθμιση merchant, default off)· έλεγχος και στον server (`CARD_NOT_ACCEPTED`).
    Φαίνεται σε `/s`, POS, `/t`, ticket, email/WhatsApp του `notify-order`.
    Καθόλου χρήματα μέσω πλατφόρμας, κανένα Stripe.
  - ✅ `/join`: 4 πακέτα με όρια + «Πάνω από 500 παραγγελίες; Κατόπιν
    συμφωνίας»· αντί για «online πληρωμή έρχεται σύντομα» → μετρητά ή κάρτα.
  - ✅ Tests: DB 32/32 (+ marketplace 24/24, merchant-status 17/17) σε PGlite ·
    e2e guest 12/12, shop 11/11, market 12/12, join 7/7, merchant-pos 10/10,
    store-confirm 8/8, admin 10/10 · build + lint πράσινα · screenshots
    `docs/screenshots/subscription-tiers/`.
  - ✅ **Live 13/11 (OK George):** έλεγχος live=repo · backup schema
    `backup_20261113` · 018 στη βάση · merge #8 · `notify-order` v2 · Vercel
    READY · live δοκιμή demo: /join 4 πακέτα, παραγγελία μετρητά 0 € προμήθεια,
    κάρτα στο ταμείο, «παραδόθηκε»→πληρωμένη, κάρτα σε delivery χωρίς POS
    απορρίπτεται. Επόμενα: Resend secrets, live δοκιμή Λόλας, όροι μαγαζιού,
    άναμμα marketplace σε μαγαζιά (σήμερα 0 στο `/`). pg_cron είναι
    διαθέσιμο αλλά ΟΧΙ εγκατεστημένο: ή Supabase → Integrations → Cron και
    ξανατρέχει το τελευταίο block της 018, ή το admin πατά το κουμπί κάθε 1η
    του μήνα (πριν την «Έκδοση χρεώσεων»).
  - ⬜ Αποφάσεις George: οι 2 υπάρχουσες συνδρομές κρατούν «κλειδωμένη» τιμή
    (Pro 29€ active, Premium 79€ σε δοκιμή) — να ανέβουν στις νέες τιμές;
    Τα μαγαζιά χωρίς συνδρομή μετράνε ως Basic (15)· στην αυτόματη αλλαγή
    παίρνουν ενεργή συνδρομή χωρίς νέα δοκιμή.

- 🔄 **Απόφαση George 30/10: δύο γραμμές προϊόντος.** Branch
  `feat/open-marketplace` (draft PR) — πλήρες σχέδιο & τι χάθηκε/τι μένει:
  [`docs/RESTORE-PLAN.md`](docs/RESTORE-PLAN.md).
  - ✅ DB: migrations 014 (marketplace RPCs, self-signup) + 015 (φύλαξη admin
    πεδίων) — μόνο προσθήκες, δοκιμασμένες σε πεταχτή PGlite βάση (23/23).
  - ✅ UI: marketplace `/`, `/stores/<slug>`, `/orders`, `/join`· admin
    έγκριση + «Πωλεί από»· merchant «Πού πουλάς» + ζώνες· λογότυπο
    «by ActionWeb».
  - ✅ e2e: guest 12/12, shop 10/10, store-confirm 7/7, admin 8/8,
    market 11/11, join 7/7.
  - ✅ POS μέσω RPC (migration 016 `delivr_merchant_set_order_status`:
    μέλος καταστήματος + επιτρεπτά βήματα), DB 17/17, e2e merchant-pos 7/7.
  - ✅ **Go-live 30/10/2026 (OK George «βγάλ' το»):** 014 → 015 → 016 στη live
    Supabase · merge PR #6 (ad5262c) → Vercel production READY · έλεγχος: `/` =
    αγορά (0 μαγαζιά listed ακόμα), `/qr/SUNSET2A` ίδιο με πριν, `/join` με 3
    πακέτα. ⬜ Άναμμα marketplace στα μαγαζιά από admin.
    ✅ 30/10 (OK George): 017 στο live, τα κείμενα πακέτων χωρίς προμήθεια,
    «Zero Commission» → «Premium»· `/join` ελέγχθηκε. PR #7 (αρχεία) περιμένει
    merge. ⚠ Η χρέωση στη βάση ΔΕΝ άλλαξε ακόμα (στην πράξη 10% σε όλα τα
    μαγαζιά) — τη διορθώνει η 018 παραπάνω.
  - Αποφάσεις, *προεπιλογή HQ — αλλάζει αν πει ο George*:
    - χειροκίνητη έγκριση νέων μαγαζιών;
    - η προμήθεια πλατφόρμας ΔΕΝ φαίνεται στο `/join`, μόνο οι τιμές των
      πακέτων;
    - η επιβεβαίωση email στο Supabase Auth μένει όπως είναι στο live
      (καμία αλλαγή).
  - 🔄 Προϋπήρχε: το `/driver` έγραφε απευθείας στα `orders`, κάτι
    μπλοκαρισμένο από την 011a («permission denied» σε κάθε πάτημα).
    Διόρθωση: driver RPC `delivr_driver_order_action` (migration **023**,
    branch `fix/driver-order-actions`, **δεν έχει μπει στο live**).
    Migration **024** (ίδιο branch): ο διανομέας διάβαζε και το `store_token` της
    παραγγελίας του, δηλαδή μπορούσε να ενεργήσει ως κατάστημα. Τώρα διαβάζει
    μόνο με `delivr_driver_orders`, χωρίς tokens. Η 024 σβήνει και την παλιά
    `store_users_own` της 002 (live δεν υπάρχει, ελέγχθηκε 2/1/2027).
    ⬜ Ο admin δεν μπορεί να ορίσει διανομέα: το Admin → Χρήστες γράφει στο
    `profiles.role`, που η 011a κλειδώνει. Live διανομείς 2/1: 0.
    ⬜ Μένει απόφαση: ο διανομέας βλέπει μόνο όσες του έχουν ανατεθεί, άρα η καρτέλα «Διαθέσιμες» μένει άδεια μέχρι να οριστεί ποιος
    βλέπει ποιες παραγγελίες.

## Status (2026-09-12)

- ✅ **Rebuild 2026-08-25 (PR #2, cloud)**: guest QR flow end-to-end σε live
  Supabase (8 `delivr_*` SECURITY DEFINER RPCs, server-side τιμολόγηση, ζώνες,
  ελάχιστα, extras), store-confirm `/s/:token`, tracking `/t/:token`,
  merchant/driver/admin apps (guarded), συνδρομές + χρεώσεις + στατιστικά
  (migrations 003-010, **applied στο live** `ifgzciraogohycuvujip`).
- ✅ **Deployed**: https://delivr-ten.vercel.app (Vercel `sfirakis-projects/delivr`,
  `app_url` σωστό στο `platform_settings`).
- ✅ **Full QA 2026-09-12**: 7×P0, 9×P1 ευρήματα — πλήρης αναφορά στο session
  log του agent (βλ. `.claude/memory/`).
- ✅ **Security hardening LIVE (migrations 011a/011b, 2026-09-12)**: έκλεισε το
  privilege escalation (profiles role self-update), τα direct writes σε
  orders/order_items (πλέον SELECT-only, γράφει μόνο το RPC), τα anon EXECUTE
  leaks (resolve_billing κ.ά.), διορθώθηκε το `delivr_match_zone` (specificity
  area>postal>city + ακτίνα ως hard limit — verified με το OLIVE3 repro),
  μπήκαν default ωράρια 09:00-23:00 σε όλα τα ενεργά καταστήματα.
- 🔄 **Frontend QA fixes** σε εξέλιξη (branch `claude/qa-frontend-fixes`):
  αφαίρεση legacy fake app (ψεύτικη Visa/«PCI DSS»), root landing, E.164
  τηλέφωνα, favicon/OG/robots, conversion pack (σύνολο στο cart bar, progress
  ελαχίστου, free-delivery upsell, promo field, items στο checkout), /terms.

- ✅ **Standalone stores (2026-09-22)**: κάθε κατάστημα μπορεί να πουληθεί
  μόνο του, χωρίς δικά μας καταλύματα. Δημόσιος σύνδεσμος `/store/<slug>`,
  ο πελάτης διαλέγει περιοχή (ζώνη) και γράφει τη διεύθυνσή του, η
  `delivr_place_order` δέχεται ad-hoc διεύθυνση όταν το κατάστημα έχει
  `standalone_enabled` (migrations 012/013, applied live). Η προμήθεια
  χρεώνεται κανονικά· το `orders.channel = 'store'` ξεχωρίζει τον τζίρο.
- ✅ **Unblocked (2026-09-22)**: admin (`sfirakis@gmail.com`) + σύνδεση
  καταστήματος (`demo@delivr.app` → Souvlaki Corner) στο live, οι δύο
  εκκρεμείς διορθώσεις (διπλή περιοχή στη διεύθυνση, λευκή σελίδα χωρίς env)
  rebased πάνω στο master.

## Εκκρεμή (owner)

- ⬜ **Edge secrets: `RESEND_API_KEY` + `RESEND_FROM`** — το μόνο που μένει
  για να φύγει πραγματικό email. Χωρίς αυτά κάθε παραγγελία γράφει
  `email: skipped` στο `order_dispatch_log` (0 απεσταλμένα ως τώρα).
  Supabase → Edge Functions → Secrets.
- ⬜ Έγκριση διαγραφής των 6 σκουπιδο-καταστημάτων Αθήνας (mojibake seed).
- ⬜ Πραγματικά `order_email` στα καταστήματα (τώρα *@example.com).

## Backlog (μετά το go-live)

- Μετάφραση menu (name_en στήλες) — το κοινό είναι ξένοι τουρίστες.
- Φωτογραφίες προϊόντων/λογότυπα (uploader + Storage bucket).
- Online πληρωμές (Stripe/Viva) — **όχι** (George 30/10): μετρητά ή κάρτα
  απευθείας στο κατάστημα (018).
- Realtime tracking (τώρα polling 20s — το postgres_changes δεν περνά RLS).
- Deploy των υπόλοιπων 5 edge functions (μόνο notify-order είναι deployed).

## Log

- 2026-12-10: Ασφάλεια εξαρτήσεων χωρίς major (branch `chore/npm-audit-fix`, PR #18):
  μόνο `package-lock.json` (react-router 6.30.6, @remix-run/router 1.23.4, ws 8.23.2).
  Ευπάθειες production 4 → 2· μένει η σειρά react-router v6 (high, θέλει v7 major,
  ξεχωριστό PR). `tsc`, `vite build`, `eslint` ✅. Το preview της Vercel δεν έχει
  VITE_SUPABASE_* (μόνο Production), άρα η δοκιμή σαν πελάτης γίνεται τοπικά ή στο live.
- 2026-10-30: Μόνο συνδρομή (018, branch `feat/subscription-tiers`, draft PR):
  Basic/Pro/Plus/Premium 0/39/79/150€ για 15/100/250/500 παραγγελίες, μετρητής
  μήνα + αυτόματη αλλαγή πακέτου, μετρητά ή κάρτα στην παράδοση/ταμείο.
  DB 73/73, e2e 70/70. Όχι live.
- 2026-10-30: Απόφαση George — δύο γραμμές προϊόντος (Delivr Stores
  marketplace+SaaS / Delivr QR). Branch `feat/open-marketplace`: migrations
  014/015 (όχι ακόμα live), marketplace + self-signup + admin έγκριση,
  λογότυπο by ActionWeb, POS μέσω RPC (016), e2e 62/62 + DB 41/41.
- 2026-09-22: Standalone store links (/store/<slug>), ad-hoc διευθύνσεις,
  admin + store user στο live, e2e 37/37, migrations 011a/011b καταγράφηκαν
  στο repo (ήταν μόνο στη βάση).
- 2026-09-12: QA campaign + security 011a/011b + docs επιτέλους committed.
- 2026-08-25: Full rebuild merged (QR-per-property, subscriptions, stats).
- 2026-09-06: Τοπικό repo επανασυνδέθηκε στο GitHub ιστορικό (το .git είχε χαθεί).
