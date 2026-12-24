# ODD — medicion-anterior-encadenada (SPEC 17)
Objective: implement `specs/17-medicion-anterior-encadenada.md` (approved). Branch `spec-17-medicion-anterior-encadenada` in backend and frontend.
Delivery: one PR per repo against `master`, merged together. Runners: backend `npx jest`; frontend `npx vitest run`, `npx playwright test`.

## Specs
The approved spec file is the source of truth; read it whole. Each S# covers these sections of it.
- S1 (backend): schema fields `origenAnterior`, `medicionPrevia`, `mes` + partial unique index `{inquilino, mes}`; `lecturaCorregida` on Inquilino. Plan step 1.
- S2 (backend): anterior resolution («Cómo se elige la anterior») + `yaCargoEsteMes` (Argentina month) and `GET /api/calculos-medidor/anterior`. Plan steps 2, 4.
- S3 (backend): `POST /api/calculos-medidor` chain rules, required photos, actual ≥ anterior, server-side consumo/monto (439.26, 2 decimals)/fecha/mes, one per month (409 incl. duplicate key), correction consumed. Plan step 3.
- S4 (backend): `PATCH /api/inquilinos/:id/lectura-anterior` and `foto-anterior` fallback to the previous reading's actual photo. Plan steps 5, 6.
- S5 (frontend): MedicionForm states (inicial, encadenado, corregido, ya cargó, error), result from the response, Inquilinos «Corregir lectura anterior» modal, e2e. Plan steps 8-11. Texts verbatim from «Textos de la interfaz».
- S6: both READMEs (plan steps 7, 12).

## Tasks
| ID | S# | Route | Status | Evidence |
| --- | --- | --- | --- | --- |
| T1 | S1-S4, S6 back | inline (backend) | done | RED/GREEN per unit (cadena, schema, lectura, service chain, controllers); `npx jest` 533/533; eslint 0; tsc clean; real-Mongo integration 12/12 (scratch, removed) |
| T2 | S5, S6 front | delegated writer (frontend; parallel unit in another repo) | done | front commit 50ebfe0; vitest 889/889; playwright 279 passed (2nd full run; dashboard thumbnail e2e flaked once); build ok |

Risk: item 1 (new persisted fields and a unique index on an existing collection), item 3 (POST contract changes for clients) → one independent verifier at feature end.

## Log
- L1 (2026-12-23): user request verbatim: "hoy en dia en el hostal necesitamos partir de una medicion inicial o anterior para poder calcular con la del mes corriendo cuanto hemos generado en kw, se necesita una foto para evidenciar y el monto escrito tipeado para ver el monto en el sistema. lo que vamos ahora a implementar es que el inquilino va a poder iniciar la mediion anterior solo 1 vez en ell sistema cuando entre nuevo con su contrato... y cada vez que este se actualice. la actual cuente como la anterior para hacer la operacion dime si entiendes si por ejemplo inicias con 00.00 y el mes que viene el medidor esta en 02.45... la medicion anterior se congela 02.45 y el mes sig carga el consumo ejemplo 04.48 y asi no podra burlar la medicion anterior... siempre debe de coincidir."
- L2 (2026-12-23): /spec answers: once per stay; only admin corrects (sets next anterior with reason); chain per stay; lower actual rejected (equal = 0); first upload 2 photos then only actual; backend recalculates consumo and monto; one per month (Argentina calendar, admin included); legacy readings excluded; anterior shown as fixed text with date. Spec approved; implementation with PRs as in SPEC 16. PRs #14, #15, #31 already merged; branches cut from origin/master.
- L3 (2026-12-23): T1 done. Chain logic as pure helpers in `src/calculos-medidor/cadena.ts` (PRECIO_KWH, mesArgentina, resolverAnterior, calcularMedicion); `CalculosMedidorService.anteriorDeEstadia/registrar`; correction stored on the stay and consumed by date match (a newer correction survives). Real Mongo 7 (docker, port 27917, dropped) proved: partial unique index excludes legacy, concurrent uploads → one saved + 409, chain 0→2.45→…, correction once, foto-anterior fallback. Known gap: the losing concurrent upload leaves its photo in GridFS (orphan), accepted as minor.
- L4 (2026-12-23): T2 done by writer; parent aligned the client missing-initial-photo message to «Subí la foto de la medición inicial» (matches label and backend). Independent verifier launched over both repos (risk items 1, 3).
- L5 (2026-12-24): verifier: S1-S3, S5, S6 met; blocker S4 panel AC (chained rows showed «Sin foto ant.»). Fixed: backend transform sets fotoAnteriorUrl from medicionPrevia (6f93c93), front hasFoto counts medicionPrevia (7090478); RED→GREEN both; jest 535/535, vitest 890/890, dashboard e2e 10/10 (one flaky run). Non-blocking kept: SPEC 08 readings of the deploy month have mes:null (no 409 that month); correction cleared after insert, not atomically; Number() accepts 1e3 (UI sanitises).
- L6 (2026-12-24): user: "Si has los 4 puntos. deja todo cerrado." Hardening on fix/spec17-hardening: SPEC 08 readings (mes:null) count by fechaRegistro in the Argentina month; correction claimed before insert and restored on failure (409 if already taken); readings must match /^\d+([.,]\d+)?$/; SPEC 17 marked Implementado. jest 545/545 (one unidentified failure once under heavy parallel load, not reproduced in 3 reruns). BASE_URL in Vercel not checked: no Vercel CLI; left to the user.
- L7 (2026-12-24): hardening verifier: met, 16/16 real-Mongo probes (5 concurrent uploads use the correction once; restore on failure keeps a newer correction; SPEC 08 readings without `mes` block the month; month edges at 03:00Z). Accepted non-blocking: a new admin correction saved in the ms between loading the stay and the claim gives a false 409 (retry works); front input regex is a subset of the backend's. PRs back #18, front #34.
