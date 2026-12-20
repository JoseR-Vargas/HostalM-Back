# SPEC 03 — Inquilinos y precarga de comprobantes

> **Estado:** Aprobado
> **Depende de:** SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** El admin carga el inquilino de cada habitación o apartamento desde `/sedes`, y en Alquiler y Servicios elige cliente o propiedad en un buscador que completa cliente, propiedad y correos.

## Por qué existe esta spec

Con la SPEC 02 el admin ya carga sedes y unidades, pero las unidades no tienen inquilino. Además, en `/comprobante-pago` (Alquiler) y `/comprobante-servicios` (Servicios), «Cliente», «Propiedad» y los correos se siguen escribiendo a mano cada vez.

Esta spec junta dos partes que en la SPEC 02 figuraban por separado:

- **Registro de inquilinos** (la SPEC 03 planificada): cargar, editar y liberar el inquilino de cada unidad, con historial.
- **Precarga en Alquiler y Servicios** (parte de la SPEC 04 planificada): «Cliente» y «Propiedad» pasan a ser buscadores que completan el formulario.

Medidor y Calcular Pago quedan para una spec siguiente. La SPEC 05 (la carga que hace el inquilino, con validación por DNI) no cambia.

Esta spec cubre los dos repositorios:

- **Backend** (este repo): la colección `inquilinos`, sus endpoints con JWT, y el inquilino vigente de cada unidad dentro de `GET /api/sedes`.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): los botones y modales en `/sedes`, un componente de buscador, y su uso en Alquiler y Servicios.

## Alcance

**Incluye:**

- Colección nueva `inquilinos`, con un registro por estadía: nombre, apellido, DNI, correo, segundo correo opcional, unidad, fecha de entrada y fecha de salida.
- Una unidad tiene a lo sumo un inquilino vigente, que es el que no tiene fecha de salida.
- El DNI no se puede repetir entre inquilinos vigentes. En el historial sí puede repetirse: si alguien se va y vuelve, se carga una estadía nueva.
- En `/sedes`, cada unidad muestra a su inquilino vigente («Nombre Apellido · DNI …») o «Disponible», con estos botones:
  - «Cargar inquilino»: solo en unidades activas de sedes activas y sin inquilino. Abre un modal.
  - «Editar inquilino»: abre el mismo modal con los datos cargados.
  - «Liberar»: abre un modal con la fecha de salida (hoy por defecto). Cierra la estadía y la unidad vuelve a quedar disponible.
- La fecha de entrada es editable y por defecto es hoy, así se puede cargar a quienes ya viven ahí.
- No se puede desactivar una unidad ocupada, ni una sede que tenga unidades ocupadas: hay que liberarlas antes.
- En Alquiler y Servicios, «Cliente» y «Propiedad» son buscadores (combobox) que siguen aceptando texto escrito a mano:
  - «Cliente» lista los inquilinos vigentes y busca por nombre, apellido o DNI. Al elegir uno, completa «Cliente», «Propiedad», «Correo destinatario» y «Correo destinatario 2 (opcional)».
  - «Propiedad» lista las unidades activas de sedes activas y busca por dirección o unidad. Al elegir una ocupada, completa lo mismo que «Cliente». Al elegir una libre, completa solo «Propiedad».
  - Todo lo que se completa sigue siendo editable.
- Tests del backend y del frontend, con un e2e de cada flujo, y documentación de los endpoints en el `README.md`.

**Fuera de alcance (para specs futuras):**

- Precarga en Medidor (`/dashboard-calculator`) y en Calcular Pago (`/calcular-pago`).
- Una página «Inquilinos» con lista, filtros o historial de estadías anteriores. El historial se guarda, pero esta spec no lo muestra.
- Más de un inquilino por unidad.
- Mudar a un inquilino a otra unidad en un solo paso. Se hace liberando la unidad y cargándolo en la nueva.
- Teléfono u otros datos del inquilino.
- Que el inquilino cargue sus propios datos o elija su unidad (SPEC 05).
- Vincular los vouchers y las mediciones existentes con los inquilinos nuevos.
- Borrar inquilinos.

