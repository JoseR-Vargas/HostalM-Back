# SPEC 17 — Contrato digital del inquilino

> **Estado:** Implementado
> **Depende de:** SPEC 03, SPEC 05, SPEC 06, SPEC 08
> **Fecha:** 2026-12-23
> **Objetivo:** El admin carga desde `/admin/inquilinos` el contrato en PDF y la fecha de vencimiento de cada estadía, y el inquilino los ve en «Mi perfil», donde puede leer y descargar el contrato.

## Por qué existe esta spec

Hoy el contrato de cada inquilino vive fuera del sistema. El inquilino no tiene dónde consultarlo, y el admin no ve de un vistazo qué contratos están por vencer.

La fecha de entrada ya existe: es `fechaEntrada` (SPEC 03), que el admin edita en el modal «Editar inquilino» y que la interfaz muestra como «Fecha de registro». Falta la fecha de vencimiento del contrato y el archivo.

Usa el número 17 porque del 07 al 15 ya están reservados (ver Decisiones de la SPEC 08) y la 16 es la última.

Cubre los dos repositorios:

- **Backend** (este repo): los campos nuevos de la estadía, el PDF en GridFS y los endpoints del admin y del inquilino.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): el vencimiento en «Editar inquilino», el modal «Contrato», la columna del vencimiento y la sección del contrato en «Mi perfil».

La implementación sale de `master` en una rama nueva en cada repo, en un worktree aparte. Hay otra sesión trabajando en los checkouts principales.

## Alcance

**Incluye:**

- Campo nuevo `fechaVencimientoContrato` en la estadía, opcional, posterior a `fechaEntrada`.
- El admin carga, cambia y borra el vencimiento desde el modal «Editar inquilino», junto a la fecha de registro.
- Un contrato en PDF por estadía, guardado en GridFS (bucket `contratos`).
- Un botón «Contrato» en cada fila de `/admin/inquilinos` que abre un modal para subir, reemplazar, ver, descargar y borrar el PDF.
- Subir un PDF a una estadía que ya tiene uno reemplaza el anterior.
- El admin carga contrato a cualquier estadía vigente, pendiente o confirmada.
- Solo PDF, hasta 10 MB.
- Una columna «Vencimiento del contrato» en la tabla del admin.
- En «Mi perfil» (`/app/perfil`): una fila «Vencimiento del contrato» y una sección «Contrato» con «Ver contrato» (abre el PDF en una pestaña nueva) y «Descargar».
- Una etiqueta junto al vencimiento, en la tabla del admin y en «Mi perfil»: «Vencido», «Vence hoy» o «Vence en N días» cuando faltan 30 días o menos.
- Liberar la estadía (`fechaSalida`) conserva el PDF. Borrar al inquilino (SPEC 06) elimina también los PDF de todas las estadías que borra.
- Tests del backend y del frontend, e2e de los flujos y documentación en los dos `README.md`.

**No incluye (para otras specs):**

- Avisos por correo o notificaciones de vencimiento. Requieren un proceso programado y la SPEC 07.
- Historial de contratos por estadía. Solo existe el vigente.
- Ver los contratos de estadías cerradas. El PDF queda guardado, pero no hay pantalla para verlo.
- Firma digital o aceptación del contrato por el inquilino.
- Visor de PDF embebido dentro de la app.
- Que el inquilino suba su propio contrato.
- Cambiar la etiqueta «Fecha de registro» por «Fecha de entrada».

## Modelo de datos

### Estadía (`inquilinos`)

Dos campos nuevos en `src/inquilinos/schemas/inquilino.schema.ts`:

```ts
/** Optional. Must be later than `fechaEntrada`. */
@Prop({ type: Date, default: null })
fechaVencimientoContrato: Date | null;

/** The PDF in the `contratos` GridFS bucket; `null` while nothing was uploaded. */
@Prop({ type: ContratoSchema, default: null })
contrato: {
  fileId: Types.ObjectId;   // _id of the file in GridFS
  tamano: number;           // bytes
  subidoEn: Date;
} | null;
```

