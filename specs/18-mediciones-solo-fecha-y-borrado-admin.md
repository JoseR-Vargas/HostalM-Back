# SPEC 18 — Mediciones solo con fecha para el inquilino y borrado de mediciones por el admin

> **Estado:** Implementado
> **Depende de:** SPEC 16, SPEC 17 (medición anterior encadenada)
> **Fecha:** 2026-12-24
> **Objetivo:** El inquilino ve en «Mis mediciones» solo la fecha de cada carga, sin lecturas, consumo ni monto, y el admin puede borrar una medición desde `/admin/dashboard-calculator`.

## Por qué existe esta spec

- «Mis mediciones» en `/app` muestra hoy `24/12/2026 · 362,5 → 375,8 · 13,3 kWh · $ 5.842,16`. El monto no se le puede mostrar al inquilino. Las lecturas y el consumo tampoco: la fila solo confirma que la carga se hizo.
- El admin no tiene forma de borrar una medición mal cargada. Desde la SPEC 17 (medición anterior encadenada) hay una sola medición por estadía y mes, así que una carga equivocada también bloquea la carga correcta de ese mes.

## Alcance

**Incluye:**

- «Mis mediciones» (`/app`) muestra en cada fila solo la fecha de carga: `24/12/2026`.
- `GET /api/auth/inquilinos/me/cargas` deja de devolver lecturas, consumo y monto de las mediciones: cada medición trae solo `_id` y `fechaRegistro`.
- Endpoint nuevo `DELETE /api/calculos-medidor/:id`, solo para el admin.
- En `/admin/dashboard-calculator`, una columna «Acciones» con un botón «Borrar» en cada fila y un modal de confirmación.
- La columna «Fecha» de `/admin/dashboard-calculator` muestra la fecha como `dd/mm/aaaa`, con ceros: `10/03/2026`.
- El borrado es definitivo: se borran el registro y sus fotos en GridFS (bucket `calculosMedidor`).
- Se puede borrar cualquier medición: legadas sin estadía, iniciales, encadenadas, la última o una del medio.
- Si la medición siguiente de la estadía usa la foto actual de la borrada como «foto anterior» (`medicionPrevia`), esa foto se conserva y pasa a ser la foto anterior propia de la siguiente.
- Tests del backend y del frontend, e2e de los dos flujos y documentación en los dos `README.md`.

**No incluye (para otras specs):**

- Cambios en «Mis vouchers»: sigue mostrando fecha · monto · •••• últimos 4 · estado.
- Recalcular las mediciones siguientes cuando se borra una del medio. Conservan su anterior, su consumo y su monto.
- Borrado lógico, papelera o deshacer.
- Que el inquilino borre o edite sus propias mediciones.
- Borrar vouchers desde el dashboard.
- Restaurar la lectura corregida por el admin (SPEC 17) que haya consumido la medición borrada.

## Modelo de datos

Esta spec no agrega campos ni colecciones. Reusa `calculos_medidor` de la SPEC 17 (medición anterior encadenada).

### Respuesta de `GET /api/auth/inquilinos/me/cargas` (cambia)

```ts
// src/inquilinos/inquilinos.service.ts — cargasDeEstadia
interface MedicionDeEstadia {
  _id: Types.ObjectId;
  fechaRegistro: Date;
}
// select('fechaRegistro'): no medicionAnterior, medicionActual, consumoCalculado or montoTotal.
// Vouchers are unchanged: select('timestamp monto ref4 estado').
```

### `DELETE /api/calculos-medidor/:id` (nuevo)

- Guardias: `JwtAuthGuard`, `RolesGuard`, `@Roles('admin')`, como el resto del controller.
- `:id` pasa por `ParseObjectIdPipe` (`src/sedes/parse-object-id.pipe.ts`).

| Caso | Respuesta |
| --- | --- |
| Borrada | 200 `{ success: true, message: 'Medición borrada' }` |
| Id inválido | 400 `Id inválido` |
| No existe | 404 `Medición no encontrada` |
| Sin token | 401 |
| Token de inquilino | 403 |

### Cómo se borra (backend, `CalculosMedidorService.borrar(id)`)

1. Buscar la medición. Si no existe, 404 `Medición no encontrada`.
2. Buscar la medición siguiente que la usa como anterior: `{ medicionPrevia: id }`. Si existe, se le copia la foto actual de la borrada como foto anterior propia, en un solo `updateOne`:
   - `fotoAnteriorFileId` ← `fotoActualFileId` de la borrada (si tiene).
   - `fotoAnteriorData` ← `fotoActualData` de la borrada (incluye `data` en las fotos legadas guardadas como buffer).
   - `medicionPrevia` ← `null`.
   Así `getFotoAnteriorResource` encuentra la foto propia antes de mirar `medicionPrevia`, y la URL `/api/calculos-medidor/:id/foto-anterior` de la siguiente sigue funcionando.
