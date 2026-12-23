# SPEC 06 — Borrar inquilinos

> **Estado:** Implementado
> **Depende de:** SPEC 03, SPEC 05
> **Fecha:** 2026-12-23
> **Objetivo:** El admin borra definitivamente a un inquilino desde `/admin/inquilinos` o `/admin/sedes`, con sus estadías y su cuenta, y la unidad queda libre.

## Por qué existe esta spec

Hoy el admin solo puede «Liberar» (SPEC 03) o «Descartar» (SPEC 05). Las dos cierran la estadía con `fechaSalida` y la guardan como historial. La cuenta del inquilino sigue existiendo: queda «Sin estadía», o desactivada si era un pendiente descartado. Su DNI y su correo siguen ocupados en `users`.

El admin necesita borrar a una persona por completo: un registro de prueba, un alta por error o alguien que no debe quedar en el sistema. Borrar no reemplaza a «Liberar». «Liberar» sigue siendo lo normal cuando un inquilino se va.

La SPEC 05 dejó «Borrar inquilinos o cuentas» fuera de alcance. Esta spec lo agrega. El arreglo de notificaciones, que la SPEC 05 anunciaba como SPEC 06, pasa a ser la SPEC 07.

Esta spec cubre los dos repositorios:

- **Backend** (este repo): el endpoint `DELETE /api/inquilinos/:id`.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): el botón «Borrar» y su modal en `/admin/inquilinos` y `/admin/sedes`.

## Alcance

**Incluye:**

- Endpoint `DELETE /api/inquilinos/:id`, solo para `role: 'admin'`, que recibe el id de una estadía vigente.
- El borrado es definitivo y se hace en MongoDB. No se puede deshacer.
- Se borran:
  - La cuenta de inquilino (`role: 'inquilino'`) con el mismo `dniNormalizado`, si existe.
  - Todas las estadías con el mismo `dniNormalizado`, vigentes o cerradas, sin importar el correo.
- Sirve para pendientes y para confirmados. Si estaba confirmado, su unidad queda «Disponible» en el mismo paso.
- Después del borrado, el DNI y el correo quedan libres: se puede volver a cargar o registrar a esa persona como nueva.
- Un inquilino con la sesión abierta pierde el acceso: `GET /api/auth/inquilinos/me` responde 401 con su token.
- Botón «Borrar» en cada fila de `/admin/inquilinos` y junto a «Liberar» en cada unidad ocupada de `/admin/sedes`.
- Modal de confirmación con nombre, apellido y DNI, la advertencia y los botones «Cancelar» y «Borrar definitivamente».
- Tests del backend y del frontend, e2e del flujo y documentación en los dos `README.md`.
- Renumerar a SPEC 07 las referencias a «SPEC 06» (notificaciones) en `specs/05-registro-de-inquilinos.md` y en `odd/tasks/registro-de-inquilinos.md`.

**Fuera de alcance (para specs futuras):**

- Borrado lógico, papelera o deshacer.
- Borrar cuentas que no tienen una estadía vigente (cuentas «Sin estadía» o desactivadas), porque no aparecen en ninguna lista del admin.
- Borrar varios inquilinos a la vez.
- Una página de historial de estadías anteriores.
- Que el inquilino borre su propia cuenta desde la app.
- Registro de auditoría de quién borró qué.
- Notificaciones guardadas en el servidor (SPEC 07).

## Modelo de datos

Esta spec no agrega campos ni índices. Usa `users` e `inquilinos` tal como quedaron en la SPEC 05.

Qué se borra, a partir de la estadía `:id`:

```js
// 1. The tenant account with that DNI (at most one: unique partial index)
users.deleteOne({ role: 'inquilino', dniNormalizado: estadia.dniNormalizado })

// 2. Every stay of that person, closed ones first and the current one last
inquilinos.deleteMany({ dniNormalizado: estadia.dniNormalizado, _id: { $ne: estadia._id } })
inquilinos.deleteOne({ _id: estadia._id })
```

Reglas:

- La persona se identifica por `dniNormalizado`. El correo no se usa para elegir qué borrar.
- Nunca se borra una cuenta con `role: 'admin'`.
- El orden es el de arriba, con la estadía vigente al final. Si algo falla a mitad, la estadía vigente sigue existiendo, y repetir el mismo `DELETE` termina el borrado.
- No se usan transacciones de MongoDB: el MongoDB local de desarrollo (`mongo:7` sin replica set) no las soporta.
- Los comprobantes, vouchers y cálculos de medidor no tienen referencia al inquilino. No se tocan.