## Modelo de datos

### `inquilinos`

```ts
// src/inquilinos/schemas/inquilino.schema.ts (shape)
@Schema({ timestamps: true, collection: 'inquilinos' })
export class Inquilino {
  @Prop({ required: true, trim: true })
  nombre: string;

  @Prop({ required: true, trim: true })
  apellido: string;

  @Prop({ required: true, trim: true })
  dni: string; // as typed: "12.345.678"

  @Prop({ required: true })
  dniNormalizado: string; // dni without dots, spaces or dashes, upper-cased: "12345678"

  @Prop({ required: true, trim: true, lowercase: true })
  email: string;

  @Prop({ trim: true, lowercase: true })
  email2?: string;

  @Prop({ type: Types.ObjectId, ref: 'Unidad', required: true, index: true })
  unidad: Types.ObjectId;

  @Prop({ required: true })
  fechaEntrada: Date;

  @Prop({ type: Date, default: null })
  fechaSalida: Date | null; // null while the stay is current
}

// One current tenant per unit, and one current stay per DNI.
InquilinoSchema.index(
  { unidad: 1 },
  { unique: true, partialFilterExpression: { fechaSalida: null } },
);
InquilinoSchema.index(
  { dniNormalizado: 1 },
  { unique: true, partialFilterExpression: { fechaSalida: null } },
);
```

Reglas:

- `nombre` y `apellido` son obligatorios, con un máximo de 100 caracteres. `dni` es obligatorio, con un máximo de 20 caracteres, y su forma normalizada no puede quedar vacía.
- `email` es obligatorio y tiene que ser un correo válido. `email2` es opcional; si viene, también tiene que ser válido y distinto de `email` (sin distinguir mayúsculas).
- `fechaEntrada` es una fecha `YYYY-MM-DD`. Si no viene, es hoy. `fechaSalida` no puede ser anterior a `fechaEntrada`.
- Solo se editan las estadías vigentes. Una estadía cerrada no cambia.
- Un `PATCH` con un campo en `null` responde 400, igual que en la SPEC 02.

### Cambios en el contrato de la SPEC 02

- `GET /api/sedes` agrega a cada unidad el campo `inquilino`: el inquilino vigente (`{ _id, nombre, apellido, dni, email, email2, fechaEntrada }`) o `null`. Es un campo nuevo; los existentes no cambian.
- `PATCH /api/unidades/:id` con `activa: false` responde 409 `La unidad tiene un inquilino; liberala antes de desactivarla` si la unidad está ocupada.
- `PATCH /api/sedes/:id` con `activa: false` responde 409 `La sede tiene unidades ocupadas; liberalas antes de desactivarla` si alguna de sus unidades está ocupada.

### Contrato de los endpoints nuevos

Todos requieren `Authorization: Bearer <access_token>` y responden con `{ success, message, data }`.

| Método y ruta                         | Body                                                              | Éxito                                 |
| ------------------------------------- | ----------------------------------------------------------------- | ------------------------------------- |
| `POST /api/unidades/:id/inquilino`    | `{ nombre, apellido, dni, email, email2?, fechaEntrada? }`        | 201. El inquilino creado.             |
| `PATCH /api/inquilinos/:id`           | `{ nombre?, apellido?, dni?, email?, email2?, fechaEntrada? }`    | 200. El inquilino actualizado.        |
| `POST /api/inquilinos/:id/liberar`    | `{ fechaSalida? }` (por defecto, hoy)                             | 200. La estadía cerrada.              |

Para quitar el segundo correo, `PATCH` acepta `email2: ''`.

Errores:

