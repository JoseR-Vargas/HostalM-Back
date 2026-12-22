# SPEC 05 — Registro e inicio de sesión de inquilinos

> **Estado:** Aprobado
> **Depende de:** SPEC 02, SPEC 03, SPEC 04
> **Fecha:** 2026-12-22
> **Objetivo:** El inquilino se registra en la app «Hostal Mayelewoo» con correo y contraseña o con Google, eligiendo su sede, y el admin lo confirma, lo carga o lo edita desde una página nueva `/admin/inquilinos`.

## Por qué existe esta spec

Hoy solo el admin carga inquilinos, unidad por unidad, desde `/admin/sedes` (SPEC 03). Los inquilinos no tienen cuenta. Con el registro desde la app instalada (SPEC 04), cada inquilino carga sus propios datos y el admin solo confirma y asigna la unidad.

El pedido original incluía también un bug de notificaciones: en otros dispositivos y en local no se ven. La causa es que la campana arma las notificaciones en el navegador y guarda lo ya visto en el `localStorage` de cada dispositivo (`src/lib/notifications.js` del frontend). Eso se resuelve en la SPEC 06, con notificaciones guardadas en el servidor, y no forma parte de esta spec.

Esta spec cubre los dos repositorios:

- **Backend** (este repo): cuentas de inquilino en `users`, login con contraseña y con Google, permisos por rol, sede en cada inquilino, inquilinos pendientes y los endpoints del admin.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): registro, login, «completar perfil» y perfil en `/app`, y la página `/admin/inquilinos`.

## Alcance

**Incluye:**

- Registro del inquilino en `/app/registro` con «Nombre», «Apellido», «DNI», «Correo electrónico», «Contraseña» y «Sede». La sede se elige en un select con las sedes activas del sistema (hoy solo «Hostal Mayelewoo»).
- Login del inquilino en `/app/login` con correo y contraseña.
- Login con Google en `/app/login` y en `/app/registro`. La primera vez lleva a `/app/registro/google` («completar perfil»), que pide el DNI y la sede y trae precargados el nombre y el apellido de Google.
- `/app` muestra «Registrarme como inquilino» e «Iniciar sesión» sin sesión, y «Mi perfil» con sesión. Los botones «Medidores» y «Vouchers» de la SPEC 04 no cambian.
- `/app/perfil` muestra, sin editar: nombre, apellido, DNI, correo, sede, unidad, fecha de registro y estado. Tiene «Cerrar sesión».
- Estados del inquilino:
  - **Pendiente:** se registró solo y todavía no tiene unidad. En el perfil ve «Tu registro está pendiente de confirmación por el hostal.».
  - **Confirmado:** el admin le asignó una unidad.
  - **Sin estadía:** su última estadía terminó (liberada o descartada). En el perfil ve «No tenés una estadía vigente.».
- La fecha de registro es la `fechaEntrada` de la SPEC 03. Por defecto es el día del registro. El inquilino la ve, y solo el admin la cambia.
- Página nueva `/admin/inquilinos`, con link en la navegación del admin:
  - Lista de inquilinos vigentes con filtro «Todos», «Pendientes» y «Confirmados». Cada fila muestra nombre, DNI, correo, sede, unidad o «Sin unidad», fecha de registro, estado y si tiene cuenta.
  - «Agregar inquilino»: modal con nombre, apellido, DNI, correo, segundo correo opcional, sede, unidad opcional y fecha de registro (hoy por defecto).
  - «Editar»: el mismo modal con los datos cargados. La fecha de registro se puede cambiar.
  - «Asignar unidad» en los pendientes: select con las unidades libres y activas de su sede. Al asignarla, el inquilino pasa a confirmado.
  - «Descartar» en los pendientes: cierra la estadía con la fecha de hoy, igual que «Liberar» de la SPEC 03.
  - «Resetear contraseña» en los que tienen cuenta: genera una contraseña temporal y la muestra una sola vez en un modal.