3. Borrar el documento.
4. Borrar de GridFS los archivos propios de la borrada que nadie más usa:
   - `fotoAnteriorFileId` (solo lo tienen la medición inicial y las legadas).
   - `fotoActualFileId`, salvo que se haya pasado a la siguiente en el paso 2.
   Antes de borrar cada archivo se comprueba que ninguna otra medición lo use (`fotoAnteriorFileId` o `fotoActualFileId`). Así un reintento después de un fallo parcial, o dos borrados simultáneos, no eliminan la foto traspasada. Si esa comprobación falla, el archivo se conserva y se registra en el log.
   Un archivo que ya no existe en GridFS cuenta como borrado. Si el borrado de un archivo falla, se registra en el log con su `fileId` y la respuesta sigue siendo 200: el documento ya se borró y el archivo queda huérfano.

Efectos sobre la cadena de la SPEC 17, sin código nuevo:

- La próxima carga de la estadía usa como anterior la última medición que quede (`anteriorDeEstadia`). Si no queda ninguna, vuelve a ser la carga inicial y el inquilino carga la anterior a mano.
- Si se borra la medición del mes en curso, el índice único de `mes` libera ese mes y el inquilino puede volver a cargarlo.

### Frontend

- `src/lib/inquilinoCargas.js`: `medicionRow({ fechaRegistro })` devuelve `formatFecha(fechaRegistro)`, por ejemplo `24/12/2026`.
- `src/lib/meterRecords.js`: `deleteCalculo(token, id)` hace `DELETE /api/calculos-medidor/:id` con el token del admin.
- `src/components/BorrarMedicionModal.jsx`: modal de confirmación, con la misma forma que `BorrarInquilinoModal` (SPEC 06).
- `src/pages/DashboardCalculator.jsx`: columna «Acciones» al final de `COLUMNS` y botón «Borrar» en `CalculoRow`. Al borrar, la fila sale de la lista sin recargar y las métricas del mes se recalculan.

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| Columna nueva | `Acciones` |
| Botón de cada fila | `Borrar` (aria-label `Borrar la medición de {Nombre} {Apellido}`) |
| Título del modal | `Borrar medición` |
| Cuerpo del modal | `¿Borrar la medición de {Nombre} {Apellido} del {dd/mm/aaaa}? Se borran también sus fotos. No se puede deshacer.` |
| Botones del modal | `Cancelar` y `Borrar` |
| Mientras borra | `Borrando…` (botón deshabilitado) |
| Error | El `message` del backend dentro del modal; el modal queda abierto y la fila se mantiene |
| Fila de «Mis mediciones» | `24/12/2026` |
| Columna «Fecha» del dashboard | `10/03/2026` (antes `10/3/2026`) |

## Plan de implementación

### Backend (este repo)

1. `cargasDeEstadia` selecciona solo `fechaRegistro` en las mediciones, y se actualiza el tipo `MedicionDeEstadia`. Tests: la respuesta de `me/cargas` no trae `medicionAnterior`, `medicionActual`, `consumoCalculado` ni `montoTotal`, y los vouchers no cambian.
2. `CalculosMedidorService.borrar(id)` con los pasos 1 a 4. Tests unitarios:
   - medición sin siguiente (borra las dos fotos);
   - medición con siguiente encadenada (la foto actual pasa a la siguiente y no se borra);
   - foto legada guardada como buffer;
   - 404;
   - archivo ya ausente en GridFS;
   - fallo al borrar un archivo (se registra en el log y responde 200).
3. `DELETE /api/calculos-medidor/:id` en el controller. Tests HTTP: 200, 400, 404, 401 y 403. Se agrega a la matriz de `src/auth/admin-endpoints.spec.ts`.
4. Test de la cadena: después de borrar la medición del mes, `GET /api/calculos-medidor/anterior` devuelve como anterior la última que queda y permite cargar ese mes otra vez.
5. README: el endpoint nuevo, la respuesta reducida de `me/cargas` y los efectos sobre la cadena.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

