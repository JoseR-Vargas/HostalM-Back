# SPEC 26 — El inquilino carga un voucher sin los últimos 4 dígitos del comprobante

> **Estado:** Implementado
> **Depende de:** SPEC 08 (medidores y vouchers con sesión), SPEC 16 (acceso inquilino e historial de cargas)
> **Fecha:** 2026-12-30
> **Objetivo:** El formulario del voucher deja de pedir los últimos 4 dígitos del comprobante y `ref4` pasa a ser opcional en el backend.

## Por qué existe esta spec

Pedido del admin: "Hoy en dia el inquilino cuando va a cargar un voucher, le pide los ultimos 4 digitos del comprobante... ese campo vamos a eliminarlo... u ocultarlo... depende de lo que sea mas conveniente y lo mueves a opcional por si tiene algun bloqueo por la bd."

Hoy `ref4` es requerido en el schema (`@Prop({ required: true })`) y en el DTO (`@IsString`), y el formulario lo valida como 4 números.

## Alcance

**Incluye:**

- Backend (`Hostal_Mayelewoo_Backend`):
  - `src/vouchers/schemas/voucher.schema.ts`: `ref4` deja de ser requerido.
  - `src/vouchers/dto/create-voucher.dto.ts`: `ref4` pasa a `@IsOptional()` y `ref4?: string`.
  - `src/vouchers/vouchers.controller.ts`: copia `body.ref4` al DTO solo si viene; sin `ref4`, el voucher se crea igual.
  - `src/inquilinos/inquilinos.service.ts`: el tipo de la carga del historial tiene `ref4?: string`.
- Frontend (`Hostal_Mayelewoo_Frontend`):
  - `src/components/VoucherForm.jsx`: se quita el input «Últimos 4 dígitos del comprobante*», su filtro de dígitos y `ref4` de `EMPTY_FORM` y del envío.
  - `src/lib/vouchers.js`: se quita la validación `Los últimos 4 dígitos deben ser numéricos` (y `REF4_REGEX` si queda sin uso).
  - `src/pages/Dashboard.jsx` («Pagos recibidos»): se quita la columna `Ref 4` de `COLUMNS` y su valor en `VoucherRow`.
  - `src/lib/inquilinoCargas.js`: `voucherRow` omite el tramo `•••• ${ref4}` cuando el voucher no tiene `ref4`.
  - Tests afectados: `VoucherForm.test.jsx`, `vouchers.test.js`, `inquilinoCargas.test.js`, `Dashboard.test.jsx`, y los que armen un voucher con `ref4`.

**No incluye:**

- Migrar ni borrar el `ref4` de los vouchers ya guardados: se conservan tal cual.
- Cambiar el email de comprobantes ni otros campos del voucher.

## Modelo de datos

`Voucher.ref4` pasa de requerido a opcional (`string | undefined`). Sin migración: los documentos viejos lo conservan, los nuevos no lo tienen salvo que el body lo mande.

## Plan de implementación

1. Backend: `ref4` opcional en schema, DTO, controller y tipo del historial. Test: `POST /vouchers` sin `ref4` responde 201 y crea el voucher; con `ref4` lo guarda.
2. Frontend: quitar el campo y su validación de `VoucherForm.jsx` y `lib/vouchers.js`; actualizar sus tests.
3. Frontend: quitar la columna `Ref 4` de «Pagos recibidos»; actualizar `Dashboard.test.jsx`.
4. Frontend: `voucherRow` sin `ref4` muestra `fecha · monto · estado`; con `ref4` sigue `fecha · monto · •••• 1234 · estado`. Actualizar `inquilinoCargas.test.js`.

## Criterios de aceptación

- [x] `POST /vouchers` sin `ref4` responde 201 y el voucher queda guardado.
- [x] `POST /vouchers` con `ref4` guarda ese valor.
- [x] El formulario del voucher no muestra «Últimos 4 dígitos del comprobante*» y el envío no manda `ref4`.
- [x] El formulario ya no muestra el error `Los últimos 4 dígitos deben ser numéricos`.
- [x] «Pagos recibidos» no tiene la columna `Ref 4`.
- [x] En el historial del inquilino, un voucher sin `ref4` se ve `fecha · monto · estado`; uno viejo con `ref4` sigue con `•••• 1234`.
- [x] Los tests del backend y del frontend pasan.

## Decisiones tomadas y descartadas

- **Quitar el campo, no ocultarlo.** Un input oculto que no se manda es código muerto.
- **`ref4` opcional y se guarda si viene**, en vez de ignorarlo siempre: no rompe clientes viejos (PWA cacheada) que todavía lo manden.
- **Sin migración.** Los vouchers viejos conservan su `ref4`; pasarlo a opcional evita que Mongoose rechace los nuevos.
- **Quitar la columna `Ref 4` del admin** para todos, también para los vouchers viejos (decisión del admin).

## Riesgos identificados

- Una PWA vieja cacheada sigue mandando `ref4`: está cubierto, el backend lo acepta y lo guarda.