- Las estadías existentes quedan con los dos campos en `null`. No hay migración.
- `fechaVencimientoContrato` se guarda y se devuelve con el mismo formato y las mismas funciones que `fechaEntrada` (`fechaToDate` y `dateToFecha` de `src/inquilinos/fechas.ts`).
- La regla «posterior a `fechaEntrada`» es estricta: el mismo día es inválido. Se valida también cuando el admin cambia `fechaEntrada` y la estadía ya tiene vencimiento.

### GridFS

- Bucket `contratos`, con el mismo patrón que `getBucket()` de `src/vouchers/vouchers.service.ts`.
- El archivo se guarda con `contentType: 'application/pdf'` y `filename: contrato-<dniNormalizado>.pdf`.
- Al reemplazar, primero se sube el nuevo, después se actualiza `contrato` en la estadía y al final se borra el archivo viejo. Un fallo al borrar el viejo se registra en el log y no falla la respuesta.

### Contrato de los endpoints del admin

Todos con `JwtAuthGuard` y `@Roles('admin')`, sobre la estadía vigente (`:id`), como `PATCH /api/inquilinos/:id`.

| Método y ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `PATCH /api/inquilinos/:id` | Acepta `fechaVencimientoContrato`: fecha o `null` (lo borra). | Como hoy. |
| `PUT /api/inquilinos/:id/contrato` | `multipart/form-data`, campo `contrato`. | `200` con `{ success: true, data: { contrato: { tamano, subidoEn } } }`. |
| `GET /api/inquilinos/:id/contrato` | — | `200` con el PDF. |
| `DELETE /api/inquilinos/:id/contrato` | — | `200` con `{ success: true }`. |

`GET /api/inquilinos` agrega a cada fila `fechaVencimientoContrato` (`YYYY-MM-DD` o `null`) y `contrato` (`{ tamano, subidoEn }` o `null`). Nunca devuelve `fileId`.

### Contrato del endpoint del inquilino

`GET /api/auth/inquilinos/me/contrato`, con `JwtAuthGuard` y `@Roles('inquilino')`. La estadía vigente se busca como en `me` (SPEC 05).

`GET /api/auth/inquilinos/me` agrega al perfil `fechaVencimientoContrato` (`YYYY-MM-DD` o `null`) y `contrato` (`{ tamano, subidoEn }` o `null`). Sin estadía vigente, los dos van en `null`.

### Respuesta con el PDF

Los dos `GET .../contrato` responden con:

- `Content-Type: application/pdf`
- `Content-Disposition: inline; filename="contrato-<dniNormalizado>.pdf"`
- `Cache-Control: no-store`

### Errores

| Caso | Status | `message` |
| --- | --- | --- |
| Sin token o token inválido o vencido | 401 | Respuesta estándar. |
| Token del rol equivocado | 403 | `No tenés permiso para esta acción` |
| Estadía inexistente (admin) | 404 | `Inquilino no encontrado`, igual que `PATCH /api/inquilinos/:id`. |
| Estadía cerrada (admin) | 409 | `La estadía ya terminó`, igual que `PATCH /api/inquilinos/:id`. |
| `PUT` sin archivo | 400 | `Falta el archivo del contrato` |
| Archivo que no es PDF (tipo distinto de `application/pdf` o sin la firma `%PDF-` al inicio) | 400 | `El contrato debe ser un PDF` |
| Archivo de más de 10 MB | 413 | `El contrato no puede superar los 10 MB` |
| Vencimiento igual o anterior a `fechaEntrada` | 400 | `El vencimiento del contrato debe ser posterior a la fecha de registro` |
| `GET` o `DELETE` sin contrato cargado | 404 | `Todavía no hay contrato cargado` |
| Cuenta del inquilino borrada o inactiva | 401 | Igual que `me`. |

### Frontend