- Vinculación por DNI y correo: un inquilino que cargó el admin y después se registra con el mismo DNI y el mismo correo queda unido a su registro, sin duplicarse. Una cuenta solo ve las estadías con su DNI **y** su correo.
- «Descartar» un pendiente que tiene cuenta desactiva esa cuenta y le quita el DNI. Así alguien que se registró con un DNI ajeno pierde el acceso, y el dueño del DNI puede registrarse.
- Permisos por rol: todos los endpoints del admin exigen `role: 'admin'`. Un token de inquilino responde 403.
- Tests del backend y del frontend, e2e de los flujos, y documentación en los dos `README.md`, incluidos los pasos para crear el OAuth Client ID de Google.

**Fuera de alcance (para specs futuras):**

- Notificaciones guardadas en el servidor y visibles en todos los dispositivos (SPEC 06).
- Que Medidores y Vouchers usen la sesión del inquilino o se completen solos.
- Que el inquilino edite sus datos o cambie su contraseña desde la app.
- Recuperar la contraseña por email.
- Verificar el correo del registro con contraseña.
- Borrar inquilinos o cuentas.
- Mudar a un inquilino confirmado a otra unidad o a otra sede en un solo paso.
- Login con Google para el admin.
- Límite de intentos (rate limiting) en login y registro.

## Modelo de datos

### `users` (cambia)

```ts
// src/auth/schemas/user.schema.ts (shape)
@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ required: true, unique: true, trim: true, lowercase: true })
  email: string;

  @Prop()
  password?: string; // bcrypt hash; absent for Google-only accounts. Was required.

  @Prop({ default: 'admin' })
  role: 'admin' | 'inquilino';

  @Prop({ default: true })
  isActive: boolean;

  @Prop()
  lastLogin?: Date;

  @Prop()
  googleId?: string; // Google `sub`

  @Prop()
  dniNormalizado?: string; // only for role 'inquilino'; links the account to its stays
}

UserSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });
UserSchema.index({ dniNormalizado: 1 }, { unique: true, partialFilterExpression: { dniNormalizado: { $type: 'string' } } });
```

Reglas:

- La cuenta es la persona. Sus estadías se encuentran por `dniNormalizado` **y** `email`: la vigente es la de `inquilinos` con ese DNI, ese correo y `fechaSalida: null`. Conocer solo el DNI no da acceso a la estadía de otra persona.
- La contraseña tiene entre 8 y 72 caracteres.
- Si el admin cambia el DNI o el correo de una estadía vigente, la cuenta vinculada (mismo DNI y correo) se actualiza igual, y su correo de login pasa a ser el nuevo. Si otra cuenta ya tiene ese DNI o ese correo, responde 409 `Ya hay una cuenta con ese DNI` / `Ya hay una cuenta con ese correo`.
- «Descartar» (liberar) un pendiente desactiva su cuenta vinculada (`isActive: false`) y le quita el `dniNormalizado`. Liberar a un confirmado no cambia su cuenta: queda «Sin estadía».
- Un login con Google cuyo correo ya tiene una cuenta de inquilino con contraseña agrega el `googleId` a esa cuenta. Google tiene que informar `email_verified: true`.

### `inquilinos` (cambia)

```ts
// src/inquilinos/schemas/inquilino.schema.ts (changes only)
@Prop({ type: Types.ObjectId, ref: 'Sede', required: true, index: true })
sede: Types.ObjectId; // new

@Prop({ type: Types.ObjectId, ref: 'Unidad', default: null })
unidad: Types.ObjectId | null; // was required; null = pending

// The unit index now ignores pending stays (unidad null):
InquilinoSchema.index(
  { unidad: 1 },
  { unique: true, partialFilterExpression: { fechaSalida: null, unidad: { $type: 'objectId' } } },
);
// The DNI index does not change: a pending tenant also blocks its DNI.
```

Reglas:

