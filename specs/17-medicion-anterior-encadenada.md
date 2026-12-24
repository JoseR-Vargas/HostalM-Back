# SPEC 17 — Medición anterior encadenada

> **Estado:** Implementado
> **Depende de:** SPEC 03, SPEC 08
> **Fecha:** 2026-12-23
> **Objetivo:** El inquilino carga la lectura inicial del medidor una sola vez por estadía, y desde ahí la medición anterior queda congelada en la actual de su carga previa, con una medición por mes y el consumo y el monto calculados por el backend.

## Por qué existe esta spec

Para cobrar la luz, el hostal parte de una lectura anterior y la compara con la del mes en curso. Hoy, en cada carga, el inquilino escribe **las dos** lecturas: la anterior y la actual. Nada impide que ponga una anterior más alta que la real para que el consumo dé menos.

Además, el navegador calcula el consumo y el monto, y el backend guarda lo que le llega (`src/calculos-medidor/calculos-medidor.controller.ts`). La fecha de la carga también llega desde el navegador.

Ejemplo de cómo debe funcionar:

1. El inquilino entra y carga la lectura inicial `00.00` junto con la de ese mes, `02.45`.
2. El mes siguiente la anterior ya es `02.45`, sin que pueda cambiarla. Carga `04.48`.
3. El mes siguiente la anterior es `04.48`, y así. La cadena siempre coincide.

Cubre los dos repositorios:

- **Backend** (este repo): la anterior sale de la cadena de la estadía, el límite de una medición por mes, el cálculo de consumo y monto en el servidor, y la corrección del admin.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): el formulario de medición, para el inquilino y para el admin, y el botón de corrección en `/admin/inquilinos`.

## Alcance

**Incluye:**

- **La cadena es por estadía.** La primera medición de una estadía es la inicial. El inquilino escribe la lectura inicial y la actual, y sube las dos fotos.
- **Las siguientes:** la anterior es la `medicionActual` de la última medición de la estadía. El inquilino solo escribe la actual y sube su foto. El backend ignora cualquier `medicionAnterior` o `fotoAnterior` que llegue en el body.
- **Estadía nueva o mudanza:** una estadía nueva, porque vuelve o porque se muda a otra unidad, empieza una cadena nueva con su propia lectura inicial. Si el inquilino renueva sin mudarse, sigue en la misma estadía y la cadena no cambia.
- **Una medición por mes calendario de Argentina** (`America/Argentina/Cordoba`) por estadía. Cuentan las del inquilino y las que carga el admin a su nombre. El admin no puede saltear el límite.
- **La actual no puede ser menor que la anterior.** Si es igual, se acepta con consumo 0.
- **El backend calcula todo:** el consumo (`actual − anterior`), el monto (`consumo × precio por kWh`) y la fecha de la carga. Ignora `consumoCalculado`, `montoTotal`, `precioKWH`, `fechaRegistro` y `timestamp` del body. El precio por kWh (hoy `439.26`, fijo en el front) pasa a ser una constante del backend.
- **Corrección del admin:** desde la fila de un inquilino confirmado en `/admin/inquilinos`, «Corregir lectura anterior» fija el valor que la **próxima** medición usa como anterior, con un motivo obligatorio. Las mediciones ya guardadas no cambian.
- **Formulario:**
  - Primera vez: el campo «Medición inicial» y su foto.
  - Después: la anterior como texto fijo con su fecha.
  - Si ya cargó este mes: un aviso en lugar del formulario.
  - Vale para el inquilino (`/app/medidores`) y para el admin («Cargar medición», SPEC 08).
- **El panel del admin** sigue mostrando la foto anterior de cada medición. Si una medición no tiene foto anterior propia, se muestra la foto actual de la medición previa.
- Tests del backend y del frontend, e2e de los flujos y documentación en los dos `README.md`.

**No incluye (para otras specs):**

