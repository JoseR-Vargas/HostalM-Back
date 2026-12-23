# SPEC 16 — Acceso «Inquilino» e historial de cargas

> **Estado:** Implementado
> **Depende de:** SPEC 04, SPEC 05, SPEC 08
> **Fecha:** 2026-12-23
> **Objetivo:** La página pública lleva al inquilino a su app con un solo link «Inquilino», y en `/app` el inquilino con sesión (que dura 7 días) ve Medidores, Vouchers y sus últimas mediciones y vouchers cargados.

## Por qué existe esta spec

Desde la SPEC 08, Medidores y Vouchers piden la sesión del inquilino. Sin embargo, el menú de la página pública (`/`) sigue mostrando «Medidores» y «Vouchers», como si fueran páginas abiertas, y el inquilino no tiene un lugar donde ver lo que ya cargó.

Además, la sesión del inquilino vence a las 24 h. En el celular eso obliga a iniciar sesión casi cada vez que carga algo.

Esta spec:

- Reemplaza esos dos links por un solo acceso «Inquilino», que lleva a `/app`.
- Hace de `/app` el lugar de gestión del inquilino: sin sesión, solo registrarse o iniciar sesión; con sesión, los botones para cargar y su historial.
- Lleva la sesión del inquilino a 7 días.

Usa el número 16 porque del 07 al 15 ya están reservados (ver Decisiones de la SPEC 08).

Cubre los dos repositorios:

- **Backend** (este repo): el vencimiento del token del inquilino y un endpoint de lectura de sus cargas.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): el menú de la página pública y la pantalla `/app`.

## Alcance

**Incluye:**

- El menú de la página pública (`HOME_LINKS`) pasa de «Inicio · Medidores · Vouchers» a «Inicio · Inquilino». «Inquilino» lleva a `/app`.
- `/app` sin sesión muestra solo «Registrarme como inquilino» e «Iniciar sesión», sin las tarjetas de Medidores y Vouchers.
- `/app` con sesión de un inquilino **confirmado** muestra:
  - las tarjetas Medidores y Vouchers, como hoy;
  - «Mi perfil»;
  - «Mis mediciones» y «Mis vouchers»: las 10 más recientes de cada una.
- `/app` con sesión de un inquilino pendiente o sin estadía muestra el aviso de la SPEC 08 en lugar de las tarjetas y el historial, y conserva «Mi perfil».
- El historial incluye solo los registros cuya referencia `inquilino` es la estadía vigente de la cuenta (los cargados desde la SPEC 08, por el inquilino o por el admin).
- Cada fila muestra datos, sin fotos:
  - Medición: fecha, lectura anterior → actual, consumo en kWh y monto.
  - Voucher: fecha, monto, últimos 4 dígitos y estado.
- Endpoint nuevo `GET /api/auth/inquilinos/me/cargas`, solo para el token del inquilino.
- El token del inquilino vence a los 7 días del login (con contraseña o con Google). El del admin sigue en 24 h.
- Tests del backend y del frontend, e2e de los flujos y documentación en los dos `README.md`.

**No incluye (para otras specs):**

- Los registros viejos sin `inquilino`. Aparecen en el historial cuando se vinculen (SPEC 09).
- Ver las fotos de las propias cargas. Las fotos siguen siendo solo del admin.
- Paginar o ver el historial completo.
- Renovar la sesión con el uso. La sesión vence a los 7 días aunque el inquilino use la app.
- Cambiar la sesión del admin.
- Editar o borrar cargas desde la app.

## Modelo de datos

No hay colecciones ni campos nuevos. Se leen `vouchers` y `calculos_medidor` por su campo `inquilino` (SPEC 08), que ya tiene índice.

### Token del inquilino

`InquilinosAuthService.sesion` firma el token con `expiresIn: '7d'`. El módulo JWT conserva `24h` como valor por defecto, que sigue usando el admin.

Los tokens de 24 h que ya están emitidos siguen valiendo hasta que vencen. El frontend ya guarda el token del inquilino en `localStorage` y lo descarta cuando pasó su `exp`, así que no cambia.

### Contrato del endpoint

`GET /api/auth/inquilinos/me/cargas`, con `JwtAuthGuard` y `@Roles('inquilino')`.

La estadía vigente se busca como en `me` (SPEC 05): mismo `dniNormalizado` **y** mismo `email`, con `fechaSalida: null`. Las cuentas borradas o inactivas responden como `me`.

Respuesta `200`:

```json
{
  "success": true,
  "data": {
    "mediciones": [
      {
        "_id": "…",
        "fechaRegistro": "2026-12-20T14:03:00.000Z",
        "medicionAnterior": 100,
        "medicionActual": 150,
        "consumoCalculado": 50,
        "montoTotal": 12500
      }
    ],
    "vouchers": [
      {
        "_id": "…",
        "timestamp": "2026-12-21T10:00:00.000Z",
        "monto": 15000.5,
        "ref4": "1234",
        "estado": "pendiente"
      }
    ]
  }
}
```

- Cada lista trae como máximo 10 registros, del más nuevo al más viejo (`fechaRegistro` para mediciones y `timestamp` para vouchers).
- Solo esos campos: ni fotos, ni datos binarios, ni identidad.
- Sin estadía vigente, o con una estadía pendiente, las dos listas vienen vacías.

Errores:

| Caso | Status | `message` |
| --- | --- | --- |
| Sin token o token inválido o vencido | 401 | Respuesta estándar. |
| Token de admin | 403 | `No tenés permiso para esta acción` |
| Cuenta borrada o inactiva | 401 | Igual que `me`. |

### Frontend

- `HOME_LINKS` en `src/components/navLinks.js`: `[{ to: '/#inicio', label: 'Inicio' }, { to: PATHS.appHome, label: 'Inquilino' }]`.
- `src/pages/AppHome.jsx`:
  - Con token, pide el perfil (`GET /api/auth/inquilinos/me`). Si es confirmado, pide también `GET /api/auth/inquilinos/me/cargas`.
  - Un `401` de cualquiera de los dos borra el token y muestra la vista sin sesión.
- Fecha con formato `dd/mm/aaaa`. Montos con `formatMoney` de `src/lib/money.js`. El estado del voucher se muestra con la primera letra en mayúscula («Pendiente»).

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| Menú de la página pública | «Inicio» y «Inquilino» |
| `/app` sin sesión, debajo del nombre del hostal | «Iniciá sesión para cargar tus mediciones y vouchers.» |
| `/app` con sesión, debajo del nombre del hostal | «Elegí qué querés cargar.» (como hoy) |
| `/app`, pendiente | «Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.» (SPEC 08) |
| `/app`, sin estadía | «No tenés una estadía vigente.» (SPEC 08) |
| Títulos del historial | «Mis mediciones» y «Mis vouchers» |
| Historial vacío | «Todavía no cargaste mediciones.» / «Todavía no cargaste vouchers.» |
| Error al leer el historial | «No se pudo cargar tu historial.» |
| Fila de medición | `dd/mm/aaaa · 100 → 150 · 50 kWh · $ 12.500` |
| Fila de voucher | `dd/mm/aaaa · $ 15.000,50 · •••• 1234 · Pendiente` |

## Plan de implementación

### Backend (este repo)

1. Token del inquilino a 7 días: `sesion` firma con `expiresIn: '7d'`. Test: el `exp` del token del login con contraseña y del login con Google queda a 7 días del `iat`, y el del admin sigue a 24 h.
2. Servicio: `InquilinosService.cargasDeEstadia(dniNormalizado, email)` devuelve `{ mediciones, vouchers }` con los campos, el orden y el límite del contrato. Tests: estadía confirmada con más de 10 registros, estadía pendiente, sin estadía, registros de otra estadía que no aparecen y registros viejos sin `inquilino` que no aparecen.
3. Endpoint `GET /api/auth/inquilinos/me/cargas` en el controller de cuentas de inquilinos, con los errores del contrato. Tests: 401 sin token, 403 con token de admin, 401 con cuenta inactiva y 200 con las dos listas.
4. `README.md`: el endpoint nuevo y la duración de 7 días del token del inquilino (la línea de la SPEC 05 dice 24 h).

### Frontend (`../Hostal_Mayelewoo_Frontend`)

5. `HOME_LINKS`: «Inicio · Inquilino». Ajustar los tests de `navLinks`, `Home` y los e2e que buscan los links «Medidores» y «Vouchers» en la página pública.
6. `src/lib/inquilinoCargas.js`: `fetchMisCargas(token)` y el formato de las filas (fecha, montos y estado). Tests unitarios.
7. `AppHome.jsx`: la vista sin sesión, la vista del confirmado con tarjetas, «Mi perfil» e historial, la vista del pendiente o sin estadía con el aviso, los estados vacío y de error, y el `401` que vuelve a la vista sin sesión. Tests de componente para cada vista.
8. e2e: la página pública muestra «Inquilino» y lleva a `/app`; `/app` sin sesión no muestra Medidores ni Vouchers; un inquilino confirmado ve sus mediciones y vouchers; un pendiente ve el aviso.
9. `README.md`: el link «Inquilino», la pantalla `/app` y la sesión de 7 días.