- Si la estadía tiene unidad, la unidad tiene que pertenecer a `sede`.
- La sede y la unidad solo se cambian mientras el inquilino está pendiente. Un inquilino confirmado no cambia de unidad (fuera de alcance).
- `POST /api/unidades/:id/inquilino` (SPEC 03) sigue funcionando y completa `sede` con la sede de la unidad.
- Migración al iniciar, una sola vez y sin cambios si no hace falta: completa `sede` en las estadías existentes a partir de su unidad, y reemplaza el índice `unidad_1` por el nuevo índice parcial.

### Token del inquilino

```js
// JWT payload, same JWT_SECRET and 24h expiry as the admin
{ sub: userId, email, role: 'inquilino' }

// Google first login, short-lived (15 min), only accepted by /auth/inquilinos/registro/google
{ email, nombre, apellido, googleId, purpose: 'registro-google' }
```

Frontend: el token del inquilino se guarda en `localStorage` bajo `mayelewoo_inquilino_token`, separado del token del admin (`mayelewoo_admin_token`).

### Contrato de los endpoints

Todos responden con `{ success, message, data }`.

**Públicos:**

| Método y ruta | Body | Éxito |
| --- | --- | --- |
| `GET /api/sedes/opciones` | — | 200. `[{ _id, nombre }]` de las sedes activas, la principal primero. |
| `POST /api/auth/inquilinos/registro` | `{ nombre, apellido, dni, email, password, sedeId }` | 201. `{ access_token, perfil }` |
| `POST /api/auth/inquilinos/login` | `{ email, password }` | 200. `{ access_token, perfil }` |
| `POST /api/auth/google` | `{ credential }` (ID token de Google) | 200. `{ access_token, perfil }` si ya tiene cuenta, o `{ registroToken, nombre, apellido, email }` si es la primera vez. |
| `POST /api/auth/inquilinos/registro/google` | `{ registroToken, nombre, apellido, dni, sedeId }` | 201. `{ access_token, perfil }` |

**Inquilino (`role: 'inquilino'`):**

| Método y ruta | Éxito |
| --- | --- |
| `GET /api/auth/inquilinos/me` | 200. El `perfil`. |

```js
// perfil
{
  nombre, apellido, dni, email,
  estado: 'pendiente' | 'confirmado' | 'sin_estadia',
  sede: { _id, nombre } | null,      // null when sin_estadia
  unidad: { _id, tipo, identificador } | null,
  fechaEntrada: 'YYYY-MM-DD' | null,
}
```

**Admin (`role: 'admin'`):**

| Método y ruta | Body | Éxito |
| --- | --- | --- |
| `GET /api/inquilinos?estado=pendiente\|confirmado` | — | 200. Las estadías vigentes con `sede`, `unidad`, `estado` y `tieneCuenta`. Sin `estado`, todas. |
| `POST /api/inquilinos` | `{ nombre, apellido, dni, email, email2?, sedeId, unidadId?, fechaEntrada? }` | 201. El inquilino creado. |
| `PATCH /api/inquilinos/:id` | Lo de la SPEC 03 más `{ sedeId?, unidadId? }` | 200. El inquilino actualizado. |
| `POST /api/inquilinos/:id/liberar` | `{ fechaSalida? }` | 200. También sirve para descartar a un pendiente, y en ese caso desactiva su cuenta. |
| `POST /api/inquilinos/:id/reset-password` | — | 200. `{ passwordTemporal }` (10 caracteres). |

El resto de los endpoints protegidos de hoy (sedes, unidades, inquilinos, comprobantes y los privados de calculos-medidor) pasan a exigir `role: 'admin'`.

Reglas del registro:

1. Si ya hay una cuenta con ese correo: 409 `Ya hay una cuenta con ese correo`.
2. Si ya hay una cuenta con ese DNI: 409 `Ya hay una cuenta con ese DNI`.
3. Si hay un inquilino vigente con ese DNI y el mismo correo (sin distinguir mayúsculas), se crea solo la cuenta, que queda vinculada a esa estadía.
4. Si hay un inquilino vigente con ese DNI y otro correo: 409 `Ya hay un inquilino con ese DNI. Contactá al hostal.`.
5. Si no hay ninguno, se crea la cuenta y una estadía pendiente en la sede elegida, con `fechaEntrada` de hoy (Argentina, como en la SPEC 03).