6. `medicionRow` solo con la fecha y sus tests (`inquilinoCargas.test.js`, `AppHome.test.jsx`).
7. `deleteCalculo` en `meterRecords.js`, con tests.
8. `BorrarMedicionModal` y su test: confirmar, cancelar, mientras borra y error del backend.
9. Columna «Acciones» y botón «Borrar» en `DashboardCalculator.jsx`; la fila sale de la lista y las métricas se recalculan. Tests en `DashboardCalculator.test.jsx`. La columna «Fecha» usa el mismo formato `dd/mm/aaaa` que el modal.
10. e2e:
    - el admin borra una medición en `/admin/dashboard-calculator` y la fila desaparece;
    - «Cancelar» no borra nada;
    - un error del backend se muestra en el modal;
    - «Mis mediciones» en `/app` muestra solo la fecha.
11. README: la acción «Borrar» del dashboard y el formato nuevo de «Mis mediciones».

## Criterios de aceptación

- [ ] «Mis mediciones» en `/app` muestra cada fila solo como `dd/mm/aaaa`, sin `→`, `kWh` ni `$`.
- [ ] «Mis vouchers» se ve igual que antes.
- [ ] La respuesta de `GET /api/auth/inquilinos/me/cargas` no contiene `medicionAnterior`, `medicionActual`, `consumoCalculado` ni `montoTotal` en ninguna medición.
- [ ] `DELETE /api/calculos-medidor/:id` responde 200 con el token del admin, 401 sin token, 403 con token de inquilino, 400 `Id inválido` y 404 `Medición no encontrada`.
- [ ] Después de borrar, la medición ya no aparece en `GET /api/calculos-medidor` ni en `me/cargas`, y sus fotos propias ya no están en GridFS.
- [ ] Si se borra una medición que otra usa como anterior, la siguiente sigue mostrando su foto anterior en el dashboard y ese archivo de GridFS no se borra.
- [ ] Si se borra la medición del mes, el inquilino puede volver a cargar ese mes, con la última medición restante como anterior (o como carga inicial si no queda ninguna).
- [ ] Las mediciones siguientes conservan su anterior, su consumo y su monto.
- [ ] En `/admin/dashboard-calculator`, «Borrar» abre el modal con el texto de la tabla. «Cancelar» no borra. «Borrar» saca la fila y actualiza las métricas del mes. Un error del backend se muestra en el modal y la fila se mantiene.
- [ ] Pasan los tests del backend (`npx jest`), los del frontend (`npx vitest run`) y los e2e nuevos.
- [ ] La columna «Fecha» del dashboard muestra `10/03/2026`, no `10/3/2026`.
- [ ] Los dos `README.md` documentan los cambios.

## Decisiones

- **Solo la fecha en «Mis mediciones».** Se sacan el monto, las lecturas y el consumo. La fila solo confirma la carga, como pidió el usuario.
- **El dato no viaja al teléfono.** El backend deja de mandar lecturas, consumo y monto en `me/cargas`. Ocultarlo solo en la pantalla dejaba el monto visible en la red. Descartado.
- **Vouchers sin cambios.** Fuera de esta spec por decisión del usuario.
- **Se puede borrar cualquier medición, sin recalcular.** Limitarlo a la última de cada estadía protegía la cadena, pero no permitía corregir un error viejo. Descartado.
- **Borrado definitivo con fotos.** El borrado lógico obligaba a filtrar en todas las listas y conservaba fotos que nadie necesita. Descartado.
- **La foto compartida se conserva y pasa a la siguiente.** Borrarla dejaba a la medición siguiente sin evidencia de su lectura anterior. Descartado.
- **El modal sigue la forma de `BorrarInquilinoModal` (SPEC 06).** Es el patrón de borrado que el admin ya conoce.
- **La lectura corregida consumida no se restaura.** Después de borrar, la anterior sale de la última medición que quede. Si hace falta otra corrección, el admin la carga con «Corregir lectura anterior».

## Riesgos

- **El admin borra la medición equivocada.** No se puede deshacer. Se mitiga con el modal, que muestra nombre, apellido y fecha.
- **Borrar una medición del medio deja la cadena con un salto.** La siguiente conserva su anterior, que ya no coincide con ninguna medición guardada. Es aceptado: el monto ya se cobró con esos valores.
- **Archivos huérfanos en GridFS.** Puede pasar si falla el borrado de un archivo después de borrar el documento. Se registra el `fileId` en el log para borrarlo a mano.
- **El inquilino carga mientras el admin borra.** La carga usa como anterior la medición que se está borrando. El índice único de `mes` evita dos mediciones del mismo mes. Es aceptado por baja probabilidad.
- **Frontend publicado antes que el backend.** Al frontend nuevo no le falta nada: usa solo `fechaRegistro`, que el backend actual ya manda. El backend sin el `DELETE` responde 404 al botón «Borrar». Por eso se despliega primero el backend.
