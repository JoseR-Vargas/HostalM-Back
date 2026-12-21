# Inquilinos y precarga de comprobantes

Objective: implement `specs/03-inquilinos-y-precarga-de-comprobantes.md` (approved) across backend and frontend.
Branch: `spec-03-inquilinos-y-precarga-de-comprobantes` in both repos, stacked on `spec-02-sedes-y-unidades` (PRs #6 / #23 still open). Delivery: one PR per repo, based on the SPEC 02 branches. Runners: backend `npx jest`, frontend `npx vitest run` + `npx playwright test`.

## Specs

The approved spec is the source of truth; read it in full. Its tables and messages are quoted verbatim there.

- S1: `inquilinos` collection, one record per stay, partial unique indexes on `unidad` and `dniNormalizado` where `fechaSalida: null`; field rules of «Reglas».
- S2: `POST /api/unidades/:id/inquilino`, `PATCH /api/inquilinos/:id`, `POST /api/inquilinos/:id/liberar` with the error table (400/401/404/409, exact messages), JWT-guarded.
- S3: SPEC 02 contract changes: `unidad.inquilino` in `GET /api/sedes`; 409 when deactivating an occupied unit or a sede with occupied units.
- S4: README documents the new endpoints and contract changes.
- S5: `/sedes`: tenant or «Disponible» per unit; «Cargar inquilino», «Editar inquilino», «Liberar» with their modals.
- S6: `ComboboxField` (ARIA combobox; arrows, Enter, Escape; case- and accent-insensitive filter; free text).
- S7: Alquiler and Servicios: «Cliente» and «Propiedad» comboboxes from `GET /api/sedes`, `fill` rules, editable, manual typing, load-failure notice «No se pudieron cargar los inquilinos; podés completar los datos a mano».
- S8: e2e for the `/sedes` tenant flow and the receipt pickers.

## Tasks

| ID  | Specs | Route             | Status  | Evidence |
| --- | ----- | ----------------- | ------- | -------- |
| T1  | S1,S2 | inline            | done    | b831090 (+ c4ceba1 ObjectId fix); service RED (missing module) → GREEN 24 |
| T2  | S2    | inline            | done    | b831090; controller+module RED → GREEN 62 |
| T3  | S3    | inline            | done    | b831090; RED 3 → GREEN, full jest 169/169 |
| T4  | S4    | inline            | done    | c4ceba1 README |
| T5  | S5    | inline (frontend) | done    | front 7c40e4f; Sedes page RED 7 → GREEN 17 |
| T6  | S6,S7 | inline (frontend) | done    | front 7c40e4f; ComboboxField 8, hook 3, pages 42 (2 broke on shared fetch body → hook mocked in page tests) |
| T7  | S8    | inline (frontend) | done    | front 7c40e4f; e2e/inquilinos.spec.js 9/9, full playwright 201/201 |

Route evidence: inline and sequential (frontend consumes the backend contract; no Writer-trigger reason). Risk: item 2 (new JWT-guarded endpoints that write tenant personal data) → one independent verifier at feature end.

## Log

- L1 (2026-12-20, user, verbatim): "Bien allí cargué en sedes las habitaciones y los apartamentos. Ahora lo que está faltando es Colocar otro botón, el cual abra un modal y le cargue información a la habitación o apartamento del inquilino. y esa misma información pueda ser seleccionada. Por ejemplo cuando estés en alquiler El input de propiedad o cliente, ambos sean un select. donde puedas cargar tanto el cliente o inquilino o la propiedad que quieras seleccionar, y ella misma te traiga adjuntada por defecto el correo Y esto aplicaría lo mismo para servicios."
- L2: Clarifications (all recommended options chosen): scope inquilinos + Alquiler + Servicios; nombre, apellido, DNI, correo, optional second correo; one tenant per unit; liberar keeps history; searchable select that allows manual typing; «Nombre Apellido» / «Dirección Unidad»; one record per stay; editable move-in date defaulting to today; tenants shown per unit in /sedes; propiedad lists active units, occupied units cannot be deactivated.
- L3: User set the spec to «Aprobado».
- L4 (2026-12-20): Real-Mongo smoke showed `type: Types.ObjectId` is a Mixed path. User chose (verbatim option) "ObjectId + migración al iniciar (Recomendado)". Fixed on spec-02 (f61da68: Schema.Types.ObjectId + idempotent startup migration, verified with legacy text data) and for `Inquilino.unidad` here (c4ceba1). Also dropped plain `index: true` on `unidad` (it took the name `unidad_1` and blocked the partial unique index).
- L5 (2026-12-20): Backend done: jest 169/169, tsc, eslint, real-Mongo smoke of every acceptance case. Frontend done: vitest 534, playwright 201/201, build ok, visual check of /sedes, tenant modal and the open combobox. Deviation: GET /api/sedes is loaded by `useReceiptOptions` (called by both receipt pages) and `fill` is applied inside `ReceiptIdentityFields`. Next: independent verifier (Risk item 2), review assess, push, PRs.
- L6 (2026-12-20): Independent verifier: no blockers, S1-S8 pass (real-Mongo probes incl. 5 concurrent creates → 201 + 4×409). Fixed findings: (1) a malformed text `sede` crashed startup in the migration → filter by 24-hex regex (spec-02 f34338d, real-Mongo check: server starts, valid converted, malformed left as is); (2) `GET /api/sedes` now always sends `email2` (`null` when none); (5) vitest count corrected to 534. Regression test added for email == current email2 on PATCH. Accepted as-is: check-then-write race between deactivation and tenant creation (single admin), InquilinosModule imported via SedesModule, English default ValidationPipe messages for wrong types. jest 170/170.
- L7 (2026-12-21): Native review (lenses risk + reliability, lineage review-8f6dd2e356659ca5) APPROVED and acknowledged. OpenCode interrupted the grouped reviewer tasks and refused one relay (`provider_failed`); both results were relayed with `review capture-result --input`. Risk: no findings. Reliability: WARNING untested Argentina/UTC day boundary in `hoy()` → added src/inquilinos/fechas.spec.ts (fails if the zone is changed to UTC); WARNING partial unique indexes only proven by mocks + manual real-Mongo smoke → follow-up (needs an in-memory Mongo dev dependency, not added). jest 173/173.