- Las mediciones viejas sin `inquilino` (anteriores a la SPEC 08). No cuentan para la cadena; vincularlas es la SPEC 09.
- Un concepto de contrato o de renovación.
- Heredar la última lectura de la unidad cuando entra otro inquilino.
- Editar o borrar mediciones guardadas.
- Configurar el precio por kWh desde el panel, o por unidad (SPEC 12).
- Cambio de medidor o medidor que vuelve a cero.

## Modelo de datos

### `calculos_medidor` (cambia)

Campos nuevos, que guarda solo el backend:

```ts
@Prop({ type: String, enum: ['inicial', 'previa', 'correccion'], default: null })
origenAnterior: 'inicial' | 'previa' | 'correccion' | null; // null en las mediciones viejas

@Prop({ type: MongooseSchema.Types.ObjectId, ref: 'CalculoMedidor', default: null })
medicionPrevia: Types.ObjectId | null; // la medición cuya actual se usó como anterior (solo 'previa')

@Prop({ type: String, default: null })
mes: string | null; // 'AAAA-MM' en hora de Argentina; null en las mediciones viejas
```

- Índice único parcial `{ inquilino: 1, mes: 1 }`, solo donde `inquilino` y `mes` son de tipo `objectId` y `string`. Garantiza una medición por mes aun con dos cargas simultáneas.
- `fechaRegistro` y `timestamp` los pone el servidor.
- `consumoCalculado`, `montoTotal` y `precioKWH` los calcula el servidor. Consumo y monto se redondean a 2 decimales.

### `inquilinos` (cambia)

```ts
@Prop({
  type: { valor: Number, motivo: String, fecha: Date },
  default: null,
  _id: false,
})
lecturaCorregida: { valor: number; motivo: string; fecha: Date } | null;
```

La próxima medición de la estadía usa `lecturaCorregida.valor` como anterior, guarda `origenAnterior: 'correccion'` y vuelve el campo a `null` en la misma operación.

### Cómo se elige la anterior (backend)

En orden:

1. Si la estadía tiene `lecturaCorregida`: usa ese valor (`origenAnterior: 'correccion'`).
2. Si no, y la estadía tiene mediciones con `inquilino` = su id: usa la `medicionActual` de la última, ordenada por `fechaRegistro` y luego `_id`, de la más nueva a la más vieja (`origenAnterior: 'previa'`, y en `medicionPrevia` va su id).
3. Si no hay ninguna: es la inicial. Usa `medicionAnterior` del body, que pasa a ser obligatoria (`origenAnterior: 'inicial'`).

### Contrato de los endpoints

**`GET /api/calculos-medidor/anterior`** (token de inquilino, o de admin con `?inquilinoId=`). Resuelve la estadía como el `POST` de la SPEC 08 y responde:

```json
{
  "success": true,
  "data": {
    "inicial": false,
    "medicionAnterior": 2.45,
    "origen": "previa",
    "fecha": "2026-12-20T14:03:00.000Z",
    "yaCargoEsteMes": false
  }
}
```

- En la inicial: `inicial: true`, `medicionAnterior: null`, `origen: "inicial"` y `fecha: null`.
- Con una corrección: `origen: "correccion"`, y `fecha` es la de la corrección.
- Mismos errores que el `POST` de la SPEC 08: 401, 400 `Elegí el inquilino` / `Id inválido`, 404, 409 `La estadía ya terminó` / `Necesitás una unidad asignada para cargar`.

**`POST /api/calculos-medidor`** (multipart, cambia):

- Siempre exige `medicionActual` y `fotoActual`.
- En la inicial exige también `medicionAnterior` y `fotoAnterior`.
- Los campos que el backend ignora siguen aceptándose, para no romper clientes viejos.

**`PATCH /api/inquilinos/:id/lectura-anterior`** (admin), body `{ valor: number, motivo: string }`:

- `valor`: número mayor o igual a 0.
- `motivo`: texto sin espacios al principio ni al final, de 3 a 200 caracteres.
- La estadía tiene que estar vigente y confirmada.
- Responde `200` con `data: { lecturaCorregida }`.