### Contrato del endpoint

Responde con `{ success, message, data }`, como el resto de la API.

| Método y ruta | Body | Éxito |
| --- | --- | --- |
| `DELETE /api/inquilinos/:id` | — | 200. `message: 'Inquilino borrado'`, `data: { estadiasBorradas, cuentaBorrada }` |

`estadiasBorradas` es un número (1 o más). `cuentaBorrada` es `true` o `false`.

Errores:

| Caso | Status | `message` |
| --- | --- | --- |
| Id con formato inválido | 400 | Respuesta estándar de `ParseObjectIdPipe`. |
| Sin token o token inválido | 401 | Respuesta estándar. |
| Token de inquilino | 403 | `No tenés permiso para esta acción` |
| La estadía no existe | 404 | `Inquilino no encontrado` |
| La estadía está cerrada | 409 | `La estadía ya terminó` |

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| `/admin/inquilinos`, cada fila | Botón «Borrar» |
| `/admin/sedes`, unidad ocupada | Botón «Borrar», junto a «Liberar» |
| Modal, título | «Borrar inquilino» |
| Modal, cuerpo | «{Nombre} {Apellido} (DNI {dni})» y «Se borran sus estadías y su cuenta. No se puede deshacer.» |
| Modal, botones | «Cancelar» y «Borrar definitivamente» |
| Después de borrar | «Inquilino borrado» |
| Error al borrar | El `message` de la API, dentro del modal |

## Plan de implementación

### Backend (este repo)

1. En `src/inquilinos/inquilinos.service.ts`, agregar `borrar(id)`: busca la estadía vigente (404 o 409 como `liberar`), borra la cuenta de inquilino con su `dniNormalizado`, después las estadías cerradas con ese DNI y al final la vigente. Devuelve `{ estadiasBorradas, cuentaBorrada }`. Tests unitarios: pendiente con cuenta, confirmado sin cuenta, con estadías anteriores con otro correo, la cuenta del admin no se toca, 404 y 409.
2. En `src/inquilinos/inquilinos.controller.ts`, agregar `DELETE inquilinos/:id` con `ParseObjectIdPipe`, bajo el `@Roles('admin')` del controlador. Tests de controlador para 200, 400, 401, 403, 404 y 409.
3. Documentar el endpoint en el `README.md` del backend.
4. Cambiar «SPEC 06» por «SPEC 07» donde se refiere a las notificaciones, en `specs/05-registro-de-inquilinos.md` y en `odd/tasks/registro-de-inquilinos.md`.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

5. En `src/lib/inquilinos.js`, agregar `borrarInquilino(token, id)` (`DELETE /api/inquilinos/:id`). Tests unitarios.
6. Crear el modal de confirmación «Borrar inquilino» con los textos de la tabla. Muestra el error de la API dentro del modal y deshabilita «Borrar definitivamente» mientras espera la respuesta. Tests del componente.
7. En `src/pages/Inquilinos.jsx`, agregar «Borrar» en cada fila. Al confirmar, el inquilino sale de la lista. Tests de la página.
8. En `src/pages/Sedes.jsx`, agregar «Borrar» junto a «Liberar» en las unidades ocupadas. Al confirmar, la unidad queda «Disponible». Tests de la página.
9. E2E con la API mockeada: borrar un pendiente en `/admin/inquilinos`, borrar un confirmado en `/admin/sedes`, y cancelar el modal sin borrar.
10. Documentar «Borrar» en el `README.md` del frontend.

## Criterios de aceptación

