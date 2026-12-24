# Mediciones solo con fecha y borrado admin

Objective: implement `specs/18-mediciones-solo-fecha-y-borrado-admin.md` (approved) in backend and frontend.
Branch: `spec-18-mediciones-solo-fecha-y-borrado-admin` in both repos, worktrees under `<repo>-worktrees/`, from origin/master (back 6b316b2, front b456868). Delivery: `single-pr` per repo, backend before frontend. Runners: backend `npx jest`, frontend `npx vitest run` + Playwright on an owned port (5173 may be held by another session).

## Specs

The approved spec `specs/18-mediciones-solo-fecha-y-borrado-admin.md` is the source of truth; its tables and UI texts are quoted verbatim there.

- S1: `GET /api/auth/inquilinos/me/cargas` returns each medición with only `_id` and `fechaRegistro`; vouchers unchanged.
- S2: `CalculosMedidorService.borrar(id)`: 404 `Medición no encontrada`; next reading with `medicionPrevia: id` receives the deleted `fotoActualFileId`/`fotoActualData` as its own anterior photo and `medicionPrevia: null`; document deleted; own GridFS files not transferred deleted; missing file counts as deleted; delete failure logged with fileId, still 200.
- S3: `DELETE /api/calculos-medidor/:id` admin only; 200 `{ success: true, message: 'Medición borrada' }`, 400 `Id inválido`, 404, 401, 403; added to admin-endpoints matrix.
- S4: chain after deletion: `anterior` uses the last remaining reading and the month can be loaded again.
- S5: backend README.
- S6: frontend `medicionRow` only the date.
- S7: `deleteCalculo(token, id)` in `meterRecords.js`.
- S8: `BorrarMedicionModal` with the spec texts.
- S9: «Acciones» column and «Borrar» in `DashboardCalculator.jsx`; row removed, metrics recomputed.
- S10: frontend e2e.
- S11: frontend README.
- S12: the dashboard «Fecha» column shows dd/mm/aaaa with leading zeros: "10/03/2026 asi" (L4).

## Tasks

| ID  | Specs | Route | Status | Evidence |
| --- | ----- | ----- | ------ | -------- |
| T1  | S1 | inline | done, backend ba02a35 | RED 1 failed (old select, all fields) → GREEN; response mapped to `{ _id, fechaRegistro }` |
| T2  | S2 | inline | done, backend d5262a2 | RED 7 failed (`borrar` missing) → GREEN 7/7 |
| T3  | S3 | inline | done, backend d5262a2 | RED 6 failed (no route) → GREEN; admin-endpoints matrix +1 |
| T4  | S4 | inline | done (smoke, no new code) | real-Mongo smoke on disposable Docker `mongo:7`, see L3 |
| T5  | S5 | inline | done, backend d5262a2 | README calculos-medidor and me/cargas |
| T6–T11 | S6–S11 | delegated (frontend worker) | done, frontend d17f689 + 96d31db | worker RED→GREEN per rule; vitest 964/964 (parent spot check) |
| T12 | S12 | inline | done, frontend 96d31db | RED `5/12/2026` vs `05/12/2026` → GREEN; `formatCalculoDate` removed (only user) |

Route evidence: backend inline. Frontend is a separate repo with a disjoint surface and a contract fixed by the spec, about 300+ changed lines → one writer in parallel (Writer trigger a). Risk: item 1 (deletes stored readings and GridFS files) → one independent verifier at feature end.

## Log

- L1 (2026-12-24, user, verbatim): "Y en mis mediciones no quiero que se muestre un saldo. El saldo no puede mostrarse. Solamente la fecha en que se cargó es lo que vas a mostrar al igiual que el voucher muestra solo la fecha / admin/dashboard-calculator y el admin en el dashboard, donde están los medidores Va a poder borrar una carga de medición que haya cargado un inquilino."
- L2 (2026-12-24): user answered the /spec questions (only the date; vouchers untouched; hide in backend and frontend; any reading, no recalculation; hard delete with photos; keep the shared photo), set the spec to `Aprobado` and chose «Sí, implementala».
- L3: Backend done. T4 is covered by a real-Mongo smoke (disposable Docker `mongo:7` on :27418, app on :3418 with throwaway env, no `.env`) because the chain needs no new code and mocks would prove nothing: initial A (Nov, both photos) + chained B (Dec): B foto-anterior == A foto-actual; DELETE A → 200, GridFS files 3 → 2, B foto-anterior still 200 with the same bytes, B keeps 150 → 175 and its amount, `medicionPrevia: null`, its `fotoAnteriorFileId` is A's old current file; `anterior` = B (175, yaCargoEsteMes true); DELETE A again 404, bad id 400, no token 401; DELETE B → files 0, `anterior` inicial, a December upload again 201. Container stopped, scratch removed. Checks: jest 38 suites / 640 green, tsc, `eslint src test`, prettier clean.
- L4 (2026-12-24, user, verbatim): "10/03/2026 asi" — the dashboard «Fecha» column must use the same dd/mm/aaaa format as the modal. Added S12 and T12; spec scope, texts, step 9 and criteria updated.
- L5: Independent verifier (item 1): S1–S12 met, no blockers; real-Mongo probes on a disposable container covered legacy buffered readings, buffer hand-over, deleting the middle of A→B→C, repeated deletes and the date-only `me/cargas`; the real driver's missing-file error starts with `File not found`. Advisories, not fixed (noted): deleting A and B at the same instant can orphan A's current photo without a log line; two simultaneous deletes of one id both answer 200. Probes added as regression tests (backend 835fd52: legacy buffered reading, handed-over anterior photo, 12-character invalid id; the Córdoba-day date case was already in `meterRecords.test.js`); duplicate JSDoc fixed. Frontend: vitest 73 files / 964 green, vite build ok, Playwright full suite on port 5199 286/286. Spec marked `Implementado`.
- L6: Native RDD review (lineage review-5b84a4fadf333200, escalated with item 1, user granted): risk, resilience and reliability lenses; approved and acknowledged on 0017069 with non-blocking findings. Fixed after review (both resilience and reliability flagged it): a retry after a partial failure, or two concurrent deletes, could delete the photo already handed to the next reading. Each file is now deleted only if no other reading uses it (`exists` on `fotoAnteriorFileId`/`fotoActualFileId`); a failed check keeps and logs the file. RED (retry case deleted the file) → GREEN, jest calculos-medidor 68/68; real-Mongo smoke re-run including a simulated retry: the handed-over file kept, same bytes. Still open (noted): no automated jest test of the chain after a delete (S4 is covered by the smoke; no in-memory Mongo in the repo); the missing-file check matches the driver message `File not found` (confirmed against the real driver by the verifier).
