# Envío de comprobantes por email

Objective: implement `specs/01-envio-comprobantes-por-email.md` (approved) across backend and frontend.
Branch: `feat/spec-01-envio-comprobantes-email` in both repos. Delivery: one PR per repo. Runners: backend `npx jest`, frontend `npx vitest run`.

## Specs

The approved spec `specs/01-envio-comprobantes-por-email.md` is the source of truth. Read it in full. Summary of requirement IDs:

- S1: `POST /api/comprobantes/enviar` (multipart: `file`, `tipo`, `destinatarios`, `cliente`, `periodo`) sends the PDF through Gmail SMTP (nodemailer). Responses 201/400/401/502/503 exactly as the spec's "Respuestas" table.
- S2: protect the endpoint with the existing `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`); existing endpoints keep their current authentication.
- S3: subjects `Comprobante de pago – {cliente} – {periodo}` / `Comprobante de servicios – {cliente} – {periodo}`; plain-text Spanish body; attachment keeps original filename.
- S4: env vars `GMAIL_USER`, `GMAIL_APP_PASSWORD`, optional `MAIL_FROM`; missing → 503 `Envío de correo no configurado`; Gmail/SMTP failure → 502 `No se pudo enviar el correo`.
- S5: README documents env vars and endpoint.
- S6: frontend inputs «Correo destinatario» and «Correo destinatario 2 (opcional)» on `/comprobante-pago` and `/comprobante-servicios`; optional, validated, deduplicated.
- S7: click → validate → generate and download PDF → send same PDF only if recipients exist; «Enviando correo...» while sending; «Comprobante enviado a {emails}» or «El PDF se descargó, pero no se pudo enviar el correo».
- S8: PDF generation/download behavior and existing tests unchanged.

## Tasks

| ID  | Specs  | Route  | Status | Evidence |
| --- | ------ | ------ | ------ | -------- |
| T1  | S2     | inline | done   | 8b3ffbb added a duplicate guard; reverted to the existing guard in the verification-fix commit |
| T2  | S1,S3,S4 | inline | done | RED: 3 suites missing modules → GREEN; backend 5d02e3f |
| T3  | S5     | inline | done   | README env + endpoint; backend 5d02e3f |
| T6  | S1,S4,S5 | inline | done | Provider switch Resend → Gmail SMTP; RED: `Cannot find module 'resend'` after uninstall → GREEN 28/28 |
| T4  | S8,S7  | inline (frontend) | done | RED: `expected undefined to be Blob{}` → GREEN; frontend b439fd7 |
| T5  | S6,S7  | inline (frontend) | done | RED: 14 page tests + lib tests → GREEN; frontend e17cb8d |

Route evidence: writes run inline; backend and frontend are sequential because the frontend consumes the backend contract and each unit is small. Risk: item 2 (auth guard on a new endpoint) and item 5 (new dependency `nodemailer`) → one independent verifier at feature end.

## Log

