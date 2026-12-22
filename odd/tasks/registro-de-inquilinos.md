# Registro e inicio de sesión de inquilinos

Objective: implement `specs/05-registro-de-inquilinos.md` (approved) across backend and frontend.
Branch: `spec-05-registro-de-inquilinos` in both repos, from `origin/master`. Delivery: ask-on-risk, one PR per repo. Runners: backend `npx jest`, frontend `npx vitest run` + `npx playwright test`.

## Specs

The approved spec is the source of truth; read it in full. Its tables, messages and UI texts are quoted verbatim there and must be used exactly.

- S1: Roles: `@Roles(...)` + `RolesGuard`; every protected admin endpoint requires `role: 'admin'` (403 `No tenés permiso para esta acción`); `POST /api/auth/login` rejects non-admin accounts with 401 `Credenciales incorrectas`.
- S2: `users` changes: optional `password`, `role`, `googleId`, `dniNormalizado`, partial unique indexes; DNI change on a current stay propagates to the linked account.
- S3: `inquilinos` changes: required `sede`, optional `unidad` (null = pending), new partial unit index; unit must belong to sede; startup migration (backfill `sede`, replace `unidad_1`), idempotent.
- S4: `GET /api/sedes/opciones` public, `[{ _id, nombre }]` of active sedes, principal first.
- S5: Tenant password auth: `POST /api/auth/inquilinos/registro` (five rules, verbatim 409 messages), `POST /api/auth/inquilinos/login`, `GET /api/auth/inquilinos/me` with the `perfil` shape and states `pendiente` / `confirmado` / `sin_estadia`.
- S6: Google auth: `POST /api/auth/google`, `POST /api/auth/inquilinos/registro/google`, 15-min `registroToken`, `email_verified` required, admin email rejected, 503 without `GOOGLE_CLIENT_ID`.
- S7: Admin tenant endpoints: `GET /api/inquilinos?estado=`, `POST /api/inquilinos` (optional unit), `PATCH` with `sedeId`/`unidadId` only while pending (409 `El inquilino ya tiene unidad`), `liberar` also discards pending, `POST /api/inquilinos/:id/reset-password` (10-char temp password; 404 `El inquilino no tiene cuenta`).
- S8: Backend README: endpoints, roles, `GOOGLE_CLIENT_ID`, Google Cloud Client ID steps.
- S9: Frontend tenant app: `/app` buttons by session, `/app/registro`, `/app/login`, `/app/registro/google`, `/app/perfil`, token in `localStorage` `mayelewoo_inquilino_token`, Google button hidden without `VITE_GOOGLE_CLIENT_ID`.
- S10: Frontend admin page `/admin/inquilinos`: list + filter, add/edit modal, assign unit, discard, reset password; nav link.
- S11: Frontend e2e of both flows and README (`VITE_GOOGLE_CLIENT_ID`, new screens).

## Tasks

| ID  | Specs    | Route                         | Status  | Evidence |
| --- | -------- | ----------------------------- | ------- | -------- |
| T1  | S1       | inline (backend)              | done    | 99d6570; admin-endpoints RED 28 → GREEN 43; admin login rejects tenants RED 2 → GREEN |
| T2  | S2,S3    | inline (backend)              | done    | 2e03761; schema RED 3 → GREEN; migration RED 5 → GREEN; real-Mongo migration verified |
| T3  | S4,S5    | inline (backend)              | done    | df72b8e; sedes opciones RED 29 (compile) → GREEN; tenant auth service + controller specs |
| T4  | S6       | inline (backend)              | done    | df72b8e; google-auth.service.spec (OAuth2Client mocked) |
| T5  | S7       | inline (backend)              | done    | cdd14d8; inquilinos.admin.spec RED 22 → GREEN |
| T6  | S8       | inline (backend)              | done    | d9e8ea3 |
| T7  | S9,S10,S11 | delegated writer (frontend) | done    | front 8de561d + 76b11e5; vitest 740/740 (parent re-ran), playwright 248 passed / 1 skipped on a fresh server, build ok |