Errores:

| Caso | Status | `message` |
| --- | --- | --- |
| Campos inválidos, contraseña fuera de 8–72, id inválido, `null` | 400 | Respuesta estándar de `ValidationPipe`. |
| La unidad no pertenece a la sede | 400 | `La unidad no pertenece a la sede` |
| Login con datos incorrectos, o con una cuenta de admin en el login de inquilinos | 401 | `Credenciales incorrectas` |
| Token de Google inválido, sin `email_verified`, o del correo del admin | 401 | `No se pudo iniciar sesión con Google` |
| `registroToken` vencido o inválido | 401 | `El registro con Google venció; volvé a intentarlo` |
| Sin token o token inválido | 401 | Respuesta estándar. |
| Token de inquilino en un endpoint del admin, o al revés | 403 | `No tenés permiso para esta acción` |
| Sede, unidad o inquilino inexistente | 404 | `Sede no encontrada` / `Unidad no encontrada` / `Inquilino no encontrado` |
| Resetear la contraseña de un inquilino sin cuenta | 404 | `El inquilino no tiene cuenta` |
| Sede inactiva, unidad ocupada o inactiva | 409 | Los mensajes de la SPEC 03. |
| Cambiar sede o unidad de un inquilino confirmado | 409 | `El inquilino ya tiene unidad` |
| Reglas 1, 2 y 4 del registro | 409 | Los mensajes de arriba. |

`POST /api/auth/login` (admin) responde 401 `Credenciales incorrectas` a una cuenta de inquilino.

### Configuración

```env
# backend
GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com   # optional; without it /api/auth/google answers 503

# frontend
VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com   # optional; without it the Google button is hidden
```

Dependencia nueva en el backend: `google-auth-library` (verifica el ID token). En el frontend se carga el script de Google Identity Services (`https://accounts.google.com/gsi/client`) solo en las pantallas con el botón.

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| `/app`, sin sesión | Botones «Registrarme como inquilino» e «Iniciar sesión» |
| `/app`, con sesión | Botón «Mi perfil» |
| `/app/registro` | Título «Registrarme como inquilino», botón «Crear cuenta», botón de Google «Continuar con Google» |
| `/app/registro/google` | Título «Completá tu perfil», botón «Terminar registro» |
| `/app/perfil`, pendiente | «Tu registro está pendiente de confirmación por el hostal.» |
| `/app/perfil`, sin estadía | «No tenés una estadía vigente.» |
| `/admin/inquilinos`, reset | «Contraseña temporal: XXXX. Copiala ahora; no se vuelve a mostrar.» |
| Sedes sin cargar | «No se pudieron cargar las sedes. Intentá de nuevo.» y botón «Reintentar» |

## Plan de implementación

### Backend (este repo)

1. Crear `src/auth/decorators/roles.decorator.ts` (`@Roles(...)`) y `src/auth/guards/roles.guard.ts` (403 si el `role` no coincide). Aplicar `@Roles('admin')` a todos los controladores protegidos de hoy. `POST /api/auth/login` rechaza cuentas que no son admin. Tests: 403 con token de inquilino en cada controlador, y los tests existentes en verde.
2. En `User`: `password` opcional, `role`, `googleId` y `dniNormalizado`, con sus índices parciales. Tests del schema.
3. En `Inquilino`: `sede` obligatoria, `unidad` opcional, y el índice parcial nuevo de unidad. Agregar `migrarSedeEIndiceDeInquilinos()` al arranque, junto a las migraciones existentes. `crear(unidadId, …)` completa `sede`. Tests de la migración (con y sin datos para migrar) y de la SPEC 03 en verde.
4. `GET /api/sedes/opciones`, con `@Public()`. Tests de controlador.
5. Crear `src/auth/inquilinos-auth.service.ts` y `src/auth/inquilinos-auth.controller.ts`: registro con las cinco reglas, login y `me`. Tests unitarios y de controlador para 200, 201, 400, 401 y 409.
6. Crear `src/auth/google-auth.service.ts` con `google-auth-library`: `POST /api/auth/google` y `POST /api/auth/inquilinos/registro/google`, con el `registroToken` de 15 minutos. El ID token de Google se mockea en los tests. Tests de cuenta existente, primera vez, vinculación con una cuenta con contraseña, token vencido, correo del admin y 503 sin `GOOGLE_CLIENT_ID`.
7. En `InquilinosService`: `listar(estado)`, `crearDesdeAdmin(dto)` con unidad opcional, `sedeId`/`unidadId` en `actualizar` solo para pendientes, la propagación del DNI a la cuenta, y `resetearPassword(id)`. Controladores `GET /api/inquilinos`, `POST /api/inquilinos` y `POST /api/inquilinos/:id/reset-password`. Tests.
8. Documentar en el `README.md` los endpoints nuevos, los permisos por rol, `GOOGLE_CLIENT_ID` y los pasos para crear el OAuth Client ID en Google Cloud Console (orígenes autorizados de local y de producción).

