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
| T1  | S1,S2 | inline            | pending | schema, DTOs, service |
| T2  | S2    | inline            | pending | controllers |
| T3  | S3    | inline            | pending | SedesService changes |
| T4  | S4    | inline            | pending | README |
| T5  | S5    | inline (frontend) | pending | lib + /sedes |
| T6  | S6,S7 | inline (frontend) | pending | ComboboxField + receipts |
| T7  | S8    | inline (frontend) | pending | e2e |

Route evidence: inline and sequential (frontend consumes the backend contract; no Writer-trigger reason). Risk: item 2 (new JWT-guarded endpoints that write tenant personal data) → one independent verifier at feature end.

## Log

- L1 (2026-12-20, user, verbatim): "Bien allí cargué en sedes las habitaciones y los apartamentos. Ahora lo que está faltando es Colocar otro botón, el cual abra un modal y le cargue información a la habitación o apartamento del inquilino. y esa misma información pueda ser seleccionada. Por ejemplo cuando estés en alquiler El input de propiedad o cliente, ambos sean un select. donde puedas cargar tanto el cliente o inquilino o la propiedad que quieras seleccionar, y ella misma te traiga adjuntada por defecto el correo Y esto aplicaría lo mismo para servicios."
- L2: Clarifications (all recommended options chosen): scope inquilinos + Alquiler + Servicios; nombre, apellido, DNI, correo, optional second correo; one tenant per unit; liberar keeps history; searchable select that allows manual typing; «Nombre Apellido» / «Dirección Unidad»; one record per stay; editable move-in date defaulting to today; tenants shown per unit in /sedes; propiedad lists active units, occupied units cannot be deactivated.
- L3: User set the spec to «Aprobado».
