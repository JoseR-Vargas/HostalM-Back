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
| T1  | S1,S2    | inline            | pending | schemas, module, sede service |
| T2  | S1,S2    | inline            | pending | unidad service |
| T3  | S4       | inline            | pending | seed |
| T4  | S2,S3    | inline            | pending | DTOs + controllers |
| T5  | S5       | inline            | pending | README |
| T6  | S6       | inline (frontend) | pending | lib |
| T7  | S7       | inline (frontend) | pending | page |
| T8  | S8       | inline (frontend) | pending | route + nav |

Route evidence: writes run inline and sequentially; the frontend consumes the backend contract, and no unit has a Writer-trigger reason. Risk: item 2 (new endpoints rely on the JWT guard) → one independent verifier at feature end.

## Log

- L1 (2026-12-19, user, verbatim): "En el dashboard dele admin se deben de ver en el navbar todas las opciones, comprobantes, servicios, medidor, alquiler y cuando entres a cada uno de ellos el navbar te tiene q mostrar todos iguasl nuevamente. hoy no se estan mostrando todos y tengo que estar jugando y adivinando a ver cuando aparece la opcion que necesito. Necesito ampliar la visión de este proyecto. El panel de administración va a crecer. [...] Lo que sí que tenemos es que crear y pensar esto en ¡Qué hostal mayelewoo es la sede principal y dentro de Hostal Mayelewoo hay habitaciones y apartamentos. Y si anexamos otras direcciones u otros nombres de negocios, también podamos colocar apartamentos y/o habitaciones. Esto lo debe crear el admin. [...]" (full text in the session; the remaining parts belong to SPEC 03-05).
- L2 (2026-12-19, user, verbatim): "1) Sí me sirve esta división. 2 El inquilino no inicia sesión. 3 a) Una lista plana 4. a) Se marca como inactivo y se conserva el historial. también permitiendo liberar y dejar disponible la unidad para que se pueda alquilar nuevamente 5. Por ahora da la opción de colocar habitación 3, apartamento 2A o apartamento 2B. Permite esas opciones. Y el número de medidor no lo cargues en esta parte, que el inquilino solamente carga el número de medición, pero actualmente no están identificados los números de medidores."
- L3 (2026-12-19, user, verbatim): "Sí, dale. Me parece perfecto todo y cuando esté el PR listo para mergearlo, lo hago. Si puedes crear una rama aparte e ir trabajando, perfecto y dale para adelante."
- L4: User set the spec to «Aprobado». Backend baseline `npx jest`: 5 suites / 32 tests green.
