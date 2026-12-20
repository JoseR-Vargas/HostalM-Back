# Sedes y unidades

Objective: implement `specs/02-sedes-y-unidades.md` (approved) across backend and frontend.
Branch: backend `spec-02-sedes-y-unidades` (from `origin/master`); frontend `spec-02-sedes-y-unidades` (from `fix/admin-navbar-all-links`). Delivery: one PR per repo, opened by the user. Runners: backend `npx jest`, frontend `npx vitest run`.

## Specs

The approved spec `specs/02-sedes-y-unidades.md` is the source of truth. Read it in full; its tables and messages are quoted verbatim there.

- S1: collections `sedes` and `unidades` with the schemas, normalization and unique indexes of the spec's «Modelo de datos».
- S2: `GET/POST /api/sedes`, `PATCH /api/sedes/:id`, `POST /api/sedes/:id/unidades`, `PATCH /api/unidades/:id` with the success and error table of the spec (400/401/404/409 and exact messages).
- S3: every new endpoint uses the existing `JwtAuthGuard`; existing endpoints unchanged.
- S4: startup seed of «Hostal Mayelewoo» (`principal: true`), address from `SEDE_PRINCIPAL_DIRECCION` or `Dirección pendiente`; idempotent; no units.
- S5: README documents the endpoints and `SEDE_PRINCIPAL_DIRECCION`.
- S6: frontend `src/lib/sedes.js` (labels «Habitación 3» / «Apartamento 2A», validations, API calls).
- S7: frontend page `/sedes` per plan step 8 (cards, «Nueva sede», «Nueva unidad», «Editar», «Desactivar»/«Reactivar», «Mostrar inactivas» off by default, 409 message shown).
- S8: protected route `/sedes` and `{ to: '/sedes', label: 'Sedes' }` at the end of `ADMIN_LINKS`.

## Tasks

| ID  | Specs    | Route             | Status  | Evidence |
| --- | -------- | ----------------- | ------- | -------- |
| T1  | S1,S2    | inline            | done    | RED `Cannot find module './sedes.service'` → GREEN; backend a444703 |
| T2  | S1,S2    | inline            | done    | same suite (unidad cases) → GREEN; backend a444703 |
| T3  | S4       | inline            | done    | seed tests + `app.module.spec.ts`; backend a444703 |
| T4  | S2,S3    | inline            | done    | RED `Cannot find module './sedes.controller'` → GREEN 50/50; backend a444703 |
| T5  | S5       | inline            | done    | README endpoints + env; backend a444703 |
| T6  | S6       | inline (frontend) | done    | RED `Failed to resolve import "./sedes"` → GREEN 18/18; frontend ba2108a |
| T7  | S7       | inline (frontend) | done    | RED `Failed to resolve import "./Sedes"` → GREEN 11/11; frontend ba2108a |
| T8  | S8       | inline (frontend) | done    | RED routes 2 failed → GREEN; nav assertions updated; frontend ba2108a |

Route evidence: writes run inline and sequentially; the frontend consumes the backend contract, and no unit has a Writer-trigger reason. Risk: item 2 (new endpoints rely on the JWT guard) → one independent verifier at feature end.

## Log

