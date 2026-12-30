# Backend Mayelewoo (NestJS)

Guía rápida para levantar el backend en local y conectarlo con el frontend estático incluido en `../mayelewoo`.

## 1. Requisitos

- Node.js 18+ (recomendado 18 LTS)
- npm 9+
- Acceso a una base MongoDB (puede ser Atlas o local)

## 2. Clonar e instalar dependencias

```bash
npm install
```

## 3. Variables de entorno (`.env`)

Ejemplo mínimo para desarrollo local (crear/ajustar `.env` en la carpeta raíz del backend):

```env
NODE_ENV=development
PORT=3000
MONGO_URI=mongodb://localhost:27017/mayelewoo
JWT_SECRET=dev_secret_key_change_me
ADMIN_EMAIL=admin@mayelewoo.com
ADMIN_PASSWORD=admin123
FRONTEND_URL=http://localhost:5500
GMAIL_USER=hostal@gmail.com
GMAIL_APP_PASSWORD="abcd efgh ijkl mnop"
MAIL_FROM="Hostal Mayelewoo <hostal@gmail.com>"
SEDE_PRINCIPAL_DIRECCION="Calle Ejemplo 123, Ciudad"
GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
```

Notas:
- `ADMIN_EMAIL` y `ADMIN_PASSWORD` se usan una sola vez al iniciar para crear el usuario admin si no existe.
- Si usas MongoDB Atlas coloca allí la URL completa (con usuario y contraseña).
- `FRONTEND_URL` ayuda a CORS en producción; en desarrollo CORS está abierto (`origin: true`). En producción también se aceptan los deploy previews de Netlify del frontend (`https://<deploy-o-rama>--hostalmayelewoo.netlify.app`, ver `src/common/cors-origins.ts`).
- `GOOGLE_CLIENT_ID` es opcional. Habilita el login con Google de los inquilinos (ver «Login con Google» más abajo).
- `SEDE_PRINCIPAL_DIRECCION` es opcional. Al iniciar, si no existe la sede principal, se crea «Hostal Mayelewoo» con esa dirección (o `Dirección pendiente` si la variable no está). No se vuelve a crear aunque el admin la renombre.
- Al iniciar, las unidades guardadas con la sede como texto (creadas antes de la corrección del tipo) se convierten una sola vez a ObjectId. Si no hay ninguna, no se modifica nada.
- `JWT_SECRET` firma el token del login y lo valida `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`) en los endpoints protegidos.
- `GMAIL_USER` y `GMAIL_APP_PASSWORD` habilitan el envío de comprobantes por email desde una cuenta de Gmail (SMTP `smtp.gmail.com:587`, no hace falta dominio propio). La contraseña es una [contraseña de aplicación](https://myaccount.google.com/apppasswords), que requiere la verificación en 2 pasos activada; no es la contraseña normal de la cuenta. `MAIL_FROM` es opcional (por defecto `"Hostal Mayelewoo" <GMAIL_USER>`). `MAIL_REPLY_TO` es opcional (por defecto `GMAIL_USER`). Los primeros correos de una cuenta nueva suelen caer en Spam: marcalos como «No es spam» y agregá el remitente a contactos. Si falta `GMAIL_USER` o `GMAIL_APP_PASSWORD`, `POST /api/comprobantes/enviar` responde 503 (`Envío de correo no configurado`) y el resto de la API sigue funcionando. Gmail limita a unos 500 envíos por día.

## 4. Ejecutar en desarrollo

```bash
npm run start:dev
```

La API quedará en: `http://localhost:3000/api`

Rutas útiles:
- Salud: `GET http://localhost:3000/health`
- Login: `POST http://localhost:3000/api/auth/login`
- Vouchers: `POST http://localhost:3000/api/vouchers` (FormData, token de inquilino o de admin) / `GET /api/vouchers` (token de admin). Ver SPEC 08 más abajo.
- Contadores (módulo viejo, sin página en el front): `POST /api/contadores` (FormData) / `GET /api/contadores`. Todas sus rutas exigen token de admin: sin token `401`, con token de inquilino `403`.
- Archivos viejos en disco: `GET http://localhost:3000/uploads/vouchers/:archivo` y `/uploads/contadores/:archivo`. Solo con token de admin (sin token `401`, inquilino `403`); cualquier otra carpeta, un nombre con `/`, `..` o que empiece con punto, o un archivo que no existe responden `404`.
- Enviar comprobante por email: `POST http://localhost:3000/api/comprobantes/enviar` (requiere `Authorization: Bearer <access_token>` del login)
  - `multipart/form-data` con `file` (PDF, máximo 5 MB), `tipo` (`pago` o `servicios`), `destinatarios` (1 o 2 emails; repetir el campo para el segundo), `cliente`, `periodo` e `inquilinoId` (opcional, SPEC 19).
  - Respuestas: `201` enviado (`data.id` es el `messageId` del correo y `data.guardado` dice si quedó en la app del inquilino), `400` validación, `401` sin token o token inválido, `502` Gmail rechazó el envío o falló la conexión (`No se pudo enviar el correo`), `503` email no configurado.
  - SPEC 19: si `inquilinoId` es una estadía vigente y el correo salió, el PDF se guarda en GridFS (bucket `comprobantes`, colección `comprobantes_enviados`) y el inquilino lo ve en `/app`. Sin `inquilinoId`, con un id inválido o con una estadía terminada, el correo sale igual y responde `guardado: false` (nunca `400`). Si Gmail falla (`502`/`503`) no se guarda nada. Un fallo al guardar no cambia el `201`: responde `guardado: false` y queda en el log. La respuesta espera el guardado como máximo 5 segundos (SPEC 20): si tarda más, responde `guardado: false` y el guardado sigue en curso: si termina bien, el recibo queda igual en la app, y el log registra cómo terminó. Cada envío es un registro: reenviar el mismo período deja dos.
- Sedes y unidades (todas requieren `Authorization: Bearer <access_token>`, body JSON):
  - `GET /api/sedes`: todas las sedes, activas e inactivas, cada una con sus `unidades`. La principal va primero.
  - `POST /api/sedes` con `{ nombre, direccion }` → `201`.
  - `PATCH /api/sedes/:id` con `{ nombre?, direccion?, activa? }` → `200`. `activa: false` desactiva la sede sin borrarla.
  - `POST /api/sedes/:id/unidades` con `{ tipo, identificador }` (`tipo`: `habitacion` o `apartamento`; `identificador`: «3», «2A»…) → `201`.
  - `PATCH /api/unidades/:id` con `{ tipo?, identificador?, activa? }` → `200`.
  - Errores: `400` validación o id inválido, `401` sin token, `404` (`Sede no encontrada` / `Unidad no encontrada`), `409` (`Ya existe una sede con ese nombre`, `Ya existe Apartamento 2A en esta sede`, `La sede está inactiva`). Los nombres de sede y los identificadores no distinguen mayúsculas.
  - Cada unidad de `GET /api/sedes` trae `inquilino`: el inquilino vigente (`_id`, `nombre`, `apellido`, `dni`, `email`, `email2` o `null`, `fechaEntrada`) o `null`.
  - Desactivar una unidad ocupada responde `409` (`La unidad tiene un inquilino; liberala antes de desactivarla`), y una sede con unidades ocupadas también (`La sede tiene unidades ocupadas; liberalas antes de desactivarla`).
- Inquilinos (requieren `Authorization: Bearer <access_token>`, body JSON). Hay un registro por estadía; el inquilino vigente es el que no tiene `fechaSalida`.
  - `POST /api/unidades/:id/inquilino` con `{ nombre, apellido, dni, email, email2?, fechaEntrada? }` → `201`. `fechaEntrada` es `YYYY-MM-DD` y, si falta, es hoy.
  - `PATCH /api/inquilinos/:id` con `{ nombre?, apellido?, dni?, email?, email2?, fechaEntrada? }` → `200`. `email2: ''` quita el segundo correo.
  - `POST /api/inquilinos/:id/liberar` con `{ fechaSalida? }` (por defecto, hoy) → `200`. Cierra la estadía y la unidad queda disponible.
  - Una unidad tiene a lo sumo un inquilino vigente, y el DNI no se repite entre inquilinos vigentes. El DNI se compara sin puntos, espacios ni guiones.
  - Errores: `400` (validación, `null`, id inválido, `El segundo correo debe ser distinto del primero`, `La fecha de salida no puede ser anterior a la de entrada`), `401` sin token, `404` (`Unidad no encontrada` / `Inquilino no encontrado`), `409` (`La unidad ya tiene un inquilino`, `Ya hay un inquilino vigente con ese DNI`, `La unidad está inactiva`, `La sede está inactiva`, `La estadía ya terminó`).

- Mediciones y vouchers (SPEC 08):
  - `POST /api/calculos-medidor` y `POST /api/vouchers` (multipart) exigen un token de inquilino o de admin. Sin token responden `401`.
  - Con un token de inquilino, la carga es para su estadía vigente, que se busca por el DNI **y** el correo de la cuenta, como el perfil. Con un token de admin, el body tiene que traer `inquilinoId`, el id de una estadía vigente.
  - El nombre, el apellido, el DNI, el correo y la habitación (`hab` / `habitacion`) se toman de la estadía. La habitación es el identificador de su unidad, por ejemplo `4`. Lo que llegue en el body con esos nombres se ignora. Cada carga nueva guarda además `inquilino` (la estadía) y `unidad`. Los registros anteriores tienen `null` en esos dos campos.
  - Errores: `409` `Necesitás una unidad asignada para cargar` (inquilino pendiente o sin estadía), `400` `Elegí el inquilino` / `Id inválido`, `404` `Inquilino no encontrado`, `409` `La estadía ya terminó`.
  - Lectura solo para el admin: `GET /api/vouchers`, `/api/vouchers/dni/:dni`, `/api/vouchers/habitacion/:hab`, `/api/vouchers/:id/image/:filename`, `/api/calculos-medidor/:id/foto-anterior` y `/api/calculos-medidor/:id/foto-actual`. Sin token responden `401` y con un token de inquilino `403`. Las fotos se sirven con `Cache-Control: private, no-store`, así ningún caché las guarda después de cerrar sesión.
- Medición anterior encadenada (SPEC 17):
  - La cadena es por estadía. La primera medición es la **inicial**: exige `medicionAnterior` (la lectura inicial), `medicionActual`, `fotoAnterior` y `fotoActual`.
  - En las siguientes, la anterior es la `medicionActual` de la última medición de la estadía (por `fechaRegistro` y luego `_id`). Solo se exigen `medicionActual` y `fotoActual`; la `medicionAnterior` y la `fotoAnterior` del body se ignoran. Una estadía nueva (vuelve o se muda) empieza otra cadena. Las mediciones viejas sin `inquilino` no cuentan.
  - El backend calcula el consumo (`actual − anterior`), redondeado a 2 decimales, y la fecha. No calcula ni guarda un monto: el precio del kWh cambia cada mes y el monto se le manda al inquilino por privado (SPEC 22). `consumoCalculado`, `fechaRegistro` y `timestamp` del body se aceptan y se ignoran, igual que `montoTotal` y `precioKWH` si los manda un cliente viejo. Las mediciones guardadas antes de SPEC 22 conservan esos dos campos en la base, pero la API ya no los declara.
  - Una medición por estadía y mes calendario de Argentina (`America/Argentina/Cordoba`), también para el admin. Las mediciones de la SPEC 08 (sin `mes`) cuentan por su `fechaRegistro` dentro de ese mes. Cada medición guarda `mes` (`AAAA-MM`), `origenAnterior` (`inicial` / `previa` / `correccion`) y `medicionPrevia`. Un índice único parcial `{ inquilino, mes }` frena dos cargas simultáneas; los registros viejos tienen `mes: null` y quedan fuera.
  - Errores nuevos: las lecturas son dígitos con un decimal opcional (`2.45` o `2,45`); `400` `Ingresá la medición inicial`, `Subí la foto de la medición inicial`, `Subí la foto de la medición actual`, `La medición actual no puede ser menor que la anterior (2.45)` (una igual se guarda con consumo 0), y `409` `Ya cargaste la medición de este mes`.
  - `GET /api/calculos-medidor/anterior` (token de inquilino, o de admin con `?inquilinoId=`) → `data: { inicial, medicionAnterior, origen, fecha, yaCargoEsteMes }`, con los mismos errores de estadía que el `POST`.
  - `PATCH /api/inquilinos/:id/lectura-anterior` (admin), body `{ valor, motivo }`: fija la anterior de la **próxima** medición, que la usa una sola vez. La carga toma la corrección antes de guardar y la devuelve si el guardado falla. Las mediciones guardadas no cambian. Errores: `400` `Ingresá una lectura válida` (número ≥ 0) / `Escribí el motivo de la corrección` (3 a 200 caracteres), `404`, `409` para un pendiente o una estadía cerrada.
  - `GET /api/calculos-medidor/:id/foto-anterior`: si una medición encadenada no tiene foto anterior propia, sirve la foto actual de su `medicionPrevia`.
  - `DELETE /api/calculos-medidor/:id` (SPEC 18, admin) → `200` `{ success: true, message: 'Medición borrada' }`. Errores: `400` `Id inválido`, `404` `Medición no encontrada`. El borrado es definitivo: se borran el registro y sus fotos de GridFS (bucket `calculosMedidor`).
    - Si la medición siguiente la usa como `medicionPrevia`, recibe su foto actual como foto anterior propia (`fotoAnteriorFileId` / `fotoAnteriorData`, y `medicionPrevia: null`), y ese archivo no se borra.
    - Un archivo que otra medición todavía usa nunca se borra. Se comprueba contra los datos guardados, así un reintento después de un fallo parcial o dos borrados simultáneos no lo eliminan.
    - Las mediciones siguientes conservan su anterior, su consumo y su monto. La próxima carga usa como anterior la última que quede (o vuelve a ser la inicial), y borrar la medición del mes permite cargarlo de nuevo.
    - Un archivo que ya no está en GridFS cuenta como borrado. Si borrar un archivo falla, el `fileId` queda en el log y la respuesta sigue siendo `200`.
- Permisos por rol (SPEC 05): todos los endpoints con token de arriba (sedes, unidades, inquilinos, comprobantes y los privados de `calculos-medidor`) exigen un token de admin. Un token de inquilino responde `403` (`No tenés permiso para esta acción`). `POST /api/auth/login` es solo para el admin: una cuenta de inquilino responde `401` (`Credenciales incorrectas`).
- Inquilinos desde el panel del admin (SPEC 05, token de admin):
  - `GET /api/inquilinos?estado=pendiente|confirmado`: estadías vigentes con `sede` (`{ _id, nombre }` o `null`), `unidad` (`{ _id, tipo, identificador }` o `null`), `estado` y `tieneCuenta`. Sin `estado`, todas. Un **pendiente** no tiene unidad; un **confirmado** sí.
  - `POST /api/inquilinos` con `{ nombre, apellido, dni, email, email2?, sedeId, unidadId?, fechaEntrada? }` → `201`. Sin `unidadId` queda pendiente.
  - `PATCH /api/inquilinos/:id` acepta además `{ sedeId?, unidadId? }`. Asignar la unidad confirma a un pendiente. En un confirmado mueve la estadía a otra unidad libre, de su sede o de otra (SPEC 25): siempre queda con unidad, cambiar solo la sede responde `400` `La unidad no pertenece a la sede`, y mandar la sede y la unidad actuales no valida nada. Una cuenta está vinculada a una estadía solo si coinciden el DNI **y** el correo. Si el admin cambia el DNI o el correo, la cuenta vinculada se actualiza igual, y su correo de login pasa a ser el nuevo (`409` si otra cuenta ya lo tiene).
  - `POST /api/inquilinos/:id/liberar` también descarta a un pendiente. En ese caso desactiva su cuenta y le quita el DNI: si alguien se registró con un DNI ajeno, pierde el acceso, y el dueño del DNI puede registrarse.
  - `POST /api/inquilinos/:id/reset-password` → `200` con `{ passwordTemporal }` (10 caracteres). Se muestra una sola vez.
  - `DELETE /api/inquilinos/:id` (SPEC 06) → `200` con `message: 'Inquilino borrado'` y `data: { estadiasBorradas, cuentaBorrada }`. Recibe el id de una estadía vigente, pendiente o confirmada. Borra **definitivamente** la cuenta de inquilino con ese DNI y todas las estadías con ese DNI, vigentes o cerradas, sin importar el correo. La unidad queda disponible, y el DNI y el correo quedan libres. No se puede deshacer. La estadía vigente se borra al final: si algo falla a mitad, repetir el mismo `DELETE` termina el borrado. Responde `404` `Inquilino no encontrado` y `409` `La estadía ya terminó`.
  - Contrato del inquilino (SPEC 17):
    - `PATCH /api/inquilinos/:id` acepta además `fechaVencimientoContrato`: `YYYY-MM-DD` o `null` (lo borra). Tiene que ser posterior a `fechaEntrada`, sin contar el mismo día. Si no lo es, o si un cambio de `fechaEntrada` lo deja igual o después, responde `400` `El vencimiento del contrato debe ser posterior a la fecha de registro`.
    - `GET /api/inquilinos` agrega a cada fila `fechaVencimientoContrato` (`YYYY-MM-DD` o `null`) y `contrato` (`{ tamano, subidoEn }` o `null`).
    - `PUT /api/inquilinos/:id/contrato` (`multipart/form-data`, campo `contrato`) → `200` con `data: { contrato: { tamano, subidoEn } }`. Guarda el PDF en GridFS (bucket `contratos`) para una estadía vigente, pendiente o confirmada. Si ya había uno, lo reemplaza: primero sube el nuevo y después borra el viejo. Solo PDF (`application/pdf` y la firma `%PDF-`) de hasta 10 MB. Errores: `400` `Falta el archivo del contrato`, `400` `El contrato debe ser un PDF` y `413` `El contrato no puede superar los 10 MB`.
    - `GET /api/inquilinos/:id/contrato` → `200` con el PDF (`Content-Type: application/pdf`, `Content-Disposition: inline; filename="contrato-<dniNormalizado>.pdf"`, `Cache-Control: no-store`).
    - `DELETE /api/inquilinos/:id/contrato` → `200` con `{ success: true }`. Borra el archivo y deja `contrato: null`; el vencimiento no cambia.
    - Sin contrato, el `GET` y el `DELETE` responden `404` `Todavía no hay contrato cargado`. Como en el `PATCH`, una estadía inexistente responde `404` y una cerrada `409`.
    - Liberar la estadía conserva el PDF. `DELETE /api/inquilinos/:id` borra también los PDF de todas las estadías que elimina.
    - Lo mismo con los recibos enviados (SPEC 19): liberar los conserva, y `DELETE /api/inquilinos/:id` borra los registros y sus PDF de todas las estadías que elimina.
    - Ninguna respuesta incluye el `fileId` de GridFS.
  - Errores nuevos: `400` `La unidad no pertenece a la sede`, `404` (`Sede no encontrada` / `El inquilino no tiene cuenta`), `409` (`Ya hay una cuenta con ese DNI` / `Ya hay una cuenta con ese correo`).
- Cuentas de inquilinos (SPEC 05, públicas salvo `me`, `me/cargas`, `me/contrato` y `me/recibos/:id/archivo`). Responden `{ success, message, data }`, y `data` trae `{ access_token, perfil }`. El token del inquilino dura 7 días desde el login, con contraseña o con Google (SPEC 16). El del admin dura 24 h.
  - `GET /api/auth/inquilinos/me/cargas` (SPEC 16, token de inquilino) → `200` con `data: { mediciones, vouchers, recibosAlquiler, recibosServicios }`: los 10 registros más recientes de cada tipo enlazados a la estadía vigente de la cuenta, del más nuevo al más viejo. Cada recibo (SPEC 19) trae solo `_id`, `periodo` y `enviadoEn`; `recibosAlquiler` son los de tipo `pago` y `recibosServicios` los de tipo `servicios`. Si falla la lectura de recibos de un tipo, esa lista vuelve vacía y el resto de la respuesta no cambia (SPEC 20).
  - `GET /api/auth/inquilinos/me/recibos/:id/archivo` (SPEC 19, token de inquilino) → `200` con el PDF de un recibo enviado a la estadía vigente y confirmada de la cuenta, con `Content-Disposition: inline` y `Cache-Control: no-store`. Responde `404` `Recibo no encontrado` con un id inválido o inexistente, un recibo de otra estadía o una estadía pendiente, y `403` con token de admin.
  - `GET /api/auth/inquilinos/me/contrato` (SPEC 17, token de inquilino) → `200` con el PDF de la estadía vigente de la cuenta, pendiente o confirmada, con los mismos headers que el del admin. Responde `404` `Todavía no hay contrato cargado` sin contrato o sin estadía vigente (también después de liberar una estadía confirmada), y `403` con token de admin. Liberar a un pendiente desactiva su cuenta (SPEC 05), así que su token responde `401`.
    - Mediciones: `{ _id, fechaRegistro }` (SPEC 18: sin lecturas, consumo ni monto). Vouchers: `{ _id, timestamp, monto, ref4, estado }` (SPEC 26: `ref4` es opcional; los vouchers nuevos no lo traen). Sin fotos ni datos de identidad.
    - Solo entran los registros con la referencia `inquilino` de la SPEC 08. Sin estadía vigente, o con una pendiente, las dos listas vienen vacías.
    - Sin token, o con un token vencido, responde `401`. Con token de admin responde `403`, y con una cuenta borrada o inactiva `401`, como `me`.
  - `GET /api/sedes/opciones` → `200` con `[{ _id, nombre }]` de las sedes activas, la principal primero (para el select del registro).
  - `POST /api/auth/inquilinos/registro` con `{ nombre, apellido, dni, email, password, sedeId }` → `201`. La contraseña tiene entre 8 y 72 caracteres. Reglas, en orden:
    1. Si ya hay una cuenta con ese correo: `409` `Ya hay una cuenta con ese correo`.
    2. Si ya hay una cuenta con ese DNI: `409` `Ya hay una cuenta con ese DNI`.
    3. Si hay un inquilino vigente con ese DNI y el mismo correo, solo se crea la cuenta, vinculada a esa estadía.
    4. Si hay un inquilino vigente con ese DNI y otro correo: `409` `Ya hay un inquilino con ese DNI. Contactá al hostal.`.
    5. Si no hay ninguno, se crea la cuenta y una estadía pendiente en la sede elegida, con la fecha de hoy.
  - `POST /api/auth/inquilinos/login` con `{ email, password }` → `200`, o `401` `Credenciales incorrectas`.
  - `POST /api/auth/google` con `{ credential }` (el ID token de Google Identity Services) → `200`. Si ya hay cuenta, trae la sesión. Si es la primera vez, trae `{ registroToken, nombre, apellido, email }`. El `registroToken` vence a los 15 minutos. Responde `401` `No se pudo iniciar sesión con Google` si el token es inválido, si el correo no está verificado o si es el correo del admin, y `503` si falta `GOOGLE_CLIENT_ID`.
  - `POST /api/auth/inquilinos/registro/google` con `{ registroToken, nombre, apellido, dni, sedeId }` → `201`, con las mismas reglas del registro. Con un `registroToken` vencido responde `401` `El registro con Google venció; volvé a intentarlo`.
  - `GET /api/auth/inquilinos/me` (token de inquilino) → `200` con el `perfil`: `{ nombre, apellido, dni, email, estado, sede, unidad, fechaEntrada, fechaVencimientoContrato, contrato }`. `estado` puede ser `pendiente`, `confirmado` o `sin_estadia`, `fechaEntrada` y `fechaVencimientoContrato` (SPEC 17) son `YYYY-MM-DD` o `null`, y `contrato` es `{ tamano, subidoEn }` o `null`.
- Al iniciar, las estadías creadas antes de la SPEC 05 copian la `sede` de su unidad, y el índice único `unidad_1` se reemplaza por `unidad_vigente_1`, que ignora a los pendientes. Las dos cosas pasan una sola vez: en los arranques siguientes no se modifica nada.

### Login con Google (opcional)

Sin `GOOGLE_CLIENT_ID`, el registro con contraseña funciona igual, y `/api/auth/google` responde `503`.

1. En [Google Cloud Console](https://console.cloud.google.com/), creá (o elegí) un proyecto.
2. En **APIs y servicios → Pantalla de consentimiento de OAuth**, configurá la app como **Externa**, con el nombre «Hostal Mayelewoo» y el correo de soporte.
3. En **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**, elegí **Aplicación web**.
4. En **Orígenes de JavaScript autorizados**, agregá el origen del frontend en local (por ejemplo, `http://localhost:5173`) y el de producción (la URL de Netlify o Vercel, sin barra final). No hacen falta URIs de redirección: el login usa el ID token.
5. Copiá el ID de cliente (`xxxx.apps.googleusercontent.com`). Va en `GOOGLE_CLIENT_ID` en el backend y en `VITE_GOOGLE_CLIENT_ID` en el frontend: tiene que ser el mismo valor en los dos.

## 5. Conectar con el frontend

El frontend (carpeta `../mayelewoo`) es HTML/JS estático que detecta si está en `localhost` y usa automáticamente `http://localhost:3000`.

Opciones para servir el frontend:
1. Abrir directamente los HTML (login, vouchers, etc.) en el navegador (funciona, pero algunas APIs pueden bloquear ciertas features si se abre con `file://`).
2. Servir con un server estático simple (recomendado):
	 ```bash
	 # Dentro de la carpeta frontend
	 npx serve . --listen 5500
	 # o
	 python3 -m http.server 5500
	 ```
	 Luego navegar a: `http://localhost:5500/login.html`

Los scripts del frontend ya construyen la URL base según hostname:
- `login.js` -> `${origin}:3000/api`
- `vouchers.js` -> `${origin}:3000/api/vouchers` (añade `/api` internamente)
- `contadores-luz.js` -> `${origin}:3000/api`

## 6. Credenciales iniciales

Al primer arranque se crea el usuario admin definido en `.env` si no existe.

```json
{
	"email": "admin@mayelewoo.com",
	"password": "admin123"
}
```

## 7. Subida de imágenes

- Vouchers: campo `files` (múltiples) → carpeta `uploads/vouchers`
- Contadores: campo `fotoMedidor` (uno) → carpeta `uploads/contadores`
- Acceso solo para el admin vía `http://localhost:3000/uploads/vouchers/...` y `/uploads/contadores/...` (ya no es una carpeta pública).

## 8. Producción (Render / Docker)

Build:
```bash
npm run build
NODE_ENV=production node dist/main.js
```

En Docker (ejemplo simplificado):
```bash
docker build -t mayelewoo-back .
docker run -p 3000:3000 --env-file .env mayelewoo-back
```

## 9. Problemas comunes

| Problema | Causa | Solución |
|----------|-------|----------|
| 401 al loguear | Admin no creado | Revisar `.env` y reiniciar servidor |
| CORS bloquea peticiones | Front no en whitelist en producción | Añadir URL a `allowedOrigins` en `main.ts` o setear `FRONTEND_URL` |
| 413 Payload Too Large | Imagen excede límites | Ver límites en `main.ts` y multer en controladores |
| Cannot connect Mongo | URI incorrecta/firewall | Probar conexión con `mongosh` |

## 10. Tests

```bash
npm test
```

## 11. Estructura rápida

```
src/
	auth/ (login JWT y creación admin inicial)
	contadores/ (mediciones de luz)
	vouchers/ (registro de vouchers)
	uploads/ (archivos viejos, solo para el admin)
```

## 12. Próximos pasos sugeridos

- Añadir protección JWT a rutas administrativas
- Paginación y filtros en listados grandes
- Endpoint para reintento de subida offline
- Logs estructurados (pino)

---
Documentación generada para apoyo de desarrollo local.