- `src/lib/inquilinos.js`: `uploadContrato(token, id, file)`, `fetchContratoAdmin(token, id)` (devuelve un `Blob`), `deleteContrato(token, id)` y `vencimientoLabel(fecha, hoy)`.
- `src/lib/inquilinoAuth.js`: `fetchMiContrato(token)` (devuelve un `Blob`).
- El PDF se pide con `fetch` y el token, como las fotos del panel (SPEC 08). Un link común no manda el header `Authorization`.
- «Ver contrato» abre la pestaña dentro del click y le asigna la URL del `Blob` cuando llega. «Descargar» usa un `<a download="contrato-<dniNormalizado>.pdf">` con la URL del `Blob`.
- `vencimientoLabel` devuelve `«Vencido»` si la fecha es anterior a hoy, `«Vence hoy»` si es hoy, `«Vence en 1 día»` o `«Vence en N días»` si faltan entre 1 y 30 días, y nada en otro caso. «Hoy» es la fecha local del navegador.
- El input de archivo del modal acepta `application/pdf` y avisa antes de enviar si el archivo pesa más de 10 MB.

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| Modal «Editar inquilino», campo nuevo | «Vencimiento del contrato» (opcional) |
| Columna de la tabla del admin | «Vencimiento del contrato» |
| Tabla del admin, sin vencimiento | «—» |
| Botón de la fila | «Contrato» |
| Título del modal | «Contrato de <nombre> <apellido>» |
| Modal sin contrato | «Todavía no cargaste el contrato.» y el botón «Subir PDF» |
| Modal con contrato | «Subido el dd/mm/aaaa · N,N MB» y los botones «Ver», «Descargar», «Reemplazar» y «Borrar» |
| Confirmación de borrado | «¿Borrar el contrato? El inquilino ya no lo va a poder ver.» |
| Archivo de más de 10 MB (frontend) | «El contrato no puede superar los 10 MB.» |
| «Mi perfil», fila nueva | «Vencimiento del contrato»: `dd/mm/aaaa` y la etiqueta, o «—» |
| «Mi perfil», título de la sección | «Contrato» |
| «Mi perfil», con contrato | Botones «Ver contrato» y «Descargar» |
| «Mi perfil», sin contrato | «El hostal todavía no cargó tu contrato.» |
| Error al abrir o descargar | «No se pudo abrir el contrato.» |
| Etiquetas | «Vencido», «Vence hoy», «Vence en 1 día», «Vence en N días» |

## Plan de implementación

### Backend (este repo, rama `spec-17-contrato-digital-del-inquilino` desde `master`)

1. Schema: `fechaVencimientoContrato` y `contrato` en `Inquilino`. Test: una estadía creada sin ellos los tiene en `null`.
2. Vencimiento en `PATCH /api/inquilinos/:id`: `UpdateInquilinoDto` acepta una fecha o `null`, y `actualizar` valida la regla contra `fechaEntrada`, también cuando cambia `fechaEntrada`. Tests: guardar, borrar con `null`, mismo día (400), anterior (400) y `fechaEntrada` movida después del vencimiento (400).
3. `listar` y `perfilPorDni` devuelven `fechaVencimientoContrato` y `contrato` sin `fileId`. Tests de las dos formas.
4. Servicio de GridFS para contratos (bucket `contratos`): guardar, leer y borrar por `fileId`. Tests con el patrón que ya usan los tests de vouchers.
5. `PUT /api/inquilinos/:id/contrato`: multer en memoria con límite de 10 MB, validación del tipo y de la firma `%PDF-`, y reemplazo en el orden del modelo de datos. Tests: primera carga, reemplazo (el archivo viejo deja de existir), sin archivo, no PDF, más de 10 MB, estadía pendiente y estadía cerrada (409, como el `PATCH`).
6. `GET` y `DELETE /api/inquilinos/:id/contrato`, con los headers y los errores del contrato. Tests: 200 con el PDF y sus headers, 404 sin contrato, `DELETE` que deja `contrato: null` y borra el archivo, 401 y 403.
7. `GET /api/auth/inquilinos/me/contrato`. Tests: 200 para la estadía vigente (pendiente y confirmada), 404 sin contrato, 404 sin estadía vigente o con la estadía liberada, 403 con token de admin y 401 con cuenta inactiva.
8. Liberar y borrar: liberar conserva `contrato` y su archivo; `borrar` elimina de GridFS los PDF de todas las estadías que va a borrar, antes de borrar los documentos. Tests de los dos casos, incluido un archivo que ya no existe en GridFS.
9. `README.md`: los endpoints nuevos, los campos nuevos de `GET /api/inquilinos` y de `me`, y el límite de 10 MB.

