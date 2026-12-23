# ODD — acceso-inquilino-e-historial-de-cargas (SPEC 16)
Objective: implement `specs/16-acceso-inquilino-e-historial-de-cargas.md` (approved). Branch `spec-16-acceso-inquilino-e-historial-de-cargas` in backend and frontend.
Delivery: one PR per repo against `master`, merged together. Runners: backend `npx jest`; frontend `npx vitest run`, `npx playwright test`.

## Specs
The approved spec file is the source of truth; read it whole. Each S# covers these sections of it.
- S1 (backend): tenant token `expiresIn: '7d'` for password and Google login; admin stays 24h. Plan step 1, «Token del inquilino».
- S2 (backend): `GET /api/auth/inquilinos/me/cargas` per «Contrato del endpoint» (fields, max 10, newest first, only `inquilino` = current stay, empty lists when pending/no stay, 401/403/401 errors). Plan steps 2-3.
- S3 (frontend): `HOME_LINKS` «Inicio · Inquilino» → `/app`. Plan step 5.
- S4 (frontend): `/app` views (no session, confirmed with cards + «Mi perfil» + history, pending / sin estadía notice, empty, error, 401 → no-session view), texts verbatim from «Textos de la interfaz». Plan steps 6-8.
- S5: both READMEs (plan steps 4 and 9).

## Tasks
| ID | S# | Route | Status | Evidence |
| --- | --- | --- | --- | --- |
| T1 | S1,S2,S5 | inline (backend) | done | see L3 |
| T2 | S3,S4,S5 | delegated writer (frontend; parallel unit in another repo) | done | see L4 |

Risk: item 2 (token lifetime, new guarded endpoint) → one independent verifier at feature end.

## Log
- L1 (2026-12-23): user request verbatim: "Muy bien, ahora en la página inicial no vamos a poner ni vouchers ni medidores. Sino, vamos a colocar inquilino. Allí el inquilino va a realizar la gestion. Y en la aplicación, en el aplicativo, vamos a mostrar medidores y vouchers. Cuando el usuario inicia sesión Va a quedar por fuera. sus medidores y sus vouchers Esta sesión debe durar. ۔ Al menos una semana."
- L2 (2026-12-23): /spec answers: menu «Inicio · Inquilino»; history of own records; 7 days fixed; /app without session shows only register/login; current stay only via `inquilino` ref; no photos; basic fields; last 10 each on /app. Spec approved; user chose "Implementar y abrir PRs". SPEC 08 PRs (#12, #29) already merged; branches cut from origin/master.
- L3 (2026-12-23): T1 backend inline. RED 14 failing → GREEN; jest 421/421, tsc clean, touched files lint-clean. `sesion` signs with `expiresIn: '7d'` (module default 24h kept for admin; pinned by a real-module test). `InquilinosService.cargasDeEstadia` (Voucher and CalculoMedidor models registered in InquilinosModule; 6 existing specs got the two extra model tokens). `GET /api/auth/inquilinos/me/cargas` returns message `Cargas obtenidas`. Real-Mongo smoke 15/15: admin 24h, tenant register/login 7d, empty history, 10 each newest first, field whitelist, legacy and other-stay records excluded, pending empty, 401/403/401, closed stay empty.
- L4 (2026-12-23): T2 by the delegated writer (S3, S4, S5 front). Parent updated two outdated tests outside the writer surface (Layout.test.jsx HOME_LINKS, routes.test.jsx installed `/` without session). vitest 845/845; e2e acceso-inquilino + home + redirects + medidores-vouchers-sesion 72 passed (redirects.spec.js:91 known flaky). Accepted deviations: money rows drop a trailing ",00" so both spec example rows match; dates use America/Argentina/Cordoba; a non-401 profile error shows the backend message and keeps «Mi perfil». e2e MockApi got a default empty handler for /me/cargas.
- L5 (2026-12-23): Independent verifier: no blockers; S1-S5 and all 14 AC pass (real Mongo: lifetimes 86400/604800, 10 newest per list, field whitelist, other tenant isolation, pending/closed/empty-DNI empty, 401/401/401/403/401/401, POST 404; jest 421/421, vitest 845/845, playwright only the known env failure). L4 deviations judged compatible. Note 1 fixed (JSDoc moved back onto PerfilInquilino). Not run: real Google login for an existing account (needs Google). Native review not started: needs per-candidate consent. Delivery: push + one PR per repo, merged together.