Route evidence: backend and frontend are independent units with disjoint repos; the frontend codes against the spec contract with a mocked API, so it runs in parallel (Writer trigger a). Risk: items 1 (index migration on stored data), 2 (auth, roles, credentials) and 3 (admin endpoints now reject non-admin tokens) → one independent verifier at feature end.

Commits: `specs/.spec-config.yml` has `AutoCommitSteps: false`; previous features committed work units on the feature branch (SPEC 03), so work-unit commits are made on this branch; push and PRs stay with the user.

## Log

- L1 (2026-12-22, user, verbatim): "Necesito implementar ahora que los inquilinos se registren en la plataforma y asi enriquecerla. Que exista el log in comun a mano y el log in de google. Tambiuen necesito que el admin pueda agregar inquilinos desde su dashboard o editar y editar a los que se registren. El inquilino debe instalar la app en su cel y alli salga una opcion de  registrartse como inquilino. Se debe pedir: DNI: number, Nombre y apellido, correo electronico, El sistema debe tomar y dejar editar la fecha por defecto de cuando se registro, el admin puede modificar esta fecha de cuando se registro, por temas de ajustes si es necesario con el contrato, se debe registrar en que sede esta alojado. En este caso por ahora tenemos solo hostal mayelewoo el inquilino debe podeer seleccionar que sede por un select que cargue las opciones registradas del sistema. por ultimo hay un bug en el tema de notificaciones [...] (moved to SPEC 06)."
- L2: Clarifications chosen in /spec (all recorded in the spec's Decisiones); the admin resets passwords (not out of scope).
- L3 (2026-12-22): User approved the spec and said "si aranca".
- L4 (2026-12-22): Backend done. jest 321/321, tsc clean, eslint clean on touched files (base files keep pre-existing lint errors). Real-Mongo smoke (docker mongo:7, scratch cwd without .env): migration filled sede and replaced unidad_1 by unidad_vigente_1; second boot changed nothing; every backend acceptance criterion checked by curl (registration rules 1-5, two pending in one sede, 403 for tenant token, 401 cross logins, 503 Google without client id, assign unit / 409 occupied / 409 confirmed, date edit reflected in perfil, discard → sin_estadia, reset password old 401 new 200, DNI change follows account, 409 account DNI). Implementation choices inside the spec: schema index named `unidad_vigente_1` (MongoDB 5+ allows two partial indexes on the same key with different names, so the new one is created before dropping the old); new dependency google-auth-library ^11.4.1; InquilinosAuthModule separate from AuthModule to avoid a cycle with InquilinosModule.
- L5 (2026-12-22): Frontend done by the delegated writer, diff checked against its edit surface, parent spot check `npx vitest run`: 64 files / 740 tests passed. Deviations accepted: `request()` in src/lib/sedes.js gained `sessionErrors` (default true, admin behavior unchanged) so tenant logins show «Credenciales incorrectas»; extra copy «Fecha de registro», «Elegí la sede», «No hay inquilinos para mostrar», «No hay unidades libres en su sede.»; reset asks for confirmation first. The Google-button e2e is skipped unless the dev server gets VITE_GOOGLE_CLIENT_ID (playwright.config.js not changed). Frontend src commit is ~2,500 lines because routes, paths and pages are coupled. Next: independent verifier ses_d612596aeffeGz1xLAuB16Y4yv.
- L6 (2026-12-22): Independent verifier (real Mongo): S1-S6 and S8-S11 pass; S7 failed one case — B1: assigning a unit to a pending tenant of an inactive sede answered 200 instead of 409 `La sede está inactiva`. One correction batch: `actualizar` checks the sede is active before assigning a unit (regression test from the verifier's probe), and `users.email` no longer has a `lowercase` setter (finding 5: a mixed-case production admin would stop matching and a second admin would be created at boot; services lower-case tenant emails explicitly). Recheck: jest 323/323, tsc clean. Accepted as-is (spec decisions or minor): rule-3 linking and pre-hijack via unverified password-account email (spec accepts no email verification), bcrypt 72-byte truncation of multi-byte passwords, the edit modal of a pending tenant in an inactive sede answers 409. Unverified: MongoDB version of production Atlas — the migration needs MongoDB 5.0+.
