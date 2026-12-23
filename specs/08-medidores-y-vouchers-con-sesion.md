# SPEC 08 — Medidores y Vouchers con la sesión del inquilino

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 03, SPEC 04, SPEC 05
> **Fecha:** 2026-12-23
> **Objetivo:** Las mediciones y los vouchers solo se cargan con la sesión de un inquilino confirmado (o el admin a su nombre desde `/admin/inquilinos`), quedan enlazados a su estadía y su unidad, y solo el admin puede leerlos.

## Por qué existe esta spec

Hoy `/app/medidores` y `/app/vouchers` son públicos. El inquilino escribe a mano su nombre, apellido, DNI y habitación, y el backend guarda ese texto sin enlazarlo a una estadía. Cualquiera puede cargar a nombre de otra persona o de otra habitación.

Además, la lectura está abierta:

- `src/vouchers/vouchers.controller.ts` no tiene guard. Sin token, cualquiera lista todos los vouchers (`GET /api/vouchers`), los busca por DNI o habitación y ve las imágenes.
- En `src/calculos-medidor/calculos-medidor.controller.ts`, `POST` y las fotos (`foto-anterior`, `foto-actual`) son `@Public()`.

Con las cuentas de la SPEC 05, el inquilino ya tiene sesión. Esta spec la usa para cargar y cierra la lectura pública.

Esta es la primera de las specs que salieron del pedido del 2026-12-23 (ver Decisiones). La SPEC 07 queda reservada para las notificaciones en el servidor.

Cubre los dos repositorios:

- **Backend** (este repo): roles en `POST /api/calculos-medidor` y `POST /api/vouchers`, los datos tomados de la estadía, referencias nuevas y la lectura solo para el admin.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): los formularios con sesión, la vuelta al formulario después del login, las cargas del admin desde `/admin/inquilinos` y las fotos con token en el panel.

## Alcance

**Incluye:**

- `/app/medidores` y `/app/vouchers` exigen la sesión del inquilino. Sin sesión, llevan a `/app/login`, y después del login (con contraseña o con Google) vuelven al formulario que se había abierto. Los links viejos (`/vouchers`, `/calculator-medidor`) siguen redirigiendo como en la SPEC 04 y pasan por el mismo login.
- Solo un inquilino **confirmado** (con unidad) carga. Uno pendiente o sin estadía ve un aviso en lugar del formulario.
- Nombre, apellido, DNI, correo y habitación salen de la estadía vigente. El formulario los muestra fijos, sin editar. El backend los toma de la estadía e ignora lo que llegue en el body.
- El inquilino solo completa lo propio de cada carga:
  - Medidores: las lecturas y las fotos, como hoy.
  - Vouchers: los últimos 4 dígitos, el monto y las fotos, como hoy.
- Cada carga nueva guarda `inquilino` (la estadía) y `unidad` como referencias, y sigue llenando los campos de texto de hoy (`nombre`, `apellido`, `dni`, `email`, `hab` / `habitacion`). En `hab` y `habitacion` va el identificador de la unidad (por ejemplo «4» o «2A»).
- El admin carga a nombre de un inquilino confirmado con los botones «Cargar medición» y «Cargar voucher» de su fila en `/admin/inquilinos`. Abren el mismo formulario, con los datos del inquilino fijos.
- Lectura solo para el admin: todos los `GET` de vouchers (listado, por DNI, por habitación, imágenes) y de mediciones (incluidas `foto-anterior` y `foto-actual`).
- El panel del admin carga las fotos con su token, en vez de un `<img src>` común.
- Tests del backend y del frontend, e2e de los flujos y documentación en los dos `README.md`.

**Fuera de alcance (para specs futuras):**

- Vincular las mediciones y los vouchers viejos con los inquilinos (SPEC 09).
- Que el inquilino vea en su perfil las mediciones y los vouchers que cargó.
- Validar la medición contra un número de medidor de la unidad (SPEC 12).
- Calcular el consumo y el monto en el backend. Hoy los calcula el frontend con el precio por kWh fijo, y eso no cambia.
- Los archivos viejos en disco servidos por `/uploads/*`. En Vercel no hay disco persistente, y las imágenes actuales viven en MongoDB.
- Notificaciones en el servidor (SPEC 07).

## Modelo de datos

### `vouchers` y `calculosMedidor` (cambian)