| Caso                                                              | Status | `message`                                                  |
| ----------------------------------------------------------------- | ------ | ---------------------------------------------------------- |
| Sin token o token inválido                                        | 401    | Respuesta estándar de Nest.                                |
| Campos inválidos, `null`, id con formato inválido, `email2` igual a `email`, `fechaSalida` anterior a `fechaEntrada` | 400 | Respuesta estándar de `ValidationPipe` o el motivo. |
| La unidad o el inquilino no existe                                | 404    | `Unidad no encontrada` / `Inquilino no encontrado`         |
| La unidad ya tiene un inquilino vigente                           | 409    | `La unidad ya tiene un inquilino`                          |
| Ya hay un inquilino vigente con ese DNI                           | 409    | `Ya hay un inquilino vigente con ese DNI`                  |
| La unidad o su sede está inactiva                                 | 409    | `La unidad está inactiva` / `La sede está inactiva`        |
| Editar o liberar una estadía cerrada                              | 409    | `La estadía ya terminó`                                    |

### Frontend

```js
// src/lib/inquilinos.js (shape)
export function inquilinoLabel({ nombre, apellido }) {} // "Jennifer Martínez"
export function propiedadLabel(sede, unidad) {} // "Humberto Primo 3070 Habitación 4" = `${sede.direccion} ${unidadLabel(unidad)}`
export function validateInquilino(values) {} // { nombre?, apellido?, dni?, email?, email2?, fechaEntrada? }
export async function createInquilino(token, unidadId, body) {}
export async function updateInquilino(token, id, body) {}
export async function liberarInquilino(token, id, { fechaSalida }) {}

/** Options of the receipt comboboxes, built from GET /api/sedes (active units of active sedes). */
export function buildReceiptOptions(sedes) {}
// => {
//   clientes:   [{ value, label: 'Jennifer Martínez · DNI 12345678', search, fill }],
//   propiedades:[{ value, label: 'Humberto Primo 3070 Habitación 4', search, fill }],
// }
// fill (occupied unit or tenant): { cliente, propiedad, email1: email, email2: email2 ?? '' }
// fill (free unit):               { propiedad }
```

- `src/components/ComboboxField.jsx`: un input de texto con lista desplegable filtrada (patrón ARIA combobox), con el mismo `label` y manejo de errores que `Field`. Escribir cambia el valor del campo como hoy. Elegir una opción llama a `onSelect(option)`.
- Al elegir una opción, `fill` reemplaza los campos que trae, incluidos los dos correos (`email2` queda vacío si el inquilino no tiene segundo correo).
- Si `GET /api/sedes` falla, los buscadores quedan sin opciones, se muestra «No se pudieron cargar los inquilinos; podés completar los datos a mano» y el formulario funciona igual que hoy.

## Plan de implementación

### Backend (este repo)

1. Crear `src/inquilinos/schemas/inquilino.schema.ts` con los dos índices únicos parciales, y `src/inquilinos/inquilinos.module.ts` registrado en `AppModule`. Exporta el servicio para `SedesModule`. Tests del schema (índices) y del módulo.
2. Crear `src/inquilinos/dto/inquilino.dto.ts` (create, update con la regla de `null` de la SPEC 02, y liberar) y `src/inquilinos/inquilinos.service.ts` con `crear(unidadId, dto)`: comprueba que la unidad exista y esté activa y que su sede esté activa, normaliza el DNI, valida los correos y traduce el error `11000` al 409 de unidad o de DNI. Tests unitarios.
3. Agregar al servicio `actualizar(id, dto)` y `liberar(id, dto)`: solo estadías vigentes, y `fechaSalida` posterior o igual a `fechaEntrada`. Tests unitarios.
4. Crear los controladores con `@UseGuards(JwtAuthGuard)` y `ParseObjectIdPipe`: `POST /api/unidades/:id/inquilino`, `PATCH /api/inquilinos/:id` y `POST /api/inquilinos/:id/liberar`. Tests de controlador para 200, 201, 400, 401, 404 y 409.
5. En `SedesService`: `listar()` agrega `inquilino` a cada unidad, y desactivar una unidad o sede ocupada responde 409. Tests nuevos, con los tests existentes de la SPEC 02 en verde.
6. Documentar los endpoints nuevos y los cambios de contrato en el `README.md`.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

