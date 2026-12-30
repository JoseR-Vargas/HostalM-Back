# SPEC 25 — El admin cambia la sede y la unidad de un inquilino confirmado

> **Estado:** Implementado
> **Depende de:** SPEC 05 (registro de inquilinos)
> **Fecha:** 2026-12-30
> **Objetivo:** En «Editar inquilino», el admin puede mudar a un inquilino confirmado a otra unidad, de la misma sede o de otra.

## Por qué existe esta spec

Pedido del admin: "El admin debera poder editar la unidad y la sede, hoy en dia no puede."

Hoy SPEC 05 deja la sede y la unidad fijas en un inquilino confirmado: el formulario las deshabilita y `PATCH /api/inquilinos/:id` responde `409 El inquilino ya tiene unidad`.

## Reglas

- `PATCH /api/inquilinos/:id` acepta `sedeId` y `unidadId` también en un inquilino confirmado.
- Un confirmado siempre queda con unidad. Para dejarlo sin unidad se usa «Liberar» (sin cambio).
- La unidad nueva tiene que ser de la sede final (la nueva, o la actual si `sedeId` no viene). Si no: `400 La unidad no pertenece a la sede`. Cambiar solo la sede, sin unidad de esa sede, da el mismo 400.
- La sede final tiene que estar activa (`409 La sede está inactiva`) y la unidad nueva activa (`409 La unidad está inactiva`).
- La unidad nueva tiene que estar libre (`409 La unidad ya tiene un inquilino`, por el índice único de SPEC 05).
- Si `sedeId` y `unidadId` son los actuales, no se valida nada de lugar: así se pueden editar los otros datos aunque la sede o la unidad actuales estén inactivas.
- La estadía es la misma (mismo `_id`): sus mediciones, vouchers y recibos siguen siendo suyos. Cada medición y voucher ya guarda la unidad en la que se cargó, así que el historial no cambia.
- El inquilino pendiente no cambia: mismas reglas de SPEC 05.

## Frontend (`Hostal_Mayelewoo_Frontend`)

- En «Editar» de un confirmado, «Sede» y «Unidad» quedan habilitados.
- «Unidad» ofrece las unidades libres y activas de la sede elegida, más la unidad actual cuando la sede elegida es la actual.
- Para un confirmado, «Unidad» no tiene la opción «Sin unidad» vacía permitida: sin unidad, el formulario muestra `Elegí la unidad`. Ayuda del campo: `Un inquilino confirmado siempre tiene unidad.`
- El `PATCH` de un confirmado manda `sedeId` y `unidadId`.

## Criterios de aceptación

- [x] Mudar a un confirmado a otra unidad libre de su sede responde 200 y la estadía queda en la unidad nueva.
- [x] Mudar a un confirmado a una unidad de otra sede (con `sedeId`) responde 200 y cambia sede y unidad.
- [x] Cambiar solo la sede de un confirmado responde `400 La unidad no pertenece a la sede`.
- [x] Mandar la sede y la unidad actuales no valida la sede ni la unidad.
- [x] En el formulario, editar a un confirmado permite elegir otra sede y otra unidad, y las manda en el `PATCH`.