```ts
// src/vouchers/schemas/voucher.schema.ts and
// src/calculos-medidor/schemas/calculo-medidor.schema.ts (new fields only)
@Prop({ type: Schema.Types.ObjectId, ref: 'Inquilino', default: null, index: true })
inquilino: Types.ObjectId | null; // the stay; null on records made before this spec

@Prop({ type: Schema.Types.ObjectId, ref: 'Unidad', default: null, index: true })
unidad: Types.ObjectId | null;
```

Reglas:

- Los campos de texto de hoy no cambian y siguen siendo obligatorios. En una carga nueva se llenan desde la estadía:

  | Campo | Origen |
  | --- | --- |
  | `nombre`, `apellido`, `dni` | La estadía vigente |
  | `email` (vouchers) | El `email` de la estadía |
  | `hab` (vouchers), `habitacion` (mediciones) | El `identificador` de la unidad de la estadía |

- Los registros viejos quedan con `inquilino: null` y `unidad: null`. No se migran (SPEC 09).
- Se usa `Schema.Types.ObjectId` y no `Types.ObjectId` en `@Prop`, por lo aprendido en la SPEC 03 (con `Types.ObjectId` el path queda como `Mixed`).

### Contrato de los endpoints

Todos responden con el formato que ya tienen hoy.

**Carga (`role: 'inquilino'` o `role: 'admin'`):**

| Método y ruta | Con token de inquilino | Con token de admin |
| --- | --- | --- |
| `POST /api/calculos-medidor` (multipart) | Usa la estadía vigente de la cuenta. | Exige `inquilinoId` (id de una estadía vigente) en el body. |
| `POST /api/vouchers` (multipart) | Usa la estadía vigente de la cuenta. | Exige `inquilinoId` en el body. |

En los dos casos, `nombre`, `apellido`, `dni`, `email`, `hab` y `habitacion` del body se ignoran.

**Lectura (`role: 'admin'`):**

- `GET /api/vouchers`, `GET /api/vouchers/dni/:dni`, `GET /api/vouchers/habitacion/:hab` y `GET /api/vouchers/:id/image/:filename`.
- `GET /api/calculos-medidor/:id/foto-anterior` y `GET /api/calculos-medidor/:id/foto-actual`. Los demás `GET` de mediciones ya exigen admin desde la SPEC 05.

La estadía vigente de una cuenta se busca como en la SPEC 05: mismo `dniNormalizado` **y** mismo `email`, con `fechaSalida: null`.

Errores:

| Caso | Status | `message` |
| --- | --- | --- |
| Sin token o token inválido | 401 | Respuesta estándar. |
| Token de inquilino en un `GET` | 403 | `No tenés permiso para esta acción` |
| Inquilino pendiente o sin estadía vigente | 409 | `Necesitás una unidad asignada para cargar` |
| Admin sin `inquilinoId`, o con un id inválido | 400 | `Elegí el inquilino` / `Id inválido` |
| Admin con un `inquilinoId` inexistente | 404 | `Inquilino no encontrado` |
| Admin con una estadía cerrada o pendiente | 409 | `La estadía ya terminó` / `Necesitás una unidad asignada para cargar` |
| Validación de lecturas, monto, dígitos o fotos | 400 | Los mensajes de hoy. |

### Frontend

- La vuelta al formulario se guarda en la URL del login: `/app/login?volver=/app/medidores`. Solo se aceptan rutas que empiezan con `/app/`. Cualquier otro valor lleva a `/app/perfil`, para que no se pueda redirigir a otro sitio.
- El flujo de Google conserva `volver` hasta terminar «Completá tu perfil».
- Los formularios se sacan de las páginas a componentes que usan las dos apps: `src/components/MedicionForm.jsx` y `src/components/VoucherForm.jsx`. Reciben los datos fijos del inquilino y el token con el que se envían.
- Las fotos del panel se piden con `fetch` y el token del admin, y se muestran con una URL de objeto (`URL.createObjectURL`), que se libera al cerrar.

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| `/app/medidores` y `/app/vouchers`, pendiente | «Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.» |
| `/app/medidores` y `/app/vouchers`, sin estadía | «No tenés una estadía vigente.» |
| Formularios, datos fijos | «Nombre», «Apellido», «DNI», «Correo electrónico» y «Habitación», como texto, no como campos |
| `/admin/inquilinos`, fila de un confirmado | Botones «Cargar medición» y «Cargar voucher» |
| Modal del admin | Título «Cargar medición» o «Cargar voucher», con el nombre y la unidad del inquilino |
| Foto que no carga en el panel | «No se pudo cargar la foto.» |

## Plan de implementación

### Backend (este repo)