7. Crear `src/lib/inquilinos.js` con las etiquetas, las validaciones, las llamadas a la API y `buildReceiptOptions`. Tests.
8. En `src/pages/Sedes.jsx`: el inquilino o «Disponible» en cada unidad, los botones «Cargar inquilino», «Editar inquilino» y «Liberar», el modal del inquilino (nombre, apellido, DNI, correo, segundo correo opcional, fecha de entrada) y el modal de liberar (fecha de salida). Tests de la página.
9. Crear `src/components/ComboboxField.jsx` (teclado: flechas, Enter y Escape; filtro sin distinguir mayúsculas ni tildes). Tests del componente.
10. En `ReceiptIdentityFields` (`src/components/ReceiptFields.jsx`), «Cliente» y «Propiedad» pasan a ser `ComboboxField`. `ComprobantePago.jsx` y `ComprobanteServicios.jsx` cargan `GET /api/sedes`, arman las opciones y aplican `fill` al elegir. Tests de las dos páginas, con los tests existentes en verde.
11. E2E con la API mockeada: cargar, editar y liberar un inquilino en `/sedes`, y en Alquiler y Servicios elegir por cliente, por propiedad ocupada y por propiedad libre, y escribir a mano.

## Criterios de aceptación

- [ ] Los tres endpoints nuevos responden 401 sin token.
- [ ] `POST /api/unidades/:id/inquilino` con datos válidos responde 201, y `GET /api/sedes` muestra ese inquilino en la unidad.
- [ ] Sin `fechaEntrada`, la estadía queda con la fecha de hoy.
- [ ] Cargar un segundo inquilino en una unidad ocupada responde 409 `La unidad ya tiene un inquilino`.
- [ ] Cargar «12.345.678» cuando hay un inquilino vigente con DNI «12345678» responde 409 `Ya hay un inquilino vigente con ese DNI`.
- [ ] Después de liberar una unidad, se puede volver a cargar a la misma persona (el mismo DNI) en esa u otra unidad.
- [ ] Cargar un inquilino en una unidad inactiva, o en una sede inactiva, responde 409.
- [ ] Un correo inválido, `email2` igual a `email` o un campo en `null` responden 400.
- [ ] `POST /api/inquilinos/:id/liberar` cierra la estadía con la fecha indicada (hoy por defecto) y la unidad vuelve a `inquilino: null`.
- [ ] Una `fechaSalida` anterior a `fechaEntrada` responde 400. Editar o liberar una estadía cerrada responde 409 `La estadía ya terminó`.
- [ ] Desactivar una unidad ocupada, o una sede con unidades ocupadas, responde 409, y sin inquilinos sigue funcionando como en la SPEC 02.
- [ ] En `/sedes`, cada unidad muestra «Nombre Apellido · DNI …» o «Disponible».
- [ ] «Cargar inquilino» abre un modal que valida los campos, guarda, y muestra al inquilino en la unidad.
- [ ] «Editar inquilino» abre el modal con los datos actuales y guarda los cambios.
- [ ] «Liberar» pide la fecha de salida (hoy por defecto) y deja la unidad «Disponible».
- [ ] En Alquiler y en Servicios, escribir «mart» o un DNI en «Cliente» filtra los inquilinos vigentes. Elegir uno completa cliente, propiedad (por ejemplo «Humberto Primo 3070 Habitación 4»), correo y segundo correo.
- [ ] Elegir en «Propiedad» una unidad ocupada completa lo mismo. Elegir una libre completa solo «Propiedad».
- [ ] Los campos completados se pueden editar, y escribir a mano sin elegir sigue generando el comprobante como hoy.
- [ ] Si `GET /api/sedes` falla, se muestra el aviso y el comprobante se puede generar a mano.
- [ ] `npm test` pasa en el backend, y la suite de tests y los e2e pasan en el frontend.
- [ ] El `README.md` del backend documenta los endpoints nuevos y los cambios de contrato.

## Decisiones