**`GET /api/calculos-medidor/:id/foto-anterior`** (admin, cambia): si la medición no tiene foto anterior propia y tiene `medicionPrevia`, sirve la foto actual de esa medición.

Errores nuevos:

| Caso | Status | `message` |
| --- | --- | --- |
| Inicial sin `medicionAnterior` | 400 | `Ingresá la medición inicial` |
| Inicial sin `fotoAnterior` | 400 | `Subí la foto de la medición inicial` |
| Sin `fotoActual` | 400 | `Subí la foto de la medición actual` |
| Actual menor que la anterior | 400 | `La medición actual no puede ser menor que la anterior (<anterior>)` |
| Ya hay una medición de la estadía este mes | 409 | `Ya cargaste la medición de este mes` |
| Corrección con `valor` inválido | 400 | `Ingresá una lectura válida` |
| Corrección sin motivo válido | 400 | `Escribí el motivo de la corrección` |
| Corrección para un pendiente o una estadía cerrada | 409 | `Necesitás una unidad asignada para cargar` / `La estadía ya terminó` |

`<anterior>` es el valor tal como está guardado, por ejemplo `2.45`.

### Frontend

- `src/components/MedicionForm.jsx` pide `GET /api/calculos-medidor/anterior` con el mismo token e `inquilinoId` con los que envía. Muestra el estado inicial, el encadenado o el de «ya cargó».
- La vista previa del consumo sigue usando `PRICE_PER_KWH` del front. El resultado que se muestra después de guardar usa el consumo y el monto que devuelve el backend.
- `src/pages/Inquilinos.jsx`: el botón «Corregir lectura anterior» en las filas de confirmados abre un modal con «Lectura anterior» y «Motivo».

### Textos de la interfaz

| Lugar | Texto |
| --- | --- |
| Formulario, primera medición | Campo «Medición inicial *» y foto «Foto de la medición inicial *» |
| Formulario, primera medición, ayuda | «Es la lectura del medidor al empezar tu estadía. Se carga una sola vez.» |
| Formulario, siguientes | «Medición anterior: 2.45 (del 20/12/2026)» como texto, sin campo |
| Formulario, anterior corregida | «Medición anterior: 2.45 (corregida por el hostal el 20/12/2026)» |
| Formulario, campo actual | «Medición del mes actual *» y su foto (como hoy) |
| Inquilino que ya cargó este mes | «Ya cargaste la medición de este mes.» en lugar del formulario |
| Admin, inquilino que ya tiene la de este mes | «Este inquilino ya tiene la medición de este mes.» |
| Error al leer la anterior | «No se pudo cargar la medición anterior.» |
| `/admin/inquilinos`, fila de un confirmado | Botón «Corregir lectura anterior» |
| Modal de corrección | Título «Corregir lectura anterior» con «Nombre · Unidad», campos «Lectura anterior *» y «Motivo *», botón «Guardar» |
| Corrección guardada | «La próxima medición va a usar 2.45 como anterior.» |

## Plan de implementación

### Backend (este repo)

1. **Esquemas:** `origenAnterior`, `medicionPrevia` y `mes` en `CalculoMedidor`, con el índice único parcial `{ inquilino, mes }`, y `lecturaCorregida` en `Inquilino`. Tests: los tipos de los campos, los valores por defecto y el índice.
2. **Servicio de la anterior:** `anteriorDeEstadia(inquilinoId)` aplica las reglas de «Cómo se elige la anterior» y calcula `yaCargoEsteMes` con el mes de Argentina. Tests: inicial, encadenada (la última por fecha y `_id`), corrección, otra estadía que no cuenta, mediciones viejas sin `inquilino` que no cuentan, y el cambio de mes en el borde (23:30 del último día en Argentina).
3. **`POST /api/calculos-medidor`:**
   - Usa la anterior del servicio, ignora la del body y aplica las fotos obligatorias y la regla de actual ≥ anterior.
   - Calcula consumo, monto, fecha y `mes` en el servidor.
   - Consume `lecturaCorregida`.
   - Responde 409 si ya hay una medición del mes, incluido el error de clave duplicada del índice.
   - Tests: cada error de la tabla, el body con anterior, consumo y monto falsos que se ignoran, el admin que carga a nombre del inquilino con la misma regla, y la corrección que se consume una sola vez.