1. Agregar `inquilino` y `unidad` a los schemas de vouchers y de mediciones, con sus índices. Tests del schema: los registros viejos se leen igual y los campos nuevos quedan `ObjectId`.
2. En `InquilinosService`, agregar `estadiaParaCargar(cuenta | inquilinoId)`: devuelve la estadía vigente confirmada con su unidad, o el 400, 404 o 409 de la tabla. Tests unitarios para la cuenta y para el admin.
3. `POST /api/calculos-medidor`: quitar `@Public()`, agregar `@Roles('admin', 'inquilino')`, completar los campos de texto y las referencias desde la estadía e ignorar los del body. Tests de controlador: inquilino confirmado, pendiente, sin estadía, admin con y sin `inquilinoId`, sin token, y un body con otro DNI que se ignora.
4. `POST /api/vouchers`: lo mismo. Tests de controlador con los mismos casos.
5. Proteger la lectura: `@UseGuards(JwtAuthGuard, RolesGuard)` con `@Roles('admin')` en todos los `GET` de vouchers, y quitar `@Public()` de `foto-anterior` y `foto-actual`. Agregarlos a `src/auth/admin-endpoints.spec.ts` (401 sin token, 403 con token de inquilino).
6. Documentar en el `README.md` los cambios de los endpoints y quién puede usarlos.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

7. Soportar `?volver=` en `/app/login` y en el flujo de Google, solo con rutas de `/app/`. Tests de la página, incluido un `volver` externo que termina en `/app/perfil`.
8. Sacar los formularios a `src/components/MedicionForm.jsx` y `src/components/VoucherForm.jsx`, con los datos del inquilino fijos. Enviar con el token. Tests de los componentes, con los cálculos y las validaciones de hoy en verde.
9. `/app/medidores` y `/app/vouchers`: sin sesión llevan a `/app/login?volver=…`, leen el perfil (`GET /api/auth/inquilinos/me`) y muestran el formulario solo si el estado es `confirmado`. Si no, muestran el aviso de la tabla. Tests de las páginas.
10. `/admin/inquilinos`: botones «Cargar medición» y «Cargar voucher» en los confirmados, que abren el formulario en un modal y envían con el token del admin y el `inquilinoId`. Tests de la página.
11. El panel (`src/pages/Dashboard.jsx` y `src/pages/DashboardCalculator.jsx`) pide los vouchers y las fotos con el token del admin. Tests de las páginas.
12. E2E con la API mockeada: link viejo sin sesión → login → formulario; carga de un confirmado; aviso de un pendiente; carga del admin desde `/admin/inquilinos`; fotos en el panel.
13. Documentar en el `README.md` del frontend el login obligatorio, `?volver=` y las cargas del admin.

## Criterios de aceptación

- [ ] Sin token, `POST /api/calculos-medidor` y `POST /api/vouchers` responden 401.
- [ ] Sin token, `GET /api/vouchers`, `GET /api/vouchers/dni/:dni`, `GET /api/vouchers/habitacion/:hab`, `GET /api/vouchers/:id/image/:filename`, `GET /api/calculos-medidor/:id/foto-anterior` y `GET /api/calculos-medidor/:id/foto-actual` responden 401. Con un token de inquilino responden 403.
- [ ] Un inquilino confirmado carga una medición y un voucher. Los registros guardan `inquilino`, `unidad`, y su nombre, apellido, DNI, correo y el identificador de su unidad, aunque el body traiga otros.
- [ ] Un inquilino pendiente o sin estadía recibe 409 `Necesitás una unidad asignada para cargar`, y en la app ve el aviso en vez del formulario.
- [ ] Una cuenta cuyo correo no coincide con el de la estadía de su DNI no puede cargar (409), como en la vinculación de la SPEC 05.
- [ ] Abrir `/vouchers` o `/app/medidores` sin sesión lleva a `/app/login`. Después de iniciar sesión, con contraseña o con Google, vuelve al formulario.
- [ ] `/app/login?volver=https://otro.sitio` termina en `/app/perfil` después del login.
- [ ] En los formularios, nombre, apellido, DNI, correo y habitación se ven como texto y no se pueden editar.
- [ ] En `/admin/inquilinos`, un confirmado tiene «Cargar medición» y «Cargar voucher». Un pendiente no los tiene.
- [ ] La carga del admin guarda el registro a nombre de ese inquilino, con su estadía y su unidad.
- [ ] El admin con un `inquilinoId` de una estadía cerrada recibe 409 `La estadía ya terminó`, y sin `inquilinoId` recibe 400 `Elegí el inquilino`.
- [ ] El panel del admin muestra los vouchers y las fotos de mediciones y vouchers, nuevos y viejos.
- [ ] Las mediciones y los vouchers viejos (sin `inquilino`) se siguen listando y viendo en el panel.
- [ ] Los cálculos de consumo y monto de Medidores dan lo mismo que antes.
- [ ] `npm test` pasa en el backend, y la suite de tests y los e2e pasan en el frontend.
- [ ] Los dos `README.md` documentan el login obligatorio, la carga del admin y la lectura solo para el admin.

