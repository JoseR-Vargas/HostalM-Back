# SPEC 19 — Recibos enviados visibles en la app del inquilino

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 03, SPEC 06, SPEC 16, SPEC 17 (contrato digital)
> **Fecha:** 2026-12-24
> **Objetivo:** Cuando el admin envía un comprobante de alquiler o de servicios a un inquilino elegido del buscador, el PDF se guarda y el inquilino lo ve en `/app`, en dos tarjetas separadas, con un visor propio y sin opción de descarga.

## Por qué existe esta spec

Hoy `POST /api/comprobantes/enviar` (SPEC 01) solo manda el PDF por correo. No guarda nada y no sabe de qué inquilino es: recibe emails, no una estadía. El inquilino no tiene en la app dónde consultar sus recibos.

Esta spec:

- Hace que el envío reciba, opcionalmente, la estadía del inquilino (`inquilinoId`).
- Guarda el PDF en GridFS solo cuando el correo salió y la estadía es vigente.
- Muestra los recibos en `/app` en «Mis recibos de alquiler» y «Mis recibos de servicios».
- Los abre en un visor propio con pdf.js, sin botón de descarga.

La SPEC 17 (contrato digital) descartó el `iframe` porque falla en iOS y Android. Por eso el visor dibuja las páginas en `canvas`.

Cubre los dos repositorios:

- **Backend** (este repo): el campo nuevo del envío, la colección y el bucket, y los endpoints de lectura del inquilino.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): mandar `inquilinoId` desde Alquiler y Servicios, las dos tarjetas en `/app` y el visor.

## Alcance

**Incluye:**

- Campo opcional `inquilinoId` en `POST /api/comprobantes/enviar`.
- En `/comprobante-pago` (Alquiler) y `/comprobante-servicios` (Servicios), el front manda `inquilinoId` cuando el admin eligió el cliente o la propiedad ocupada del buscador (SPEC 03).
- Si el admin escribió el cliente a mano, o editó el cliente después de elegirlo, no se manda `inquilinoId`. El correo sale igual y no se guarda en la app.
- El PDF se guarda solo si se cumplen las dos condiciones:
  - el correo se envió (respuesta `201`);
  - `inquilinoId` es una estadía vigente (`fechaSalida: null`).
- Si `inquilinoId` es inválido, no existe o la estadía ya terminó, el correo se envía igual y no se guarda.
- Cada envío exitoso es un registro. Reenviar el mismo período deja dos filas.
- PDF en GridFS, bucket `comprobantes`, con su registro en la colección `comprobantes_enviados`.
- En `/app`, para el inquilino confirmado, dos tarjetas nuevas debajo de «Mis vouchers»:
  - «Mis recibos de alquiler» (tipo `pago`).
  - «Mis recibos de servicios» (tipo `servicios`).
- Cada tarjeta muestra los 10 más recientes de la estadía vigente, del más nuevo al más viejo.
- Cada fila muestra `período · dd/mm/aaaa` (fecha de envío). Tocarla abre el visor.
- Visor propio con pdf.js: muestra todas las páginas en `canvas`, con botón «Cerrar». Sin botón de descarga, sin abrir el visor nativo y sin link al archivo.
- El archivo se sirve con `Content-Disposition: inline` y `Cache-Control: no-store`, solo al inquilino dueño.
- Liberar la estadía conserva los recibos. Borrar al inquilino (SPEC 06) elimina también los recibos y sus PDF de todas las estadías que borra.
- Tests del backend y del frontend, e2e del flujo y documentación en los dos `README.md`.

**No incluye (para otras specs):**

- Que el admin liste, vea o borre los recibos guardados desde el panel.
- Guardar recibos enviados antes de esta spec.
- Guardar recibos enviados sin `inquilinoId` (cliente escrito a mano).
- Impedir capturas de pantalla o que alguien extraiga el PDF de la red. El visor solo evita ofrecer la descarga.
- Paginar o ver el historial completo de recibos.
- Mostrar recibos de estadías anteriores del mismo inquilino.
- Notificaciones push o avisos de recibo nuevo.
- Reemplazar o deduplicar recibos por período.

