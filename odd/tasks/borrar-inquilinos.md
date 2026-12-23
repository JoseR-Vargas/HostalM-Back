# Borrar inquilinos

Objective: implement `specs/06-borrar-inquilinos.md` (approved) across backend and frontend.
Branch: `spec-06-borrar-inquilinos` in both repos, from `origin/master`. Delivery: one PR per repo. Runners: backend `npx jest`, frontend `npx vitest run` + `npx playwright test`.

## Specs

The approved spec is the source of truth; read it in full. Its tables, messages and UI texts are quoted verbatim there and must be used exactly.

- S1: `DELETE /api/inquilinos/:id` (admin only, current stay id) deletes the tenant account with the same `dniNormalizado` (never an admin), then every closed stay with that `dniNormalizado`, then the current stay. 200 `Inquilino borrado`, `data: { estadiasBorradas, cuentaBorrada }`. 400 / 401 / 403 / 404 `Inquilino no encontrado` / 409 `La estadía ya terminó`.
- S2: After deletion the unit is free, DNI and email are free (re-register and re-load work), the deleted tenant's login and `/me` answer 401.
- S3: Backend README documents the endpoint; «SPEC 06» references to notifications become «SPEC 07» in `specs/05-registro-de-inquilinos.md` and `odd/tasks/registro-de-inquilinos.md`.
- S4: Frontend `borrarInquilino(token, id)`, confirmation modal «Borrar inquilino» with the spec texts, «Borrar» in `/admin/inquilinos` rows and next to «Liberar» in `/admin/sedes`, e2e, README.

## Tasks

| ID | Specs | Route | Status | Evidence |
| --- | --- | --- | --- | --- |
| T1 | S1,S2,S3 | inline (backend) | done | e845b29 (spec + SPEC 07 renumber), f06c538; RED 11 failing → GREEN; jest 340/340, tsc + eslint clean; real-Mongo smoke 20/20 |
| T2 | S4 | delegated writer (frontend) | done | front b0951f2; RED 11 failing → GREEN; vitest 755/755 (parent re-ran), playwright 250 passed / 1 skipped / 1 env failure, build ok |

Route evidence: backend and frontend are independent units in disjoint repos, each several files, and the frontend codes against the spec contract with a mocked API (Writer trigger a). Risk: item 1 (irreversible deletion of stored data) → one independent verifier at feature end.

## Log

- L1 (2026-12-23, user, verbatim): "Funciona perfecto ahora quierp que el admin pueda borrar al inquilino tambien y liberar la unidad por completo"
- L2 (2026-12-23): /spec answers: delete everything of the person, hard delete, pending and confirmed, buttons in /admin/inquilinos and /admin/sedes, SPEC 06 (notifications → 07), all stays with that DNI regardless of email, warning modal. User approved the spec and said "si arar" / "dale".
- L3 (2026-12-23, user, verbatim): "Has la implementacion completa me voy a acostarv a dormir, no me pidas permisos, comitea pushea y has los pr despues que termines"
- L4 (2026-12-23): T1 done. Real-Mongo smoke (docker mongo:7, scratch cwd): tenant token 403 deletes nothing; 400/404/409; DELETE of a confirmed tenant with a linked account and a closed stay with another email → 200 `{ estadiasBorradas: 2, cuentaBorrada: true }`; no stays or tenant account left for that DNI, admin intact; login 401 and old token /me 401; unit free and reloadable; same DNI+email re-registers as pending; deleting that pending removes its account; admin re-loads the same DNI. Added a guard not in the spec: a stay without `dniNormalizado` deletes only itself (a filter by an empty DNI would match every document).
- L5 (2026-12-23): T2 done by the delegated writer, diff inside its edit surface. Shared `BorrarInquilinoModal`, «Borrar» in both pages, success banner, e2e API moved to `e2e/support/admin-api.js`. The one e2e failure (registro-inquilinos.spec.js:165, no Google button without VITE_GOOGLE_CLIENT_ID) is environmental: the local frontend .env got VITE_GOOGLE_CLIENT_ID on 2026-12-22; with the variable exported the spec passes (5 passed, 1 skipped). Next: independent verifier ses_d5f070f6fffeULy7XO9aApLflt.
- L6 (2026-12-23): RDD on; `review assess` on the backend range (origin/master..f06c538) → risk high, review_due true (high_risk). Native review not started: it needs per-candidate consent from the user, who is away, and reviewer launches failed repeatedly in SPEC 05 (L10-L12 there). Recorded as pending/unavailable; delivery follows ordinary repository policy per L3.
- L7 (2026-12-23): Independent verifier (real Mongo, isolated container): no blockers; S1-S4 and all 18 acceptance criteria pass (tenant-token rejections leave a byte-identical hash of users+inquilinos; unrelated tenant untouched; missing/''/null DNI deletes only the stay). Its probes became regression tests: borrar with undefined/null/'' DNI (jest 127/127 in src/inquilinos) and an e2e 409 in /admin/sedes (sedes.spec 4 passed). Comment on the DNI guard corrected. Feature done; push and PRs per L3.