### Frontend (`../Hostal_Mayelewoo_Frontend`, rama `spec-17-contrato-digital-del-inquilino` desde `master`)

10. `vencimientoLabel` y las funciones de `src/lib/inquilinos.js` y `src/lib/inquilinoAuth.js`. Tests unitarios, incluidos los bordes de 0, 1, 30 y 31 días.
11. Modal «Editar inquilino»: el campo «Vencimiento del contrato», vacío envía `null`, y el error del backend debajo del campo. Tests de componente.
12. Tabla del admin: la columna «Vencimiento del contrato» con la fecha y la etiqueta. Tests de componente.
13. Modal «Contrato»: subir, reemplazar, ver, descargar y borrar con confirmación, y el aviso de más de 10 MB. Tests de componente.
14. «Mi perfil»: la fila del vencimiento, la sección «Contrato» con o sin PDF, y el error al abrir. Tests de componente.
15. e2e: el admin carga el vencimiento y un PDF, el inquilino lo ve en «Mi perfil» y lo descarga, el admin lo reemplaza y lo borra, y un archivo que no es PDF muestra el error.
16. `README.md`: el modal «Contrato», la columna del vencimiento y la sección del contrato en «Mi perfil».

## Criterios de aceptación

- [ ] El modal «Editar inquilino» guarda y borra «Vencimiento del contrato».
- [ ] Un vencimiento igual o anterior a la fecha de registro responde 400 con `El vencimiento del contrato debe ser posterior a la fecha de registro`.
- [ ] Mover la fecha de registro al mismo día o después del vencimiento responde 400 con el mismo mensaje.
- [ ] El admin sube un PDF desde el botón «Contrato» de un inquilino pendiente y de uno confirmado.
- [ ] Subir un segundo PDF reemplaza al primero, y el archivo del primero ya no está en el bucket `contratos`.
- [ ] Un archivo que no es PDF responde 400 con `El contrato debe ser un PDF`.
- [ ] Un PDF de más de 10 MB responde 413 con `El contrato no puede superar los 10 MB`.
- [ ] «Ver» y «Descargar» en el modal del admin abren y bajan el PDF cargado.
- [ ] «Borrar» deja la estadía con `contrato: null` y borra el archivo de GridFS.
- [ ] `GET /api/inquilinos` y `GET /api/auth/inquilinos/me` devuelven `fechaVencimientoContrato` y `contrato` y nunca `fileId`.
- [ ] La tabla del admin muestra la columna «Vencimiento del contrato» con «—» cuando no hay fecha.
- [ ] Con un vencimiento a 30 días o menos aparece «Vence en N días», «Vence en 1 día» o «Vence hoy»; con uno pasado, «Vencido»; con uno a 31 días o más, solo la fecha.
- [ ] «Mi perfil» muestra el vencimiento con su etiqueta, o «—».
- [ ] «Mi perfil» con contrato muestra «Ver contrato», que abre el PDF en una pestaña nueva, y «Descargar», que baja `contrato-<dniNormalizado>.pdf`.
- [ ] «Mi perfil» sin contrato muestra «El hostal todavía no cargó tu contrato.».
- [ ] `GET /api/auth/inquilinos/me/contrato` responde 403 con token de admin y 404 cuando la estadía fue liberada.
- [ ] Los `GET` y `PUT` del admin responden 403 con token de inquilino.
- [ ] Liberar al inquilino conserva su PDF en GridFS.
- [ ] Borrar al inquilino (SPEC 06) elimina los PDF de todas las estadías borradas.
- [ ] Los tests del backend, los del frontend y los e2e pasan.
- [ ] Los dos `README.md` documentan los endpoints, los campos y las pantallas nuevas.

## Decisiones