## Modelo de datos

### `comprobantes_enviados`

```ts
// src/comprobantes/schemas/comprobante-enviado.schema.ts (shape)
@Schema({ timestamps: true, collection: 'comprobantes_enviados' })
export class ComprobanteEnviado {
  inquilino: Types.ObjectId; // ref 'Inquilino' (the stay), indexed
  tipo: 'pago' | 'servicios';
  periodo: string;           // as sent in the form
  archivoId: Types.ObjectId; // GridFS file id, bucket 'comprobantes'
  nombreArchivo: string;     // original name of the uploaded PDF
  messageId: string;         // id returned by MailService
  enviadoEn: Date;           // send time, used for ordering and the row date
}
// Index: { inquilino: 1, tipo: 1, enviadoEn: -1 }
```

GridFS: bucket `comprobantes`, `contentType: 'application/pdf'`, metadata `{ inquilino, tipo }`.

### `POST /api/comprobantes/enviar` (cambia)

Campo nuevo en el `multipart/form-data`:

| Campo         | Tipo   | Regla                                                                 |
| ------------- | ------ | --------------------------------------------------------------------- |
| `inquilinoId` | string | Opcional. Si viene y no es un ObjectId válido, se ignora (no da 400). |

El resto del contrato de la SPEC 01 no cambia. La respuesta `201` agrega `guardado`:

```json
{ "success": true, "message": "Comprobante enviado", "data": { "id": "<messageId>", "guardado": true } }
```

- `guardado: true`: se guardó para la app.
- `guardado: false`: no vino `inquilinoId`, no es una estadía vigente, o falló el guardado en GridFS.
- Si el correo falla (`502` o `503`), no se guarda nada.
- Un fallo de GridFS después de enviar el correo no cambia el `201`: responde `guardado: false` y se registra en el log.

### `GET /api/auth/inquilinos/me/cargas` (cambia)

Agrega dos listas a `data`, con la misma estadía y las mismas reglas de la SPEC 16 (pendiente o sin estadía: listas vacías):

```json
{
  "success": true,
  "data": {
    "mediciones": [],
    "vouchers": [],
    "recibosAlquiler": [
      { "_id": "…", "periodo": "Diciembre 2026", "enviadoEn": "2026-12-24T18:00:00.000Z" }
    ],
    "recibosServicios": []
  }
}
```

- Máximo 10 por lista, ordenados por `enviadoEn` descendente.
- Solo `_id`, `periodo` y `enviadoEn`.

### `GET /api/auth/inquilinos/me/recibos/:id/archivo` (nuevo)

Con `JwtAuthGuard` y `@Roles('inquilino')`. La estadía vigente se busca como en `me` (SPEC 05).

- `200`: el PDF, con `Content-Type: application/pdf`, `Content-Disposition: inline` y `Cache-Control: no-store`.

| Caso                                                         | Status | `message`                           |
| ------------------------------------------------------------ | ------ | ----------------------------------- |
| Sin token, token inválido o vencido                          | 401    | Respuesta estándar.                 |
| Token de admin                                               | 403    | `No tenés permiso para esta acción` |
| Cuenta borrada o inactiva                                    | 401    | Igual que `me`.                     |
| Id inválido, inexistente, de otra estadía o estadía pendiente | 404    | `Recibo no encontrado`              |

### Frontend

- Alquiler y Servicios guardan `inquilinoId` en `values` al elegir del buscador. Se borra si el admin edita «Cliente» a mano.
- `src/lib/inquilinoCargas.js`: formato de la fila de recibo y `fetchReciboPdf(token, id)` (devuelve un `ArrayBuffer`).
- Visor: componente nuevo `src/components/PdfViewer.jsx`, con `pdfjs-dist`. Recibe el `ArrayBuffer`, no una URL.

