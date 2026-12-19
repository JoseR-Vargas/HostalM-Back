# Envío de comprobantes por email

Objective: implement `specs/01-envio-comprobantes-por-email.md` (approved) across backend and frontend.
Branch: `feat/spec-01-envio-comprobantes-email` in both repos. Delivery: one PR per repo. Runners: backend `npx jest`, frontend `npx vitest run`.

## Specs

The approved spec `specs/01-envio-comprobantes-por-email.md` is the source of truth. Read it in full. Summary of requirement IDs:

- S1: `POST /api/comprobantes/enviar` (multipart: `file`, `tipo`, `destinatarios`, `cliente`, `periodo`) sends the PDF with Resend. Responses 201/400/401/502/503 exactly as the spec's "Respuestas" table.
- S2: JWT guard (`JwtStrategy` + `JwtAuthGuard`) only on that endpoint; existing endpoints keep responding without token.
- S3: subjects `Comprobante de pago – {cliente} – {periodo}` / `Comprobante de servicios – {cliente} – {periodo}`; plain-text Spanish body; attachment keeps original filename.
- S4: env vars `RESEND_API_KEY`, `MAIL_FROM`; missing → 503 `Envío de correo no configurado`; Resend failure → 502 `No se pudo enviar el correo`.
- S5: README documents env vars and endpoint.
- S6: frontend inputs «Correo destinatario» and «Correo destinatario 2 (opcional)» on `/comprobante-pago` and `/comprobante-servicios`; optional, validated, deduplicated.
- S7: click → validate → generate and download PDF → send same PDF only if recipients exist; «Enviando correo...» while sending; «Comprobante enviado a {emails}» or «El PDF se descargó, pero no se pudo enviar el correo».
- S8: PDF generation/download behavior and existing tests unchanged.

## Tasks

| ID  | Specs  | Route  | Status | Evidence |
| --- | ------ | ------ | ------ | -------- |
| T1  | S2     | inline | todo   |          |
| T2  | S1,S3,S4 | inline | todo |          |
| T3  | S5     | inline | todo   |          |
| T4  | S8,S7  | inline (frontend) | todo |  |
| T5  | S6,S7  | inline (frontend) | todo |  |

Route evidence: writes run inline; backend and frontend are sequential because the frontend consumes the backend contract and each unit is small. Risk: item 2 (new auth guard) and item 5 (new dependency `resend`) → one independent verifier at feature end.

## Log

- L1 (2026-12-19, user, verbatim): "Este repositorio en el área de https://hostalmayelewoo.netlify.app/comprobante-servicios Se generen comprobantes de servicio. Quiero hacer una implementación la cual En el formulario se puede ingresar un correo del destinatario a quien se le está haciendo el comprobante. que se puedan ingresar máximo hasta dos correo. Y cuando se haga clic en el botón de generar el comprobante, este mismo sea enviado al correo colocado en el destino y se descargue automáticamente en el navegador para que se guarde en el ordenador de manera local. y también implementarlo para este endpoint. https://hostalmayelewoo.netlify.app/comprobante-pago"
- L2 (2026-12-19, user, verbatim): "ok dale el flujo ccompleto No te pares por mí. Comitea lo que tengas que comitear. Haz el flujo completo del desarrollo, haz las pruebas y haz el mismo PR para que yo lo revise. Dale para adelante, no te pares."
- L3: Backend branched from `origin/master` (0ad4d68). Local branch `fix/cors-netlify-previews` (commit 4adec2c, unpushed) is NOT included.