4. **`GET /api/calculos-medidor/anterior`:** con roles `admin` e `inquilino`, declarado antes de `GET /:id`. Tests: los dos roles, los errores de la SPEC 08 y la ruta que no choca con `/:id`.
5. **`PATCH /api/inquilinos/:id/lectura-anterior`** (admin) con su validación. Tests: 200, los dos 400, los 409, y 403 para un inquilino.
6. **`foto-anterior`** sirve la foto actual de la `medicionPrevia` cuando la medición no tiene foto anterior propia. Tests: con foto propia, con medición previa y sin ninguna (404).
7. **`README.md`:** la cadena, el límite mensual, el cálculo en el servidor, el endpoint nuevo y la corrección.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

8. **`src/lib`:** `fetchAnterior(token, inquilinoId?)` y `corregirLecturaAnterior(token, id, datos)`. El envío deja de exigir los campos que ahora calcula el backend. Tests unitarios.
9. **`MedicionForm.jsx`:** los estados inicial, encadenado, corregido, «ya cargó este mes» y error. La validación de actual ≥ anterior (igual vale, con consumo 0) y el resultado tomado de la respuesta. Tests de componente para cada estado, como inquilino y como admin.
10. **`Inquilinos.jsx`:** el botón «Corregir lectura anterior», su modal y el mensaje de éxito. Tests.
11. **e2e:**
    - La primera medición con la inicial y dos fotos.
    - La siguiente con la anterior fija y una foto.
    - La segunda del mes bloqueada.
    - La corrección del admin, que aparece en la próxima carga del inquilino.
12. **`README.md`:** el formulario nuevo y la corrección.

## Criterios de aceptación

- [ ] La primera medición de una estadía exige la lectura inicial, la actual y las dos fotos.
- [ ] En las siguientes mediciones, la anterior es la actual de la última medición de la estadía, aunque el body mande otra anterior.
- [ ] El ejemplo `00.00` → `02.45` → `04.48` queda guardado como dos mediciones: 0 → 2.45 y 2.45 → 4.48.
- [ ] Una actual menor que la anterior responde 400 `La medición actual no puede ser menor que la anterior (2.45)`. Una igual se guarda con consumo 0.
- [ ] Una segunda medición de la misma estadía en el mismo mes de Argentina responde 409 `Ya cargaste la medición de este mes`, venga del inquilino o del admin. Dos cargas simultáneas guardan solo una.
- [ ] El backend guarda el consumo, el monto (consumo × 439.26, redondeado a 2 decimales) y la fecha que calcula él, aunque el body mande otros.
- [ ] Una estadía nueva del mismo inquilino empieza con lectura inicial.
- [ ] Las mediciones de otra estadía y las viejas sin `inquilino` no cuentan para la cadena.
- [ ] La corrección del admin hace que la próxima medición use ese valor como anterior una sola vez. Las mediciones guardadas no cambian.
- [ ] `PATCH /api/inquilinos/:id/lectura-anterior` responde 403 a un inquilino, 400 sin motivo o con un valor inválido, y 409 para un pendiente o una estadía cerrada.
- [ ] `GET /api/calculos-medidor/anterior` responde el estado correcto para el inquilino y para el admin con `inquilinoId`.
- [ ] El formulario muestra «Medición inicial» la primera vez, la anterior como texto fijo con su fecha después, y el aviso cuando ya cargó este mes.
- [ ] En `/admin/inquilinos`, un confirmado tiene «Corregir lectura anterior». Un pendiente no lo tiene.
- [ ] El panel del admin muestra una foto anterior para las mediciones encadenadas: la foto actual de la medición previa.
- [ ] Las mediciones viejas se siguen listando y viendo en el panel como antes.
- [ ] `npm test` pasa en el backend, y la suite de tests y los e2e pasan en el frontend.
- [ ] Los dos `README.md` documentan la cadena, el límite mensual, el cálculo en el servidor y la corrección.

