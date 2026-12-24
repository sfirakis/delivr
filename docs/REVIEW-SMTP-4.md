# Review 4: SMTP email μετά τη διόρθωση του Review 3 (fix/email-smtp @ 8042b4a)

> Σημείωση (24/12/2026): η migration των claims λέγεται πλέον `021_order_email_claims.sql`. Η διεύθυνση υποστήριξης είναι η `020_support_email_delivr.sql` του master (live από 19/12). Οι αριθμοί 020/021 παρακάτω είναι οι παλιοί.

Ανεξάρτητος έλεγχος, 21/11/2026. Βάση: `origin/master` 021f7e1. Μόνο ανάγνωση, εκτός από αυτό το αρχείο.

## Ετυμηγορία: **ΕΤΟΙΜΟ ΓΙΑ MERGE**

Τα 2 σοβαρά του Review 3 διορθώθηκαν. Build, lint και tests πράσινα. Το merge, οι migrations και το deploy
των functions **δεν στέλνουν κανένα email**. Η αποστολή ανάβει μόνο όταν μπουν τα `SMTP_*`, και αυτό θέλει
πρώτα το γραπτό OK του George (`hq/GEORGE_RULES.md` §3). Μένουν 3 μικρά, κανένα δεν μπλοκάρει:

1. `docs/EMAIL-SMTP.md:26-29`: η «σειρά βημάτων» λέει 020 → secrets → deploy και **δεν αναφέρει την 021**.
   Το `SMTP-DEPLOY.md` (που είναι ο οδηγός του deploy) το λέει σωστά. Να μπει μια γραμμή «και η 021 πριν
   τα secrets» και να γραφτεί ότι τα secrets θέλουν το OK του George, όπως στο `SMTP-DEPLOY.md`.
2. `src/lib/contact.ts:9-11`: το σχόλιο λέει ακόμα ότι το `support_email` στο live είναι `hello@auditbnb.com`
   και ότι η αλλαγή είναι «ξεχωριστή απόφαση». Μετά την 021 είναι παλιό. Μόνο σχόλιο.
3. Η 021 αλλάζει και ό,τι **βλέπει ο επισκέπτης**: το κουμπί email στη σελίδα του καταλύματος
   (`src/guest/pages/PropertyHomePage.tsx:160-161`) και η σελίδα βοήθειας (`src/help/HelpPage.tsx:127`) θα
   δείχνουν `delivr@actionweb.gr` αντί για `hello@auditbnb.com`. Είναι βελτίωση και δεν στέλνει μήνυμα, αλλά
   να το ξέρει το HQ ότι φαίνεται στο live μόλις τρέξει η migration.

Πρόταση για το OK του George: μαζί με το αίτημα να του δειχτούν τα 3 κείμενα (κατάστημα, πελάτης, αλλαγή
κατάστασης) με ένα δοκιμαστικό email στο `sfirakis@gmail.com`, ώστε να εγκρίνει και το κείμενο, όχι μόνο την
ενεργοποίηση.

## 1. Τα 2 σοβαρά του Review 3

| Εύρημα | Κατάσταση | Πού |
|---|---|---|
| Κάθε παραγγελία πήγαινε στο `hello@auditbnb.com` (To και Reply-To) | **Διορθώθηκε** | Migration `supabase/migrations/021_support_email_delivr.sql:14-19`: `support_email = 'delivr@actionweb.gr'` μόνο αν είναι κενό ή το παλιό του AuditBnb, idempotent. `notify-order/index.ts:303`: το αντίγραφο της πλατφόρμας πάει ως `bcc`, το `To` έχει μόνο το κατάστημα (+ ιδιοκτήτη αν είναι ενεργό, `:300-301`). `:305`: το «Απάντηση» του καταστήματος πάει στον πελάτη. `:335`: το «Απάντηση» του πελάτη πάει στο κατάστημα· το support μόνο ως εφεδρικό. `_shared/mailer.ts:88-92, 118, 135`: Bcc και στα δύο providers, και αν το Bcc είναι ίδιο με κάποιον του To, πετιέται. Test «bcc: platform copy is a hidden recipient, not in To» πράσινο. |
| Τα secrets άναβαν αυτόματη αποστολή χωρίς OK του George | **Διορθώθηκε** | `docs/SMTP-DEPLOY.md:8-14` και `:42`: τα secrets **μόνο μετά το γραπτό OK του George**· merge, migrations και deploy γίνονται πριν, γιατί χωρίς secrets δεν φεύγει τίποτα. `docs/EMAIL-SMTP.md:79-80` το ίδιο. Η φράση «δεν ρωτάμε τον George» δεν υπάρχει πια. |

