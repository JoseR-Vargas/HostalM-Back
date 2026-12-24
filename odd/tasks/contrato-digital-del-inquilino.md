# Contrato digital del inquilino

Objective: implement `specs/17-contrato-digital-del-inquilino.md` (approved) across backend and frontend, one plan step at a time with a user review pause after each step (`/spec-impl`, `AutoCommitSteps: false`).
Branch: backend and frontend `spec-17-contrato-digital-del-inquilino` from local `master`, each in its own worktree under `<repo>-worktrees/` (another session works in the main checkouts). Delivery: `single-pr` per repo with a size exception (user choice L9), backend before frontend. Runners: backend `npx jest`, frontend `npx vitest run`.

## Specs

The approved spec `specs/17-contrato-digital-del-inquilino.md` is the source of truth. Read it in full; its tables, messages and UI texts are quoted verbatim there.

- S1: `fechaVencimientoContrato` (Date | null) and `contrato` ({ fileId, tamano, subidoEn } | null) on `Inquilino`, both default `null`.
- S2: `PATCH /api/inquilinos/:id` accepts `fechaVencimientoContrato` (date or `null`); strictly later than `fechaEntrada`, also when `fechaEntrada` changes; 400 `El vencimiento del contrato debe ser posterior a la fecha de registro`.
- S3: `GET /api/inquilinos` and `GET /api/auth/inquilinos/me` return `fechaVencimientoContrato` and `contrato` ({ tamano, subidoEn } | null), never `fileId`.
- S4: GridFS bucket `contratos`, file `contrato-<dniNormalizado>.pdf`, `application/pdf`.
- S5: `PUT /api/inquilinos/:id/contrato` (multipart `contrato`, ≤10 MB, PDF type + `%PDF-` signature), replace order upload → update → delete old; errors per spec table.
- S6: admin `GET`/`DELETE /api/inquilinos/:id/contrato` with the spec headers and errors.
- S7: `GET /api/auth/inquilinos/me/contrato` for the current stay (pending or confirmed).
- S8: liberar keeps the PDF; borrar deletes the PDFs of every stay it deletes, before the documents.
- S9: backend README.
- S10–S16: frontend steps 10–16 of the spec plan.

## Tasks

| ID  | Specs | Route  | Status  | Evidence |
| --- | ----- | ------ | ------- | -------- |
| T1  | S1    | inline | done, backend a40d4b3 | RED 2 failed (fields undefined) → GREEN; suite 29/423 green; tsc + eslint clean |
| T2  | S2    | inline | done, backend a40d4b3 | RED 9 failed → GREEN; DTO accepts date or null |
| T3  | S3    | inline | done, backend a40d4b3 | RED 5 failed → GREEN; `toJSON` strips `fileId` from PATCH/liberar docs; 3 SPEC 05 `toEqual` shapes gained the two null fields |
| T4  | S4    | inline | done, backend c74e6e7 | RED `Cannot find module ./contratos.storage` → GREEN 8/8; bucket built from `inquilinoModel.db`, no new DI |
| T5  | S5    | inline | done, backend c74e6e7 | RED → GREEN; busboy cuts at `fileSize`, so limit is 10 MB + 1 (exactly 10 MB accepted) |
| T6  | S6    | inline | done, backend c74e6e7 | RED → GREEN; StreamableFile + `Cache-Control: no-store` |
| T7  | S7    | inline | done, backend c74e6e7 | RED → GREEN |
| T8  | S8    | inline | done, backend c74e6e7 | RED → GREEN; files deleted before documents |
| T9  | S9    | inline | done, backend c74e6e7 | README section SPEC 17 |
| T10–T16 | S10–S16 | delegated (frontend worker) | done | vitest 72/897 green; e2e 272 passed / 2 pre-existing skips on an isolated port; no ESLint config in the frontend repo |

Route evidence: backend inline. After L3 the frontend (steps 10–16, separate repo, disjoint surface, contract fixed by the spec) was delegated to one writer in parallel (Writer trigger a). Risk: item 1 (borrar deletes stored files) and item 2 (new guarded endpoints) → one independent verifier at feature end.

## Log

