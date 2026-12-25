# Recibos enviados en la app del inquilino

Objective: implement `specs/19-recibos-enviados-en-la-app-del-inquilino.md` (approved) in backend and frontend.
Branch: `spec-19-recibos-enviados-en-la-app-del-inquilino` in both repos, from master (back 4248528, front 84827f8). Delivery: `single-pr` per repo, backend before frontend. Runners: backend `npx jest`, frontend `npx vitest run` + Playwright.

## Specs

The approved spec `specs/19-recibos-enviados-en-la-app-del-inquilino.md` is the source of truth; its contracts, tables and UI texts are quoted verbatim there.

- S1: schema `ComprobanteEnviado` (collection `comprobantes_enviados`) and GridFS storage for bucket `comprobantes` (save, read, delete).
- S2: `ComprobantesEnviadosService.guardar(...)`: saves only for a vigente stay; returns true/false, never throws.
- S3: `POST /api/comprobantes/enviar` accepts optional `inquilinoId`; saves only after a successful send; `data.guardado`.
- S4: `me/cargas` adds `recibosAlquiler` and `recibosServicios` (max 10, `enviadoEn` desc, only `_id`, `periodo`, `enviadoEn`).
- S5: `GET /api/auth/inquilinos/me/recibos/:id/archivo` with the spec headers and errors.
- S6: deleting a tenant (SPEC 06) deletes its receipts and files; releasing keeps them.
- S7: backend README.
- S8: frontend Alquiler/Servicios send `inquilinoId`; cleared on manual client edit.
- S9: `inquilinoCargas.js` receipt row and `fetchReciboPdf`.
- S10: `PdfViewer.jsx` with `pdfjs-dist`, no download.
- S11: `AppHome.jsx` two cards and viewer.
- S12: frontend e2e.
- S13: frontend README.

## Tasks

| ID | Specs | Route | Status | Evidence |
| --- | --- | --- | --- | --- |
| T1 | S1 | inline | done | RED module missing → GREEN 6/6 storage |
| T2 | S2 | inline | done | RED module missing → GREEN 11/11 (strict 24-hex id) |
| T3 | S3 | inline | done | RED 7 failed (inquilinoId rejected by whitelist, no guardado) → GREEN |
| T4 | S4 | inline | done | RED 5 failed → GREEN; 10 spec providers + 4 module specs updated |
| T5 | S5 | inline | done | RED 19 failed → GREEN; filename fixed `recibo-<id>.pdf` (header-safe) |
| T6 | S6 | inline | done | RED 5 failed → GREEN; stay query now returns all stays of the DNI with `contrato` projection |
| T7 | S7 | inline | done | README comprobantes, me/cargas, me/recibos, borrar |
| T8–T13 | S8–S13 | delegated (frontend worker) | done, frontend 3c6fcc9 + b208a82, PR #36 | worker RED→GREEN per step; vitest 994/994 (parent spot check); playwright 31 passed; build ok |

Route evidence: backend inline. Frontend is a separate repo with a disjoint surface and a contract fixed by the spec, 300+ changed lines → one writer in parallel (Writer trigger a). Risk: item 2 (owner-only access to the receipt file) and item 1 (tenant deletion now also deletes receipt files) → one independent verifier at feature end.

## Log

- L1 (2026-12-24, user, verbatim): "cuando el admin de por enviado el recibo o el pdf de los servicios y alquiler... este llega a los correos de los inquilinos  y en la app tambien deberan de cargarsele a los inquilinos... solo para mostrarlos, NO DESCARGARLO... Cada uno por separado y debera aparecer en esa pantalla ppa que te puse en el capture."
- L2 (2026-12-25): user set the spec to `Aprobado` and answered "si" to implementing it in both repos.
- L3 (2026-12-25, user, verbatim): "continua todo hasta hacer los pr me voy a dormir no preguntes nada, dale corrido"
- L4 (2026-12-25): backend done: `npx jest` 690/690 (one earlier run had a single transient failure in inquilinos-auth.controller.spec under load; 3 reruns green), `npx eslint src` clean, `npm run build` ok. Differential: `POST /api/comprobantes/enviar` without `inquilinoId` keeps 201 and adds `data.guardado: false` (requested).
- L5 (2026-12-25): independent verifier (backend): no blockers, S1–S7 pass. Its probes were added as regression tests (`comprobantes-enviados.http.spec.ts`, `inquilinos.recibos-flujo.spec.ts`); `npx jest` 710/710, eslint and tsc clean. Follow-ups: one unexplained transient jest failure; a receipt sent to a pending stay is saved (`guardado: true`) but hidden until confirmed; no real-MongoDB GridFS round trip was run.
- L6 (2026-12-25): native review assessed `high` (`review_due: true`, auth hot path + item 2). Not started: START requires the user's candidate consent, which cannot be inferred while the user is away. Pending the user's decision.
- L7 (2026-12-25): frontend notes: pdf.js legacy build for older mobile browsers; not tested on real iOS/Android devices.