Και τα μεσαία/μικρά του Review 3:
- 401 στο `send-notification`: οδηγίες ελέγχου στο `SMTP-DEPLOY.md:67-76`. ✔
- Ρύθμιση JWT του `notify-order`: καταγραφή πριν (`:22-24`) και έλεγχος μετά (`:58-65`). ✔
- Παραλήπτες που αρνείται ο server: `mailer.ts:123-127` τους επιστρέφει στο `rejected`, και
  `notify-order/index.ts:277` τους γράφει στο `error` του log. Test πράσινο. ✔
- Rollback (`SMTP-DEPLOY.md:94-100`), το 019 δεν είναι προϋπόθεση (`:39-40`), δοκιμή σε
  `delivr@actionweb.gr` / `sfirakis@gmail.com` και όχι στο γραφείο (`:79-82`), σημείωση για claim χωρίς log
  (`:102-105`). ✔

## 2. Τι έτρεξε (πραγματικά αποτελέσματα)

| Έλεγχος | Αποτέλεσμα |
|---|---|
| `npm run build` | exit 0, μόνο η γνωστή προειδοποίηση για chunk > 500 kB |
| `npm run lint` | exit 0, 0 warnings |
| `deno check` notify-order, send-notification, `_shared/*.ts` (deno 2.9.6) | exit 0 |
| `deno test --allow-net=127.0.0.1 ... supabase/functions/_shared/` | **17 passed, 0 failed**. Ψεύτικο SMTP στο 127.0.0.1, κανένα πραγματικό email. |

## 3. Κίνδυνοι

- **Καμία αποστολή χωρίς secrets.** `mailer.ts:65-69`: χωρίς `SMTP_HOST/USER/PASS` και χωρίς
  `RESEND_API_KEY` ο provider είναι `none`. Τότε το `notify-order` γράφει μόνο `skipped` (`index.ts:288-292`)
  και το `send-notification` δεν στέλνει τίποτα (`mailer.ts:98`, `send-notification/index.ts:44-48`). Οι 020
  και 021 αλλάζουν μόνο στήλες και μια ρύθμιση, δεν πυροδοτούν τίποτα (οι triggers του `orders` είναι
  `UPDATE OF status`). Προϋπόθεση: στο live να μην υπάρχει ήδη `RESEND_API_KEY` (τα docs λένε ότι δεν υπάρχει·
  να το δει το HQ στη λίστα secrets πριν το deploy, μόνο το όνομα).
- **Μυστικά:** κανένα στο diff με το master. Μόνο ονόματα secrets, ο host, το `delivr@actionweb.gr` και το
  public project ref. `.env.example` με κενό `SMTP_PASS=`. Τα tests έχουν μόνο ψεύτικες τιμές.
- **Διπλά email:** ο atomic claim ανά κανάλι δεν άλλαξε στο 8042b4a (`_shared/order-mail.ts:28-34`:
  `UPDATE … WHERE id AND col IS NULL … select('id')`, fail-closed στο `:57-63`, release μόνο σε αποτυχία
  στο `:66`). Το `notify-order` τον χρησιμοποιεί και για τα δύο κανάλια (`index.ts:312-313, 330-336`). Το admin
  resend αφορά μόνο το κατάστημα. Test «5 parallel calls send exactly 1 store + 1 guest email» πράσινο.
- **Branch ενημερωμένο:** μετά το `git fetch`, το `origin/master` (021f7e1) είναι πρόγονος του HEAD, 0 commits
  πίσω. Το `origin/fix/email-smtp` = HEAD = 8042b4a. Δεν αλλάζει τίποτα έξω από email/docs/migrations 020-021.