- L1 (2026-12-19, user, verbatim): "Este repositorio en el área de https://hostalmayelewoo.netlify.app/comprobante-servicios Se generen comprobantes de servicio. Quiero hacer una implementación la cual En el formulario se puede ingresar un correo del destinatario a quien se le está haciendo el comprobante. que se puedan ingresar máximo hasta dos correo. Y cuando se haga clic en el botón de generar el comprobante, este mismo sea enviado al correo colocado en el destino y se descargue automáticamente en el navegador para que se guarde en el ordenador de manera local. y también implementarlo para este endpoint. https://hostalmayelewoo.netlify.app/comprobante-pago"
- L2 (2026-12-19, user, verbatim): "ok dale el flujo ccompleto No te pares por mí. Comitea lo que tengas que comitear. Haz el flujo completo del desarrollo, haz las pruebas y haz el mismo PR para que yo lo revise. Dale para adelante, no te pares."
- L3: Backend branched from `origin/master` (0ad4d68). Local branch `fix/cors-netlify-previews` (commit 4adec2c, unpushed) is NOT included.
- L4: Backend checks: `npx jest` 6 suites / 25 tests green; `tsc --noEmit` clean; `nest build` ok; eslint clean on new files (repo baseline has pre-existing lint errors elsewhere).
- L5: Frontend checks: `npx vitest run` 41 files / 460 tests green (baseline 40/435); `vite build` ok; Playwright full suite 187/188 (the 1 failure, `redirects` dashboard-calculator for admin, passes in isolation with and without this change: load flake); new e2e proves the emailed attachment is byte-identical to the downloaded PDF.
- L6: Gotcha: Vitest treats a function returned from `beforeEach` as teardown; `beforeEach(() => mock.mockResolvedValue(x))` returns the mock and calls it after every test. Use braces.
- L7: Deviation note: the frontend production backend is Vercel (`src/lib/apiConfig.js`), not Render; the SMTP-port rationale still favors Resend's HTTP API.
- L8: Independent verifier (backend): S1-S5 met, no blockers. Finding: `master` (after PR #2) already had `src/auth/guards/jwt-auth.guard.ts` with `@Public` support; the new `JwtStrategy`/`JwtAuthGuard` duplicated it. Fix: removed them, restored `auth.module.ts`, `ComprobantesModule` provides the existing guard (same pattern as `CalculosMedidorModule`). This also removes the new fail-at-boot behavior without `JWT_SECRET`. Spec text updated (S2, plan step 2, criteria wording). Verifier probes added as regression tests (other secret, expired, non-Bearer scheme, unauthenticated 6 MB upload never reaches multer, duplicates counted after dedup, tipo/cliente messages, empty RESEND_API_KEY). Backend `npx jest` 6 suites / 28 tests green.
- L9: Known advisory: a file of exactly 5 MiB is rejected (busboy treats reaching the limit as exceeding it). Receipts are far smaller.
- L10: Native review assessment (RDD on): backend base 0ad4d68 → `medium`, `review_due: false` (`under_budget`); frontend base 9615190 → `medium`, `review_due: false` (`under_budget`). No native review started.
- L11: PRs opened: backend https://github.com/JoseR-Vargas/HostalM-Back/pull/3, frontend https://github.com/JoseR-Vargas/HostalM-Front/pull/18. Next: user review; before deploy set `RESEND_API_KEY` + `MAIL_FROM` (verified Resend domain) on the backend host, deploy backend before frontend.
- L12 (2026-12-19, user, verbatim): "Esto no podemos hacerlo con Google. Así como yo tengo mi aplicación de reservas de Booking, que es gratis, no tengo que comprar ningún dominio."
- L13: Verified: BookingApp_Back sends via Gmail SMTP (`smtp.gmail.com:587`, `GMAIL_USER`/`GMAIL_APP_PASSWORD`) on Vercel; this backend is on Vercel too (frontend `apiConfig.js`), and Vercel only blocks port 25. The original "Render blocks SMTP" premise was wrong.
- L14 (2026-12-19, user, verbatim): "si haz el cambio"
- L15: Switched `MailService` to nodemailer 10 (own types; `resend` removed): `smtp.gmail.com:587` STARTTLS, 10 s timeouts, awaited send, `MAIL_FROM` optional (default `"Hostal Mayelewoo" <GMAIL_USER>`). Endpoint contract and frontend unchanged. Spec S4/decisions/risks and README updated.
- L16 (2026-12-19, user, verbatim): "el correo no llego, debbuguea el odigo a ver en que esta fallando. ya hice merge de los cambios. prueba en local primero luego que debuguees usa playwrgiht en el navegadore, levanta los proyectos. y el button que te pase en el captuyre, colocale enviar y descargar pdf"
- L17 (2026-12-19, user, verbatim): "la contraseña de google la genera con un espaciado asi la tengo en el .env y en vercel"
- L18: Local debug: nodemailer `verify()` against smtp.gmail.com:587 OK with the spaced app password; local `POST /api/comprobantes/enviar` → 201 with Gmail messageId; Playwright on local frontend + backend: login → form → download → 201 → banner «Comprobante enviado a hostalmayelewoo@gmail.com». Production (public, unauthenticated probes only): backend endpoint deployed (401 without token), Netlify bundle contains the new form and points to the Vercel backend. Code works; the production failure is environmental and needs an authenticated production test or the user's banner/log evidence.
- L19: Hardening: `MailService` trims `GMAIL_USER` and strips all whitespace from `GMAIL_APP_PASSWORD` (Google displays it with spaces; pasted values may carry newlines). Payment button label changed to «Enviar y Descargar PDF». Backend jest 29 green; frontend vitest 460 green (DatePickerField flake once, untouched), e2e receipts 22/22.

- L20 (2026-12-19, user, verbatim): "Te autorizo a hacer una prueba real contra producción."
- L21: Production test: login 201; `POST /api/comprobantes/enviar` → 201 in ~1 s with Gmail messageId; CORS preflight from https://hostalmayelewoo.netlify.app → 204 with Authorization allowed. Production delivery works; the earlier failure was most likely a send before the Vercel redeploy with the Gmail variables, a self-send that Gmail shows only in Sent, or spam.
- L22 (2026-12-19, user, verbatim): "si, llegan al spam, por que es ? de que manera se puede hacer que no llegue al spam"
- L23: Diagnosis: local SMTP verify OK, Gmail `250 2.0.0 OK`, endpoint 201; test mails land in Spam (new Gmail sender with no reputation, text-only automated mail with PDF, generic subject). Authentication is not the cause (Gmail signs DKIM/SPF).
- L24 (2026-12-19, user, verbatim): "si dale"
- L25: Deliverability changes: HTML body (client/period escaped) alongside plain text, `Reply-To` (`MAIL_REPLY_TO` or `GMAIL_USER`), subject `Hostal Mayelewoo – Comprobante de {tipo} {periodo} – {cliente}`, log of Gmail `accepted`/`rejected`/`response`. RED 8 failing → GREEN backend jest 32. Spec and README updated. Spam placement is reduced, not eliminated; recipients marking «No es spam» weighs most.