### Textos de la interfaz

| Lugar                  | Texto                                                                          |
| ---------------------- | ------------------------------------------------------------------------------ |
| Títulos de las tarjetas | «Mis recibos de alquiler» y «Mis recibos de servicios»                         |
| Tarjeta vacía          | «Todavía no tenés recibos de alquiler.» / «Todavía no tenés recibos de servicios.» |
| Fila                   | `Diciembre 2026 · 24/12/2026`                                                  |
| Visor cargando         | «Cargando recibo…»                                                             |
| Error al abrir         | «No se pudo abrir el recibo.»                                                  |
| Botón del visor        | «Cerrar»                                                                       |

## Plan de implementación

### Backend (este repo)

1. Schema `ComprobanteEnviado` y helper de GridFS del bucket `comprobantes` (guardar, leer, borrar), siguiendo `src/inquilinos/contratos.storage.ts`. Tests del storage.
2. Servicio `ComprobantesEnviadosService.guardar(...)`: valida que la estadía sea vigente, guarda el PDF y el registro, y devuelve `true` o `false` sin lanzar. Tests: estadía vigente, liberada, inexistente, id inválido y fallo de GridFS.
3. `EnviarComprobanteDto` con `inquilinoId` opcional, y el controller llama a `guardar` solo después de un envío exitoso. Tests: `guardado: true`, `guardado: false` sin id, con estadía liberada, y nada guardado con `502` y `503`.
4. `cargasDeEstadia` agrega `recibosAlquiler` y `recibosServicios` con el límite, el orden y los campos del contrato. Tests: más de 10 recibos, separación por tipo, otra estadía, pendiente.
5. Endpoint `GET /api/auth/inquilinos/me/recibos/:id/archivo` con sus headers y errores. Tests: 200 con headers, 401, 403, 404 por otra estadía e id inválido.
6. Borrar inquilino (SPEC 06) elimina también sus `comprobantes_enviados` y los archivos del bucket. Liberar no los toca. Tests de los dos casos.
7. `README.md`: el campo `inquilinoId`, `guardado`, las listas nuevas de `me/cargas` y el endpoint del archivo.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

8. Alquiler y Servicios mandan `inquilinoId` al elegir del buscador y lo borran al editar el cliente a mano. Tests de las dos páginas.
9. `inquilinoCargas.js`: fila de recibo y `fetchReciboPdf`. Tests unitarios.
10. `PdfViewer.jsx` con `pdfjs-dist`: carga, páginas en `canvas`, error y «Cerrar», sin link ni botón de descarga. Tests de componente.
11. `AppHome.jsx`: las dos tarjetas nuevas, sus vacíos y la apertura del visor. Tests de componente.
12. e2e: el admin envía un recibo de alquiler y uno de servicios eligiendo al inquilino del buscador; el inquilino los ve cada uno en su tarjeta y abre el visor; un envío con cliente escrito a mano no aparece.
13. `README.md`: las tarjetas y el visor.

## Criterios de aceptación