### Frontend (`../Hostal_Mayelewoo_Frontend`)

9. Crear `src/auth/inquilinoSession.js` (token en `localStorage` bajo `mayelewoo_inquilino_token`, descartado si venció) y `src/lib/inquilinoAuth.js` (llamadas a la API y validaciones). Tests unitarios.
10. Crear `src/pages/AppRegistro.jsx` (`/app/registro`) y `src/pages/AppLogin.jsx` (`/app/login`), con el select de sedes de `GET /api/sedes/opciones`. Agregar las rutas a `src/app/paths.js`. Tests de las páginas.
11. Crear `src/components/GoogleSignInButton.jsx` (oculto sin `VITE_GOOGLE_CLIENT_ID`) y `src/pages/AppRegistroGoogle.jsx` (`/app/registro/google`). Tests con Google mockeado.
12. Crear `src/pages/AppPerfil.jsx` (`/app/perfil`, redirige a `/app/login` sin sesión) y cambiar `AppHome.jsx` para mostrar los botones según haya sesión. Tests, con los de la SPEC 04 en verde.
13. Crear `src/pages/Inquilinos.jsx` (`/admin/inquilinos`): lista con filtro, modales «Agregar inquilino» y «Editar», «Asignar unidad», «Descartar» y «Resetear contraseña». Agregar el link a la navegación del admin y la ruta al scope `/admin` de la SPEC 04. Tests de la página.
14. E2E con la API mockeada: registro con contraseña, login, perfil pendiente, registro con Google y completar perfil, y en el admin agregar, editar la fecha, asignar unidad, descartar y resetear contraseña.
15. Documentar en el `README.md` del frontend `VITE_GOOGLE_CLIENT_ID` y las pantallas nuevas.

## Criterios de aceptación