## Criterios de aceptación

- [ ] El menú de la página pública muestra «Inicio» e «Inquilino», y no muestra «Medidores» ni «Vouchers».
- [ ] «Inquilino» lleva a `/app`.
- [ ] `/app` sin sesión muestra «Registrarme como inquilino» e «Iniciar sesión», y no muestra las tarjetas de Medidores y Vouchers.
- [ ] `/app` con sesión de un confirmado muestra las tarjetas de Medidores y Vouchers, «Mi perfil», «Mis mediciones» y «Mis vouchers».
- [ ] El historial muestra como máximo 10 mediciones y 10 vouchers, del más nuevo al más viejo, con los datos de cada fila y sin fotos.
- [ ] El historial no muestra registros de otra estadía ni registros viejos sin `inquilino`.
- [ ] `/app` con sesión de un pendiente o sin estadía muestra el aviso de la SPEC 08, sin tarjetas ni historial.
- [ ] Sin cargas, el historial muestra «Todavía no cargaste mediciones.» y «Todavía no cargaste vouchers.».
- [ ] `GET /api/auth/inquilinos/me/cargas` responde 401 sin token, 403 con token de admin y 401 con una cuenta inactiva.
- [ ] El token del inquilino (con contraseña y con Google) vence a los 7 días. El del admin sigue venciendo a las 24 h.
- [ ] Un token de inquilino vencido en `/app` muestra la vista sin sesión.
- [ ] Los links viejos (`/vouchers`, `/calculator-medidor`) y `/app/medidores` y `/app/vouchers` funcionan como en la SPEC 08.
- [ ] `npm test` pasa en el backend, y la suite de tests y los e2e pasan en el frontend.
- [ ] Los dos `README.md` documentan el acceso «Inquilino», el historial y la sesión de 7 días.

## Decisiones

- **Sí:** un solo link «Inquilino» en la página pública, que lleva a `/app`. Medidores y Vouchers piden sesión desde la SPEC 08, así que la gestión empieza en la app del inquilino.
- **No:** un botón extra «Soy inquilino» en la portada. Por ahora alcanza con el menú.
- **Sí:** el historial del inquilino en `/app`, debajo de las tarjetas: las últimas 10 mediciones y los últimos 10 vouchers. Es lo primero que ve después de iniciar sesión.
- **No:** el historial completo en `/app/perfil`. Hace falta paginar, y el perfil queda para los datos de la cuenta.
- **Sí:** solo los registros de su estadía vigente, por la referencia `inquilino`. No hay forma de que vea cargas de otra persona.
- **No:** sumar los registros viejos por DNI. Un DNI mal escrito mostraría cargas de otra persona, y vincularlos es la SPEC 09.
- **Sí:** el historial sin fotos. Las fotos siguen siendo solo del admin, como decidió la SPEC 08.
- **No:** abrir las rutas de fotos al inquilino dueño. Suma permisos nuevos por algo que no se pidió.
- **Sí:** un solo endpoint con las dos listas. `/app` hace una sola llamada extra.
- **Sí:** `/app` sin sesión muestra solo registrarse e iniciar sesión. Las tarjetas llevaban igual al login.
- **No:** mostrar las tarjetas sin sesión y mandar al login al tocarlas. Ese camino sigue funcionando para los links directos.
- **Sí:** el token del inquilino vence a los 7 días fijos. Es un cambio chico, y el admin conserva sus 24 h.
- **No:** 7 días renovables con el uso. Necesita un endpoint de renovación, y se puede sumar en otra spec.
- **No:** 30 días. Un celular perdido quedaría con la sesión abierta mucho más tiempo.
- **Sí:** el número 16, porque del 07 al 15 están reservados.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un celular perdido o compartido queda con la sesión abierta hasta 7 días. | «Cerrar sesión» en «Mi perfil» borra el token. El historial no muestra fotos ni identidad completa. |
| Tests y e2e de la página pública buscan los links «Medidores» y «Vouchers». | El paso 5 los ajusta en la misma tanda. |
| Los inquilinos esperan ver sus cargas viejas y el historial aparece vacío. | El texto de historial vacío no afirma que no haya cargas viejas, y la SPEC 09 las vincula. |
| Leer el historial en cada visita a `/app` suma consultas. | Son dos consultas por índice con límite 10 y sin datos binarios. |

## Qué **no** incluye esta spec

- Vincular las mediciones y los vouchers viejos (SPEC 09).
- Ver las fotos de las propias cargas.
- El historial completo o paginado.
- Renovar la sesión con el uso.
- La sesión del admin.
- Editar o borrar cargas desde la app.

Cada una de esas, si se hace, va en su propia spec.