- [ ] Enviar un comprobante con `inquilinoId` de una estadía vigente responde `201` con `guardado: true` y crea un registro en `comprobantes_enviados` y un archivo en el bucket `comprobantes`.
- [ ] Enviar sin `inquilinoId`, con un id inválido o con una estadía liberada responde `201` con `guardado: false` y no crea registros.
- [ ] Un envío que responde `502` o `503` no crea registros ni archivos.
- [ ] Reenviar el mismo tipo y período crea un segundo registro.
- [ ] `me/cargas` devuelve `recibosAlquiler` solo con tipo `pago` y `recibosServicios` solo con tipo `servicios`, máximo 10 cada uno, del más nuevo al más viejo.
- [ ] Un inquilino pendiente o sin estadía recibe las dos listas vacías.
- [ ] `me/recibos/:id/archivo` devuelve el PDF con `Content-Disposition: inline` y `Cache-Control: no-store` al dueño, y `404` para un recibo de otra estadía.
- [ ] El token de admin recibe `403` en `me/recibos/:id/archivo`.
- [ ] Liberar la estadía conserva los recibos. Borrar al inquilino elimina sus registros y archivos.
- [ ] En `/app`, el inquilino confirmado ve «Mis recibos de alquiler» y «Mis recibos de servicios» como tarjetas separadas, debajo de «Mis vouchers».
- [ ] Cada fila muestra `período · dd/mm/aaaa`.
- [ ] Tocar una fila abre el visor con todas las páginas del PDF, en iOS Safari y en Chrome de Android.
- [ ] El visor no muestra botón ni link de descarga y no abre el visor nativo del navegador.
- [ ] Elegir un inquilino del buscador y después editar «Cliente» a mano envía el comprobante sin `inquilinoId`.
- [ ] Los tests del backend y del frontend pasan, y el e2e del flujo pasa.

## Decisiones

- **Sí:** `inquilinoId` explícito y opcional. Asocia el recibo sin adivinar y no rompe el envío con cliente escrito a mano.
- **No:** buscar la estadía por email de los destinatarios. Un email mal escrito no coincide o coincide con otro inquilino.
- **No:** `inquilinoId` obligatorio. Rompe el uso actual con texto libre de la SPEC 01.
- **Sí:** guardar solo si el correo salió. La app muestra lo mismo que llegó al correo.
- **Sí:** un id inválido o una estadía no vigente envían el correo y no guardan. Un id viejo no bloquea el envío.
- **Sí:** cada envío es un registro. Reemplazar por período borraría un recibo que el inquilino ya recibió por correo.
- **Sí:** visor propio con pdf.js en `canvas`. Funciona igual en iOS y Android y no ofrece descarga.
- **No:** abrir en pestaña nueva como «Ver contrato». El visor nativo del celular deja guardar y compartir.
- **No:** `iframe`. Ya descartado en la SPEC 17 (contrato digital) por fallar en móviles.
- **Sí:** el visor recibe el PDF como `ArrayBuffer` desde un `fetch` con token. No queda ninguna URL del archivo en la página.
- **Sí:** dos tarjetas separadas, una por tipo, con los 10 más recientes. Mismo criterio que «Mis mediciones» y «Mis vouchers» (SPEC 16).
- **Sí:** las listas van dentro de `me/cargas`. `/app` ya pide ese endpoint y evita una llamada más.
- **Sí:** liberar conserva y borrar elimina, como el contrato de la SPEC 17.
- **No:** gestión de recibos desde el panel del admin. Va en otra spec.

## Riesgos

| Riesgo                                                        | Mitigación                                                                                         |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| El correo salió pero GridFS falla                             | Responde `201` con `guardado: false` y se registra en el log. El admin sabe que no quedó en la app. |
| `pdfjs-dist` suma peso al bundle de la PWA                    | Cargar el visor y el worker de pdf.js con import dinámico, solo al abrir un recibo.                |
| Un usuario técnico puede extraer el PDF de la red o capturarlo | Fuera de alcance. La spec solo evita ofrecer la descarga.                                          |
| PDF de muchas páginas lento en celulares viejos               | Los comprobantes son de 1 o 2 páginas; el límite de 5 MB de la SPEC 01 sigue vigente.              |

## Lo que **no** entra en esta spec

- Ver o borrar recibos desde el panel del admin.
- Recibos enviados antes de esta spec o sin `inquilinoId`.
- Impedir capturas o la extracción del PDF.
- Historial completo, paginación o recibos de estadías anteriores.
- Notificaciones de recibo nuevo.
- Reemplazar o deduplicar recibos por período.

Cada uno de esos, si llega, va en su propia spec.