- L1 (2026-12-19, user, verbatim): "En el dashboard dele admin se deben de ver en el navbar todas las opciones, comprobantes, servicios, medidor, alquiler y cuando entres a cada uno de ellos el navbar te tiene q mostrar todos iguasl nuevamente. hoy no se estan mostrando todos y tengo que estar jugando y adivinando a ver cuando aparece la opcion que necesito. Necesito ampliar la visión de este proyecto. El panel de administración va a crecer. [...] Lo que sí que tenemos es que crear y pensar esto en ¡Qué hostal mayelewoo es la sede principal y dentro de Hostal Mayelewoo hay habitaciones y apartamentos. Y si anexamos otras direcciones u otros nombres de negocios, también podamos colocar apartamentos y/o habitaciones. Esto lo debe crear el admin. [...]" (full text in the session; the remaining parts belong to SPEC 03-05).
- L2 (2026-12-19, user, verbatim): "1) Sí me sirve esta división. 2 El inquilino no inicia sesión. 3 a) Una lista plana 4. a) Se marca como inactivo y se conserva el historial. también permitiendo liberar y dejar disponible la unidad para que se pueda alquilar nuevamente 5. Por ahora da la opción de colocar habitación 3, apartamento 2A o apartamento 2B. Permite esas opciones. Y el número de medidor no lo cargues en esta parte, que el inquilino solamente carga el número de medición, pero actualmente no están identificados los números de medidores."
- L3 (2026-12-19, user, verbatim): "Sí, dale. Me parece perfecto todo y cuando esté el PR listo para mergearlo, lo hago. Si puedes crear una rama aparte e ir trabajando, perfecto y dale para adelante."
- L4: User set the spec to «Aprobado». Backend baseline `npx jest`: 5 suites / 32 tests green.
- L5: Backend checks: `npx jest` 9 suites / 84 tests green; `tsc --noEmit` clean; eslint clean on touched files; `nest build` ok. Real-Mongo smoke (disposable Docker `mongo:7`, never the `.env` DB): seed with `Dirección pendiente`, 401 without token, 409 duplicate sede (case-insensitive), 409 `Ya existe Apartamento 2A en esta sede` on create and on edit, same unit in another sede 201, 409 `La sede está inactiva`, 404, 400 bad id, and no second principal sede after restart.
- L6: Gotcha: `@nestjs/mongoose` cannot infer a type for a union-typed `@Prop` (`TipoUnidad`); it needs `type: String` explicitly.
- L7: Frontend checks: `npx vitest run` 44 files / 494 tests green; `vite build` ok; Playwright full suite 192/192 (new `e2e/sedes.spec.js`, `/sedes` added to `ADMIN_PAGES` guard checks, menu assertion includes «Sedes»). Visual check of `/sedes` and its modal at 1280px. Frontend has no prettier/eslint config, so no formatter was run there.
- L8: RDD on (global). Assessment of `origin/master..HEAD` with `--escalate-item 2`: risk high, `review_due: true`. Independent verifier launched before review.
- L9: Verifier FAIL with one blocker: `@IsOptional()` let JSON `null` through PATCH DTOs (500 on nombre/direccion/tipo/identificador, `activa: null` persisted). Fix: `ValidateIf(v !== undefined)`; RED 6 probes → GREEN, jest 90/90. Non-blocking notes kept: 409 label upper-cases the identifier (matches spec example); seed find-then-create can race with two instances starting at once.
- L10: Native review granted by the user (lineage review-99ed4b4c990f5342, lenses risk + reliability). Two launches of both lens tasks were interrupted by the runtime; the risk lens returned no findings both times but was never captured, so STATUS still asks for both results. Pending: review capture, push and PRs.
- L11: Third, sequential launch of the reliability lens failed with `opencode_review_transport_relay_refused (reason: provider_failed)`; STATUS still collects both lenses. Native review recorded as unavailable; delivery continues under ordinary repository policy (user: "continua").
- L12: Reliability lens result arrived after the relay error (not captured): 2 WARNING, 1 SUGGESTION, no blockers. Fixed anyway: seed tolerates a duplicate-key race at boot (RED → GREEN), schema test pins the unique indexes, controller tests for PATCH invalid tipo, empty body and duplicate rename. jest 10 suites / 98 tests. Navbar fix was already merged to frontend master (PR #22); frontend PR #23 retargeted to master.
- L13 (2026-12-20): Real-Mongo smoke for SPEC 03 showed `Unidad.sede` declared as `type: Types.ObjectId` is a Mixed path, so units stored `sede` as text. User chose (verbatim option): "ObjectId + migración al iniciar (Recomendado)". Fix: `Schema.Types.ObjectId` + idempotent startup migration `migrarSedeDeUnidades` (raw `updateMany` with `$toObjectId`). RED 4 → GREEN 101; real-Mongo check: 2 legacy text units converted, listing and 409 duplicate intact, second boot converts 0.