- [ ] `DELETE /api/inquilinos/:id` con token de admin responde 200 `Inquilino borrado`, con `estadiasBorradas` y `cuentaBorrada`.
- [ ] Después de borrar a un confirmado, su unidad aparece «Disponible» en `/admin/sedes` y se le puede cargar otro inquilino.
- [ ] Después de borrar a un pendiente, ya no aparece en `/admin/inquilinos`.
- [ ] Después del borrado, no queda en `inquilinos` ningún documento con ese `dniNormalizado`, ni vigente ni cerrado, aunque tuviera otro correo.
- [ ] Después del borrado, no queda en `users` ninguna cuenta de inquilino con ese `dniNormalizado`.
- [ ] La cuenta del admin nunca se borra.
- [ ] El inquilino borrado no puede iniciar sesión (401 `Credenciales incorrectas`), y con su token anterior `GET /api/auth/inquilinos/me` responde 401.
- [ ] Después del borrado, registrarse con el mismo DNI y el mismo correo funciona y crea un inquilino pendiente nuevo.
- [ ] Después del borrado, el admin puede volver a cargar a esa persona con el mismo DNI.
- [ ] Borrar una estadía cerrada responde 409 `La estadía ya terminó`. Un id inexistente responde 404 `Inquilino no encontrado`.
- [ ] Con un token de inquilino, `DELETE /api/inquilinos/:id` responde 403 y no borra nada.
- [ ] En `/admin/inquilinos` y en `/admin/sedes`, «Borrar» abre el modal con nombre, apellido y DNI, y «Cancelar» lo cierra sin borrar.
- [ ] «Borrar definitivamente» borra, cierra el modal y muestra «Inquilino borrado».
- [ ] Si la API responde un error, el modal muestra el `message` y el inquilino sigue en la lista.
- [ ] «Liberar» y «Descartar» siguen funcionando como en las SPEC 03 y 05.
- [ ] Ninguna referencia a las notificaciones dice «SPEC 06» en `specs/05-registro-de-inquilinos.md` ni en `odd/tasks/registro-de-inquilinos.md`.
- [ ] `npm test` pasa en el backend, y la suite de tests y los e2e pasan en el frontend.
- [ ] Los dos `README.md` documentan el borrado.

## Decisiones

- **Sí:** borrar todo lo de la persona: la cuenta y todas sus estadías. Es lo que pide «borrar por completo», y deja libres el DNI y el correo.
- **No:** borrar solo la estadía vigente. La cuenta seguiría ocupando el DNI y el correo.
- **Sí:** borrado definitivo en MongoDB. No quedan datos personales guardados de alguien que el admin quiso sacar.
- **No:** borrado lógico. Exige filtrar los borrados en cada consulta y los datos quedarían en la base.
- **Sí:** identificar a la persona por `dniNormalizado`, sin mirar el correo. Las estadías viejas pueden tener otro correo, y lo borra el admin a propósito.
- **No:** usar DNI y correo, como en la vinculación de la SPEC 05. Esa regla protege contra alguien que se registra con un DNI ajeno. Acá decide el admin, y con esa regla quedarían estadías viejas sueltas.
- **Sí:** se puede borrar a pendientes y a confirmados. El confirmado libera su unidad en el mismo paso.
- **Sí:** el endpoint recibe el id de una estadía vigente, porque es lo que muestran las dos pantallas.
- **No:** borrar desde una estadía cerrada o borrar cuentas sueltas. No aparecen en ninguna pantalla del admin.
- **Sí:** «Borrar» en `/admin/inquilinos` y en `/admin/sedes`, siempre con un modal de confirmación.
- **Sí:** un modal con advertencia y «Borrar definitivamente».
- **No:** pedir que el admin escriba el DNI para confirmar. Alcanza con la advertencia y un botón con un nombre explícito.
- **Sí:** borrar en orden, la cuenta primero y la estadía vigente al final, sin transacción. Repetir el mismo `DELETE` termina un borrado que falló a mitad.
- **No:** transacciones de MongoDB. El MongoDB local de desarrollo no las soporta.
- **Sí:** «Liberar» y «Descartar» no cambian. Borrar es la excepción, no la forma normal de dar de baja.
- **Sí:** esta spec es la SPEC 06, y las notificaciones pasan a ser la SPEC 07.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El admin borra a la persona equivocada y no hay forma de recuperarla. | Modal con nombre, apellido y DNI, la advertencia «No se puede deshacer.» y el botón «Borrar definitivamente». |
| Dos personas con el mismo DNI mal cargado, y se borran las dos. | El DNI no se repite entre estadías vigentes (SPEC 03), y el modal muestra el DNI que se va a borrar. |
| Una falla a mitad del borrado deja la cuenta borrada y las estadías sin borrar. | La estadía vigente se borra al final, así que sigue en la lista y repetir «Borrar» termina el trabajo. |
| El inquilino tiene la app abierta con una sesión válida por 24 horas. | `GET /api/auth/inquilinos/me` ya responde 401 si la cuenta no existe, y la app cierra la sesión. |

## Qué **no** incluye esta spec

- Borrado lógico, papelera o deshacer.
- Borrar cuentas sin estadía vigente.
- Borrado de varios inquilinos a la vez.
- Historial de estadías anteriores.
- Que el inquilino borre su propia cuenta.
- Auditoría de borrados.
- Notificaciones en el servidor (SPEC 07).

Cada una de esas, si se hace, va en su propia spec.