- **Sí:** GridFS, bucket `contratos`. Render tiene disco efímero: en `/uploads` los contratos se perderían en cada deploy. Las fotos de vouchers y mediciones ya usan GridFS.
- **No:** un servicio externo (S3, Cloudinary). Suma credenciales y otra dependencia sin necesidad.
- **Sí:** un contrato por estadía, y subir otro lo reemplaza. Una renovación es subir el nuevo PDF y cambiar el vencimiento.
- **No:** historial de contratos. Más modelo y más pantallas para un caso que hoy no se pidió.
- **Sí:** `fechaVencimientoContrato` como campo nuevo y opcional. Hay contratos sin vencimiento cargado y estadías que existían antes de esta spec.
- **No:** usar `fechaSalida` como vencimiento. `fechaSalida` significa que la estadía terminó, y cambia quién es el inquilino vigente.
- **No:** exigir el vencimiento para subir el PDF. Bloquearía la carga cuando el admin no tiene la fecha a mano.
- **Sí:** solo una etiqueta visual de vencimiento, con el umbral de 30 días. No requiere procesos programados.
- **No:** avisos por correo o notificaciones. Necesitan un proceso programado y las notificaciones en el servidor (SPEC 07).
- **Sí:** solo PDF, hasta 10 MB, validando tipo y firma `%PDF-`. Alcanza para un contrato escaneado, y la firma evita un archivo con la extensión cambiada.
- **Sí:** el vencimiento en «Editar inquilino» y el PDF en un modal «Contrato» aparte. La fecha es un dato más de la estadía, como la de registro; el PDF necesita un endpoint `multipart` propio.
- **No:** todo en el modal «Editar». Mezclaría JSON y `multipart` en un mismo guardado.
- **Sí:** mantener la etiqueta «Fecha de registro». Decisión del usuario.
- **Sí:** «Ver contrato» en una pestaña nueva y «Descargar» aparte. Funciona en el celular.
- **No:** visor embebido (`iframe`). En iOS y Android los visores embebidos suelen fallar.
- **Sí:** el admin carga contrato también a los pendientes. El contrato puede firmarse antes de asignar la unidad.
- **Sí:** liberar conserva el PDF y borrar lo elimina. La estadía cerrada queda como registro; borrar (SPEC 06) es eliminar a la persona por completo.
- **Sí:** reemplazar sube primero el nuevo y borra el viejo al final. Si la subida falla, el inquilino sigue teniendo su contrato.
- **Sí:** el nombre del archivo es `contrato-<dniNormalizado>.pdf`. No tiene tildes ni espacios y no se repite entre inquilinos.
- **Sí:** el PDF se pide con `fetch` y el token. Un link directo mostraría el contrato a quien tenga la URL.
- **Sí:** una rama nueva desde `master` en cada repo, en un worktree aparte. Hay otra sesión trabajando en los checkouts principales.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El navegador del celular bloquea la pestaña nueva si se abre después del `fetch`. | La pestaña se abre dentro del click y recibe la URL del `Blob` cuando llega. Si no se pudo abrir, se muestra «No se pudo abrir el contrato.» y queda «Descargar». |
| Un fallo entre subir el PDF nuevo y borrar el viejo deja un archivo huérfano en GridFS. | El orden protege el contrato vigente. Si falla guardar la estadía, se borra el archivo nuevo. Un huérfano que no se pudo borrar se registra en el log con su `fileId`. |
| Un fallo a mitad de `borrar` deja archivos sin estadía o estadías sin archivo. | Los archivos se borran antes que los documentos, y un archivo que ya no existe no falla. Repetir el borrado termina el trabajo, como en la SPEC 06. |
| Los PDF ocupan espacio en la base. | Límite de 10 MB y un solo contrato por estadía. |
| La otra sesión cambia los mismos archivos (`Inquilinos.jsx`, `inquilinos.service.ts`). | Ramas nuevas desde `master` en worktrees aparte. Antes de integrar se rebasa sobre `master`. |

## Qué **no** incluye esta spec

- Avisos por correo o notificaciones de vencimiento (SPEC 07 o una spec propia).
- Historial de contratos.
- Ver los contratos de estadías cerradas.
- Firma digital o aceptación del contrato.
- Visor de PDF embebido.
- Que el inquilino suba su contrato.
- Renombrar «Fecha de registro».

Cada una, si se hace, va en su propia spec.