- [ ] `GET /api/sedes/opciones` responde sin token y devuelve solo `_id` y `nombre` de las sedes activas.
- [ ] En `/app/registro`, el select «Sede» muestra «Hostal Mayelewoo».
- [ ] Registrarse con nombre, apellido, DNI, correo, contraseña y sede crea la cuenta, inicia la sesión y lleva a `/app/perfil` con el estado pendiente y la fecha de registro de hoy.
- [ ] Iniciar sesión en `/app/login` con ese correo y esa contraseña abre `/app/perfil`.
- [ ] Una contraseña de menos de 8 caracteres responde 400, y el formulario muestra el error.
- [ ] Registrarse con un correo o un DNI que ya tienen cuenta responde 409 con el mensaje de la tabla.
- [ ] Si el admin cargó a alguien con DNI «12.345.678» y correo «a@x.com», registrarse con «12345678» y «A@x.com» vincula la cuenta, y en el perfil aparece su unidad. Con otro correo responde 409 `Ya hay un inquilino con ese DNI. Contactá al hostal.`.
- [ ] Con `GOOGLE_CLIENT_ID` y `VITE_GOOGLE_CLIENT_ID` configurados, «Continuar con Google» la primera vez lleva a «Completá tu perfil», con nombre y apellido precargados. Al terminar, el inquilino queda pendiente.
- [ ] La segunda vez, «Continuar con Google» entra directo a `/app/perfil`.
- [ ] Sin `VITE_GOOGLE_CLIENT_ID`, el botón de Google no aparece y el registro con contraseña funciona.
- [ ] El correo del admin no puede entrar con Google ni con el login de inquilinos (401), y una cuenta de inquilino no puede entrar en `/admin/login` (401).
- [ ] Con un token de inquilino, `GET /api/sedes`, `PATCH /api/inquilinos/:id` y `POST /api/comprobantes/enviar` responden 403.
- [ ] En `/admin/inquilinos`, el filtro «Pendientes» muestra al inquilino recién registrado, con «Sin unidad» y «Tiene cuenta».
- [ ] «Asignar unidad» ofrece solo las unidades libres y activas de su sede. Después de asignarla, el inquilino aparece confirmado, en `/admin/sedes` figura en esa unidad, y en su perfil también.
- [ ] «Agregar inquilino» sin unidad lo crea pendiente, y con unidad lo crea confirmado.
- [ ] «Editar» permite cambiar la fecha de registro, y el perfil del inquilino muestra la fecha nueva.
- [ ] Cambiar la sede o la unidad de un inquilino confirmado responde 409 `El inquilino ya tiene unidad`.
- [ ] «Descartar» saca al pendiente de la lista, y su cuenta queda desactivada: su login responde 401 `Credenciales incorrectas`.
- [ ] Si alguien se registró con el DNI de otra persona y el admin lo descarta, el dueño del DNI puede registrarse con su propio correo, y la cuenta descartada no ve sus datos.
- [ ] Una cuenta cuyo correo no coincide con el de la estadía de su DNI no la ve en su perfil («Sin estadía»), no figura como «Tiene cuenta» y no se resetea desde esa estadía.
- [ ] «Resetear contraseña» muestra la contraseña temporal una sola vez, y con ella el inquilino puede iniciar sesión. La contraseña anterior deja de funcionar.
- [ ] Al iniciar el backend con estadías de la SPEC 03, todas quedan con `sede` y el índice de unidad pasa a ignorar los pendientes. Un segundo arranque no cambia nada.
- [ ] Dos inquilinos pendientes en la misma sede se guardan sin error de índice.
- [ ] `npm test` pasa en el backend, y la suite de tests y los e2e pasan en el frontend.
- [ ] Los dos `README.md` documentan los endpoints, las variables de Google y cómo crear el Client ID.

## Decisiones