## Decisiones

- **Sí:** dividir el pedido del 2026-12-23 en specs separadas: 08 Medidores y Vouchers con sesión, 09 vincular lo viejo, 10 cuenta del inquilino y límite de intentos, 11 historial de estadías y mudanzas, 12 datos de la unidad, 13 historial de comprobantes, 14 auditoría de borrados y 15 PWA (push, sin conexión, logo). La 07 sigue siendo las notificaciones en el servidor.
- **Sí:** esta spec es la 08 aunque la 07 todavía no exista, porque la 07 ya estaba reservada.
- **Sí:** solo los confirmados cargan. La medición y el voucher son de una unidad, y el pendiente todavía no la tiene.
- **No:** dejar cargar a los pendientes con la unidad vacía. Habría cargas sin unidad que alguien tendría que acomodar a mano.
- **Sí:** los datos de identidad salen de la estadía, y el backend ignora los del body. Así nadie carga a nombre de otra persona o de otra habitación.
- **No:** datos precargados pero editables. Dejarían el mismo agujero que hoy.
- **Sí:** guardar `inquilino` y `unidad` como referencias, y seguir llenando los campos de texto. El panel, las notificaciones y las búsquedas por DNI o habitación siguen funcionando sin cambios.
- **No:** guardar solo las referencias. Obligaría a cambiar el panel, las notificaciones y las búsquedas en esta misma spec.
- **Sí:** en `hab` y `habitacion` va el identificador de la unidad («4», «2A»). Se parece a lo que escribían los inquilinos y ayuda a vincular lo viejo en la SPEC 09.
- **No:** la etiqueta completa («Habitación 4»). No coincidiría con los registros viejos.
- **Sí:** todos los `GET` de vouchers y mediciones, incluidas las fotos, solo para el admin. Hoy cualquiera lista los vouchers con DNI, correo, monto e imágenes.
- **No:** proteger solo los listados y dejar las fotos públicas por URL. Un link filtrado mostraría la foto de un pago.
- **Sí:** el panel pide las fotos con `fetch` y el token. Un `<img src>` común no manda el header `Authorization`.
- **Sí:** el admin también carga, desde la fila del inquilino en `/admin/inquilinos`, con el mismo formulario. No hay que elegir de una lista, así que no se carga al inquilino equivocado.
- **No:** una página aparte con un buscador de inquilinos.
- **Sí:** volver al formulario después del login, con `?volver=` limitado a rutas de `/app/`. Los links que ya se mandaron siguen sirviendo, y no se abre una redirección a otros sitios.
- **No:** mostrarle al inquilino sus cargas en el perfil. Va en otra spec.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Inquilinos que hoy cargan sin cuenta dejan de poder cargar. | `/app` ya ofrece registrarse e iniciar sesión (SPEC 05). El aviso y el login explican qué falta. El admin puede cargar por ellos desde `/admin/inquilinos`. |
| Al cerrar los `GET`, se rompe alguna pantalla del panel que hoy lee sin token. | El paso 11 cambia el panel antes de cerrar nada en producción: los dos PRs se mergean juntos. Los e2e cubren el panel con fotos. |
| `src/lib/voucherDashboard.js` pide `GET /api/vouchers` sin token, y lo usan el panel y la campana. | En el paso 11 pasa a mandar el token del admin. |
| Un `?volver=` manipulado redirige a otro sitio. | Solo se aceptan rutas que empiezan con `/app/`. Cualquier otro valor va a `/app/perfil`. |
| Muchas fotos pedidas con `fetch` ocupan memoria. | Las URLs de objeto se liberan al cerrar o al cambiar de registro. |

## Qué **no** incluye esta spec

- Vincular las mediciones y los vouchers viejos (SPEC 09).
- Las cargas propias en el perfil del inquilino.
- Validar contra el número de medidor (SPEC 12).
- Calcular el consumo y el monto en el backend.
- Los archivos viejos de `/uploads/*`.
- Notificaciones en el servidor (SPEC 07).

Cada una de esas, si se hace, va en su propia spec.