## Decisiones

- **Sí:** la lectura inicial se carga una vez por estadía. En el sistema el contrato es la estadía: si renueva sin mudarse, la cadena sigue; si vuelve o se muda, empieza otra.
- **No:** un concepto de contrato o de renovación que habilite otra lectura inicial. Abriría la misma puerta que esta spec cierra.
- **Sí:** la cadena es por estadía y cada inquilino nuevo carga su inicial. Es lo que se pidió.
- **No:** heredar la última lectura de la unidad. Es más estricto, pero agrega reglas cuando la unidad estuvo vacía o el inquilino anterior no cargó.
- **Sí:** solo el admin corrige, y lo hace fijando la anterior de la próxima carga, con un motivo obligatorio. Queda el historial completo y la corrección registrada.
- **No:** editar la última medición guardada. Se perdería el valor original.
- **Sí:** la actual menor que la anterior se rechaza, y la igual se acepta con consumo 0. Un mes sin consumo es válido.
- **No:** aceptar una actual menor con un aviso. El cambio de medidor queda para otra spec.
- **Sí:** el backend calcula el consumo, el monto y la fecha. Si los calculara el navegador, se podría burlar la regla igual.
- **Sí:** el precio por kWh pasa a una constante del backend (`439.26`). La vista previa del front usa la misma cifra, y el monto que vale es el del backend.
- **Sí:** una medición por mes calendario de Argentina, que también vale para el admin. La cadena tiene un solo eslabón por mes.
- **Sí:** un índice único por estadía y mes. Una consulta previa sola no frena dos cargas simultáneas.
- **Sí:** en la primera carga se piden dos fotos, y después solo la actual. La evidencia de la anterior es la foto actual de la carga previa, y el panel la muestra.
- **No:** pedir siempre las dos fotos. La foto de un número que no se puede cambiar no aporta.
- **Sí:** las mediciones viejas sin `inquilino` no cuentan para la cadena. Vincularlas es la SPEC 09.
- **Sí:** la anterior se muestra como texto fijo con su fecha, no como un campo bloqueado.
- **Sí:** el número 17, el siguiente libre después del 16.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un inquilino que ya cargó desde la SPEC 08 sigue la cadena desde su última medición, que pudo tener una anterior inventada. | La cadena hacia adelante queda fija desde ahí, y el admin puede corregir la anterior de la próxima carga. |
| Un inquilino que ya cargó este mes no puede volver a cargar hasta el mes siguiente. | El aviso lo explica. Si la carga quedó mal, el admin corrige la anterior de la próxima. |
| El precio queda duplicado en el front (vista previa) y en el backend (monto real). | El monto guardado y el que se muestra después de guardar salen del backend. Hacer el precio configurable va en otra spec. |
| El índice único no se crea si ya hay duplicados de `{ inquilino, mes }`. | Las mediciones de antes de esta spec tienen `mes: null` y quedan fuera del índice parcial. |
| El borde del mes depende de la zona horaria. | El backend calcula `mes` con `America/Argentina/Cordoba`, y hay un test del borde. |
| Clientes viejos que mandan consumo, monto y precio. | Esos campos se siguen aceptando y se ignoran. |

## Qué **no** incluye esta spec

- Vincular las mediciones viejas (SPEC 09).
- Contratos o renovaciones.
- Heredar la lectura de la unidad.
- Editar o borrar mediciones.
- El precio por kWh configurable (SPEC 12).
- Cambio de medidor.

Cada una de esas, si se hace, va en su propia spec.