- **Sí:** una sola spec para el registro de inquilinos y la precarga en Alquiler y Servicios, porque la precarga no tiene sentido sin el registro.
- **No:** Medidor y Calcular Pago en esta spec. Quedan para otra.
- **Sí:** nombre, apellido, DNI, correo y un segundo correo opcional, que llenan los dos correos del comprobante.
- **No:** teléfono.
- **Sí:** un solo inquilino vigente por unidad. Elegir la propiedad trae a su inquilino sin ambigüedad.
- **Sí:** liberar guarda el historial: la estadía queda con su fecha de salida.
- **No:** borrar al liberar.
- **Sí:** un registro por estadía. El DNI es único entre inquilinos vigentes, garantizado con índices únicos parciales de Mongo.
- **No:** un registro por persona con una lista de estadías. Es más completo, pero más complejo para lo que se necesita hoy.
- **Sí:** el DNI se compara sin puntos, espacios ni guiones, así «12.345.678» y «12345678» son el mismo DNI. Se guarda tal como se escribió.
- **Sí:** fecha de entrada editable, hoy por defecto. La fecha de salida es la de liberar, también hoy por defecto.
- **Sí:** el inquilino se ve y se administra en cada unidad de `/sedes`, y la búsqueda por nombre o DNI está en los buscadores de los comprobantes.
- **No:** una página «Inquilinos» con historial. Queda para otra spec.
- **Sí:** «Propiedad» ofrece todas las unidades activas de sedes activas. Una ocupada completa también cliente y correos; una libre, solo la propiedad.
- **Sí:** no se puede desactivar una unidad ocupada ni una sede con unidades ocupadas. Así ningún inquilino vigente queda fuera de los buscadores.
- **Sí:** los buscadores aceptan texto escrito a mano, para comprobantes de alguien que no está registrado.
- **Sí:** «Cliente» se completa con «Nombre Apellido» y «Propiedad» con «Dirección Unidad» (por ejemplo «Humberto Primo 3070 Habitación 4»), igual que se escribe hoy a mano.
- **Sí:** un componente propio `ComboboxField`, sin dependencias nuevas. `SelectField` (Preline) no permite escribir texto libre.
- **Sí:** los buscadores usan el `GET /api/sedes` existente, sin un endpoint de búsqueda aparte. El volumen de un hostal entra cómodo en una sola respuesta.
- **Sí:** elegir una opción reemplaza los dos correos, así no quedan los correos del inquilino anterior.

## Riesgos

| Riesgo                                                                 | Mitigación                                                                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Los PR de la SPEC 02 (#6 en el backend, #23 en el frontend) todavía no se mergearon. | Las ramas de esta spec salen de las de la SPEC 02. Si esos PR cambian, esta se rebasa sobre ellos.            |
| Dos cargas simultáneas en la misma unidad, o con el mismo DNI.         | Índices únicos parciales en Mongo. El error `11000` se traduce en el 409 que corresponde.                     |
| El buscador cambia campos que hoy tienen tests y e2e (`#cliente`, `#propiedad`). | El input sigue teniendo los mismos `id` y acepta texto libre, así los tests y e2e existentes siguen valiendo. |
| Un inquilino se carga en la unidad equivocada.                         | «Liberar» y volver a cargar. Mudar en un solo paso queda fuera de alcance.                                    |
| Los inquilinos actuales todavía no están cargados.                     | La fecha de entrada editable permite cargarlos con su fecha real. Mientras tanto, los comprobantes se escriben a mano. |
| `GET /api/sedes` tarda o falla en el cold start de Vercel.             | Los buscadores quedan vacíos con un aviso, y el formulario funciona a mano.                                   |

## Qué **no** incluye esta spec

- Precarga en Medidor y en Calcular Pago.
- Página de inquilinos e historial visible.
- Varios inquilinos por unidad, y mudanzas en un solo paso.
- Teléfono y otros datos.
- La carga que hace el inquilino (SPEC 05).
- Vincular vouchers y mediciones existentes.

Cada uno de estos puntos, si se hace, va en su propia spec.