- L1 (2026-12-23, user, verbatim): "https://hostalmayelewoo.netlify.app/admin/inquilinos cada inquilino, el admin podr cargarle su contrato digital en PDF... se debera mostrar en la informacion del perfil del inquilino la fecha del vencimiento del contrato y el contrato que el lo pueda leer y descargar tambien. fecha de entrada y fecha de vencimiento de contrato, lo cargara el admin por el dashaboard en inquilinos sal desde master con ramas nuevas para haer estas implementaciones ten cuidado que hay otra sesion haiendo fixs"
- L2 (2026-12-23): user approved the spec and ran `/spec-impl 17-contrato-digital-del-inquilino`; "si arranca, dale". Backend baseline `npx jest`: 28 suites / 421 tests green.

- L3 (2026-12-23, user, verbatim): "sigue sin parar" — continue all steps without review pauses.
- L4: Spec fix: closed stay answers 409 `La estadía ya terminó` like PATCH (the table said 404 "igual que PATCH"; PATCH answers 404 unknown / 409 closed). Table and step 5 corrected.
- L5: Backend checks: `npx jest` 30 suites / 499 tests green (twice); `tsc --noEmit` clean; eslint clean on touched files (pre-existing errors in auth.module.ts, auth.service.ts, jwt-auth.guard.ts untouched); `nest build` ok. One full-suite run had `admin-endpoints › reset-password 403 without role` fail once; 3 isolated runs and 2 full runs green afterwards (load flake while 10 MB uploads run).
- L6: Real-Mongo smoke (disposable Docker `mongo:7` on :27399, no `.env` in the worktree): PATCH 400 same day / 200 valid / 400 moving fechaEntrada; PUT 400 no signature, 400 wrong type, 413 >10 MB, 200 pending stay; GET bytes + headers; replace keeps 1 file; list/me/PATCH/liberar without `fileId`; tenant GET pdf; 403 cross-role; DELETE 200 then 404; liberar of a confirmed stay keeps the file and me/contrato 404 (a pending one answers 401: SPEC 05 deactivates the account); PUT closed stay 409; borrar removed the files of the closed and current stays of that DNI (3 → 1 files). Container stopped, scratch removed.
- L7: Frontend worker returned (partial only for environment: port 5173 held by the other session's vite; no ESLint config). Parent spot check `npx vitest run`: 72 files / 897 tests green. Worker scratch and gitignored dist/test-results removed.
- L8: Independent verifier (items 1 and 2): no blockers, all 21 acceptance criteria and 16 plan steps met, real-Mongo probes on a disposable container. Advisories fixed in one correction batch: (1) a failed save after uploading now deletes the new file, or logs its fileId (spec risk row updated); (3) «Descargar» releases the Blob URL after 60 s instead of right after the click (Safari/iOS); (5) README explains the 401 of a released pending tenant. Regression tests added from the verifier probes. Recheck: backend jest 502/502, tsc and eslint clean; frontend vitest 897/897; e2e contrato + admin-inquilinos 6/6 on port 5199. Not fixed (noted): multer's own 400 messages for a wrong field name or two files; ContratoModal may briefly show the previous contract before the list reloads; one unidentified vitest flake seen once by the verifier. Delivery: deploy the backend before the frontend (Editar always sends fechaVencimientoContrato). Verifier scratch removed.
- L9 (2026-12-24, user, verbatim): "haz los pr" — chose «Un PR por repo (Recomendado)» (size exception, like SPEC 08 and SPEC 16).
- L10: Rebased the uncommitted work onto origin/master (backend 56d1333 with #14/#15, frontend 01e0810 with #31) without conflicts. Backend on the new base: jest 33 suites / 564 green (three consecutive runs), tsc and `eslint src test` clean, nest build ok. Intermittent `socket hang up` / timing failures in other suites appeared only while Playwright and the other session loaded the machine; `inquilinos.controller.spec.ts` alone passed 12/12. Backend commits: 936f5ea spec, a40d4b3 expiry + metadata (verified alone in a detached worktree: tsc, eslint, jest 503/503), c74e6e7 contract PDF. RDD assess on 936f5ea..a40d4b3: medium, under_budget.