- **Sí:** separar el bug de notificaciones en la SPEC 06. Es otro problema (estado en el navegador) y no depende del registro.
- **Sí:** el registro crea un inquilino pendiente, con sede y sin unidad. El admin asigna la unidad, que es lo que lo confirma.
- **No:** que el inquilino elija su unidad. Podría elegir una que no es la suya.
- **Sí:** el inquilino pendiente puede iniciar sesión y ve un aviso. No queda bloqueado esperando al admin.
- **Sí:** en esta spec el login sirve para la cuenta y el perfil. Medidores y Vouchers siguen públicos, así no se rompen los links ya enviados.
- **No:** exigir sesión en Medidores y Vouchers. Va en otra spec.
- **Sí:** las cuentas viven en `users` con `role: 'inquilino'`, y reusan el login, bcrypt y el JWT de hoy.
- **No:** una colección aparte de cuentas. Duplicaría la autenticación.
- **Sí:** la cuenta se vincula a sus estadías por `dniNormalizado` y `email`. Los inquilinos que cargó el admin quedan unidos cuando se registran con su correo, y una estadía nueva con el mismo DNI y correo se ve en su perfil sin pasos extra.
- **No (corregido en la revisión):** vincular solo por DNI. Alguien que se registraba con un DNI ajeno veía después la estadía real de esa persona, le bloqueaba el registro y recibía el reseteo de contraseña.
- **Sí:** descartar un pendiente desactiva su cuenta y le quita el DNI, en vez de borrarla. Borrar cuentas sigue fuera de alcance.
- **Sí:** vincular solo si coinciden el DNI y el correo. Conocer el DNI de alguien no alcanza para quedarse con su registro.
- **Sí:** «Nombre» y «Apellido» en dos campos, como el modelo de la SPEC 03.
- **Sí:** la fecha de registro es la `fechaEntrada` de la SPEC 03. Solo el admin la cambia, para ajustarla al contrato.
- **No:** un campo `fechaRegistro` aparte. Serían dos fechas casi siempre iguales.
- **Sí:** la página `/admin/inquilinos` para listar, agregar, editar, asignar unidad, descartar y resetear la contraseña. `/admin/sedes` sigue igual.
- **Sí:** «Descartar» un pendiente reusa «Liberar». No hace falta borrar, y queda el historial.
- **Sí:** el admin resetea la contraseña con una contraseña temporal que se muestra una sola vez.
- **No:** recuperación por email en esta spec. Necesita tokens que vencen y otra pantalla.
- **Sí:** el perfil es de solo lectura. Los cambios los hace el admin.
- **Sí:** «completar perfil» después de Google, porque Google no da el DNI ni la sede.
- **Sí:** se verifica el ID token de Google en el backend con `google-auth-library`, y se exige `email_verified`.
- **No:** el flujo OAuth con redirección (Passport). Para una SPA con un solo proveedor, el ID token es más simple.
- **Sí:** Google es opcional por configuración. Sin las variables, no aparece el botón y el resto funciona.
- **Sí:** `@Roles('admin')` en todos los endpoints del admin. Sin esto, un token de inquilino entraría al panel, porque `JwtAuthGuard` solo verifica la firma.
- **Sí:** `GET /api/sedes/opciones` público y mínimo. `GET /api/sedes` devuelve unidades e inquilinos con DNI y correos, y no se puede exponer.
- **Sí:** el token del inquilino se guarda en `localStorage`, con su propia clave. No se mezcla con la sesión del admin en el mismo navegador.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Agregar `@Roles('admin')` deja afuera algún endpoint que hoy usa el frontend sin ser admin. | Los endpoints públicos (`@Public()`) no cambian. Un test recorre cada controlador protegido con un token de admin y uno de inquilino. |
| Cambiar el índice `unidad_1` en producción. | La migración comprueba si el índice ya es el nuevo antes de tocarlo, crea el índice nuevo antes de borrar el viejo, y se prueba con estadías reales copiadas de la SPEC 03. |
| Estadías viejas sin `sede` si la migración falla a mitad. | La migración es idempotente y se vuelve a correr en el próximo arranque. `listar` y `me` toleran `sede` ausente y muestran «Sin sede». |
| Registros falsos o masivos, porque el registro es público. | Quedan pendientes y no ven datos de nadie. El admin los descarta. El límite de intentos va en otra spec. |
| Fuerza bruta sobre el login de inquilinos. | Contraseña de 8 caracteres o más y bcrypt. El rate limiting queda documentado como pendiente (`src/common/middleware/rate-limit.note.ts`). |
| La contraseña temporal queda para siempre, porque el inquilino no puede cambiarla. | Se muestra una sola vez. Cambiar la contraseña desde el perfil va en otra spec. |
| El Client ID de Google no tiene autorizados los orígenes de local o de producción. | El README lista los orígenes exactos que hay que cargar. Sin Google, el registro con contraseña funciona. |
| En iPhone, la app instalada no comparte almacenamiento con Safari (SPEC 04). | El inquilino inicia sesión una vez dentro de la app. |

## Qué **no** incluye esta spec

- El arreglo de notificaciones en todos los dispositivos (SPEC 06).
- Medidores y Vouchers con la sesión del inquilino.
- Edición del perfil y cambio de contraseña por el inquilino.
- Recuperación de contraseña por email y verificación del correo.
- Borrar inquilinos o cuentas.
- Mudanzas de inquilinos confirmados.
- Login con Google para el admin.
- Rate limiting.

Cada una de esas, si se hace, va en su propia spec.
