# SPEC 02 — Sedes y unidades

> **Estado:** Aprobado
> **Depende de:** SPEC 01 (reutiliza su `JwtAuthGuard`) y el merge del PR de frontend `fix/admin-navbar-all-links`
> **Fecha:** 2026-12-19
> **Objetivo:** El admin crea y administra sedes (nombre del negocio y dirección) y, dentro de cada una, habitaciones y apartamentos que puede editar, desactivar y reactivar.

## Por qué existe esta spec

El panel de admin va a crecer: cada inquilino va a quedar registrado con su unidad, su sede y la dirección, y los comprobantes y las cargas del inquilino se van a precargar a partir de ese registro. Hoy no hay ningún catálogo de lugares: `vouchers.hab`, `contadores.habitacion` y `calculos_medidor.habitacion` son strings libres que escribe quien carga el dato.

Esta es la primera de cuatro specs encadenadas:

- **SPEC 02 (esta):** sedes y unidades.
- **SPEC 03:** registro de inquilinos (nombre, apellido, DNI, correo y unidad), alta de los que ya viven ahí, búsqueda por nombre o DNI, y liberación de la unidad al terminar la estadía.
- **SPEC 04:** precarga del inquilino en Alquiler, Servicios y Medidor.
- **SPEC 05:** el inquilino elige su unidad al cargar el voucher o la medición de luz, y el sistema comprueba que su DNI corresponda a esa unidad.

Hostal Mayelewoo es la sede principal. Se pueden sumar otras direcciones u otros negocios, cada uno con sus propias habitaciones y apartamentos. Todo eso lo crea el admin.

Esta spec cubre los dos repositorios:

- **Backend** (este repo): el módulo nuevo `src/sedes/`, con dos colecciones y sus endpoints protegidos con JWT.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): la página de admin `/sedes` y su link en el navbar.

## Alcance

**Incluye:**

- Colecciones nuevas `sedes` y `unidades` en MongoDB.
- Crear una sede con nombre y dirección. Editar el nombre y la dirección. Desactivarla y reactivarla.
- Crear una unidad dentro de una sede, con tipo (`habitacion` o `apartamento`) e identificador libre («3», «2A», «2B»). Editar el tipo y el identificador. Desactivarla y reactivarla.
- Mostrar cada unidad como «Habitación 3» o «Apartamento 2A».
- Impedir que se repita la misma unidad (mismo tipo e identificador) dentro de una sede. Sí se puede repetir en sedes distintas.
- Crear la sede principal «Hostal Mayelewoo» al arrancar el backend si todavía no existe.
- Proteger todos los endpoints nuevos con el `JwtAuthGuard` existente.
- En el frontend: la página protegida `/sedes` y el link «Sedes» en `ADMIN_LINKS`.
- Tests del backend (servicio, controlador y seed) y del frontend (librería y página).
- Documentar los endpoints y la variable de entorno nueva en el `README.md` del backend.

**Fuera de alcance (para specs futuras):**

- Inquilinos, asignar una unidad a un inquilino, y estados «ocupada» o «disponible». La liberación de la unidad va en la SPEC 03.
- Precargar datos en los comprobantes (SPEC 04).
- Selección de unidad y validación por DNI en las cargas del inquilino (SPEC 05).
- Número de medidor de luz por unidad. Hoy los medidores no están identificados; el inquilino solo carga el número de medición.
- Precio de alquiler, capacidad u otros datos de la unidad.
- Jerarquía de unidades (habitaciones dentro de un apartamento).
- Borrado definitivo de sedes o unidades.
- Migrar o vincular los strings `hab` y `habitacion` de los registros existentes con las unidades nuevas.
- Endpoints públicos de sedes o unidades. La SPEC 05 decide qué expone al inquilino.
- Login de inquilinos.

## Modelo de datos

### `sedes`

```ts
// src/sedes/schemas/sede.schema.ts (shape)
@Schema({ timestamps: true, collection: 'sedes' })
export class Sede {
  @Prop({ required: true, trim: true })
  nombre: string; // unique, case-insensitive (see nombreNormalizado)

  @Prop({ required: true, trim: true, unique: true })
  nombreNormalizado: string; // nombre.trim().toLowerCase(), set by the service

  @Prop({ required: true, trim: true })
  direccion: string;

  @Prop({ default: false })
  principal: boolean; // true only for the seeded Hostal Mayelewoo

  @Prop({ default: true })
  activa: boolean;
}
```

### `unidades`

```ts
// src/sedes/schemas/unidad.schema.ts (shape)
export const TIPOS_UNIDAD = ['habitacion', 'apartamento'] as const;
export type TipoUnidad = (typeof TIPOS_UNIDAD)[number];

@Schema({ timestamps: true, collection: 'unidades' })
export class Unidad {
  @Prop({ type: Types.ObjectId, ref: 'Sede', required: true, index: true })
  sede: Types.ObjectId;

  @Prop({ required: true, enum: TIPOS_UNIDAD })
  tipo: TipoUnidad;

  @Prop({ required: true, trim: true })
  identificador: string; // as typed by the admin: "3", "2A"

  @Prop({ required: true })
  identificadorNormalizado: string; // identificador.trim().toUpperCase(), set by the service

  @Prop({ default: true })
  activa: boolean;
}

UnidadSchema.index({ sede: 1, tipo: 1, identificadorNormalizado: 1 }, { unique: true });
```

Reglas:

- `nombre`, `direccion` e `identificador` no pueden quedar vacíos después de `trim`. Máximo 100 caracteres para `nombre` e `identificador` y 200 para `direccion`.
- «2a» y «2A» son la misma unidad. Una unidad inactiva sigue ocupando su combinación de tipo e identificador; para volver a usarla, el admin la reactiva.
- No se pueden crear unidades en una sede inactiva. Desactivar una sede no cambia el estado de sus unidades.
- Etiqueta visible: `habitacion` → `Habitación {identificador}`, `apartamento` → `Apartamento {identificador}`.

### Seed de la sede principal

Al arrancar el backend (`AppModule.onModuleInit`, igual que `createInitialUser`): si no existe ninguna sede con `principal: true`, se crea `{ nombre: 'Hostal Mayelewoo', direccion: SEDE_PRINCIPAL_DIRECCION, principal: true, activa: true }`. Si la variable no está, la dirección queda como `Dirección pendiente` y el admin la edita desde `/sedes`. El seed no crea unidades. Es idempotente: si el admin renombra la sede principal, no se crea otra.

```env
# Opcional
SEDE_PRINCIPAL_DIRECCION="Calle Ejemplo 123, Ciudad"
```

### Contrato de los endpoints

Todos requieren `Authorization: Bearer <access_token>` y responden con el formato existente `{ success, message, data }`.

| Método y ruta                      | Body                                        | Éxito                                                       |
| ---------------------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| `GET /api/sedes`                   | —                                           | 200. Todas las sedes (activas e inactivas), cada una con `unidades` ordenadas por tipo e identificador. La principal va primero; las demás, por nombre. |
| `POST /api/sedes`                  | `{ nombre, direccion }`                     | 201. La sede creada.                                        |
| `PATCH /api/sedes/:id`             | `{ nombre?, direccion?, activa? }`          | 200. La sede actualizada.                                   |
| `POST /api/sedes/:id/unidades`     | `{ tipo, identificador }`                   | 201. La unidad creada.                                      |
| `PATCH /api/unidades/:id`          | `{ tipo?, identificador?, activa? }`        | 200. La unidad actualizada.                                 |

Errores:

| Caso                                                         | Status | `message`                                         |
| ------------------------------------------------------------ | ------ | ------------------------------------------------- |
| Sin token o token inválido                                   | 401    | Respuesta estándar de Nest.                       |
| Campos faltantes, vacíos, demasiado largos o `tipo` inválido; `:id` que no es un ObjectId | 400 | Respuesta estándar de `ValidationPipe` o el motivo. |
| La sede o la unidad no existe                                | 404    | `Sede no encontrada` / `Unidad no encontrada`     |
| Ya existe una sede con ese nombre                            | 409    | `Ya existe una sede con ese nombre`               |
| Ya existe esa unidad en la sede                              | 409    | `Ya existe {etiqueta} en esta sede`               |
| Se intenta crear una unidad en una sede inactiva             | 409    | `La sede está inactiva`                           |

```ts
// src/sedes/dto (shape)
export class CreateSedeDto { nombre: string; direccion: string; }
export class UpdateSedeDto { nombre?: string; direccion?: string; activa?: boolean; }
export class CreateUnidadDto { tipo: TipoUnidad; identificador: string; }
export class UpdateUnidadDto { tipo?: TipoUnidad; identificador?: string; activa?: boolean; }
```

### Frontend

```js
// src/lib/sedes.js (shape)
export const TIPOS_UNIDAD = [
  { value: 'habitacion', label: 'Habitación' },
  { value: 'apartamento', label: 'Apartamento' },
];
export function unidadLabel({ tipo, identificador }) {} // "Habitación 3"
export function validateSede({ nombre, direccion }) {} // { nombre?: string, direccion?: string }
export function validateUnidad({ tipo, identificador }) {}
export async function fetchSedes(token) {}
export async function createSede(token, body) {}
export async function updateSede(token, id, body) {}
export async function createUnidad(token, sedeId, body) {}
export async function updateUnidad(token, id, body) {}
```

## Plan de implementación

### Backend (este repo)

1. Crear `src/sedes/schemas/sede.schema.ts` y `src/sedes/schemas/unidad.schema.ts` con los índices únicos, y `src/sedes/sedes.module.ts` registrado en `AppModule`, con `AuthModule` importado y `JwtAuthGuard` como provider, igual que `ComprobantesModule`. Test del módulo.
2. Crear `src/sedes/sedes.service.ts` con `listar`, `crearSede` y `actualizarSede`: normaliza el nombre y traduce el error de clave duplicada de Mongo (`11000`) en `ConflictException`. Tests unitarios: orden de la lista, nombre duplicado sin importar mayúsculas, sede inexistente.
3. Agregar al servicio `crearUnidad` y `actualizarUnidad`: normaliza el identificador, rechaza las sedes inactivas y responde 409 ante duplicados (también al editar). Tests unitarios.
4. Agregar `asegurarSedePrincipal()` al servicio y llamarlo desde `AppModule.onModuleInit`. Tests: crea la sede cuando no existe, no duplica, usa `SEDE_PRINCIPAL_DIRECCION` o `Dirección pendiente`.
5. Crear los DTOs en `src/sedes/dto/` y los controladores con `@UseGuards(JwtAuthGuard)`: `sedes.controller.ts` (`/api/sedes`) y `unidades.controller.ts` (`/api/unidades`). Tests de controlador para 200, 201, 400, 401, 404 y 409.
6. Documentar los endpoints y `SEDE_PRINCIPAL_DIRECCION` en el `README.md`.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

Se trabaja en una rama creada a partir de `fix/admin-navbar-all-links` (o de la rama principal, si ese PR ya se mergeó).

7. Crear `src/lib/sedes.js` con las etiquetas, las validaciones y las llamadas a la API usando `apiFetch` y `getApiBase`. Tests con `fetch` mockeado para éxito, 401 y 409.
8. Crear `src/pages/Sedes.jsx` con `AdminHeader`:
   - una tarjeta por sede con nombre, dirección, la marca «Principal» o «Inactiva», y sus unidades;
   - el botón «Nueva sede» y, en cada sede activa, «Nueva unidad», ambos con formularios en `Modal`;
   - «Editar» y «Desactivar» o «Reactivar» en cada sede y en cada unidad;
   - el interruptor «Mostrar inactivas», apagado por defecto;
   - el mensaje del backend en los errores 409.

   Tests de la página.
9. Agregar `/sedes` como ruta protegida en `src/app/routes.jsx`, y `{ to: '/sedes', label: 'Sedes' }` al final de `ADMIN_LINKS`. Actualizar los tests de rutas y del navbar.

## Criterios de aceptación

- [ ] Cualquier endpoint de `/api/sedes` o `/api/unidades` responde 401 sin token.
- [ ] Al arrancar el backend con la base vacía se crea una sola sede «Hostal Mayelewoo» con `principal: true`. Al arrancar de nuevo, no se crea otra.
- [ ] Sin `SEDE_PRINCIPAL_DIRECCION`, la sede principal queda con la dirección `Dirección pendiente`.
- [ ] `POST /api/sedes` con nombre y dirección responde 201. Si falta alguno de los dos, responde 400.
- [ ] Crear «hostal mayelewoo» cuando ya existe «Hostal Mayelewoo» responde 409 `Ya existe una sede con ese nombre`.
- [ ] `POST /api/sedes/:id/unidades` con `tipo=habitacion` e `identificador=3` responde 201.
- [ ] Crear `apartamento` «2a» cuando ya existe «2A» en la misma sede responde 409 `Ya existe Apartamento 2A en esta sede`.
- [ ] Crear «Habitación 3» en dos sedes distintas funciona.
- [ ] Crear una unidad en una sede inactiva responde 409 `La sede está inactiva`.
- [ ] `tipo` distinto de `habitacion` o `apartamento` responde 400.
- [ ] `PATCH` con `activa: false` y luego con `activa: true` desactiva y reactiva la sede o la unidad, sin borrar nada.
- [ ] `GET /api/sedes` devuelve la sede principal primero y cada sede con sus unidades, incluidas las inactivas.
- [ ] Un id inexistente responde 404 y un id con formato inválido responde 400.
- [ ] Los endpoints existentes (`auth`, `vouchers`, `contadores`, `calculos-medidor`, `comprobantes`) no cambian.
- [ ] El navbar de admin muestra «Sedes» en todas las páginas de admin, y `/sedes` sin sesión redirige al login.
- [ ] En `/sedes` el admin crea, edita, desactiva y reactiva sedes y unidades, y las unidades se ven como «Habitación 3» o «Apartamento 2A».
- [ ] Con «Mostrar inactivas» apagado no se ven las sedes ni las unidades inactivas; al encenderlo, sí.
- [ ] `npm test` pasa en el backend y la suite de tests pasa en el frontend.
- [ ] El `README.md` del backend documenta los endpoints nuevos y `SEDE_PRINCIPAL_DIRECCION`.

## Decisiones

- **Sí:** el arreglo del navbar no lleva spec. Ya está hecho en el frontend (commit `7830821`, rama `fix/admin-navbar-all-links`); solo falta mergearlo.
- **Sí:** dividir la visión en cuatro specs (02 a 05), porque toca sedes, unidades, inquilinos, comprobantes y la carga del inquilino.
- **Sí:** los inquilinos no inician sesión. Se los identifica por DNI (SPEC 03 y 05).
- **Sí:** las unidades forman una lista plana. Cada una pertenece a una sede y es habitación o apartamento.
- **No:** jerarquía de habitaciones dentro de un apartamento.
- **Sí:** desactivar en lugar de borrar, para conservar el historial de los vouchers y las mediciones.
- **No:** borrado definitivo.
- **Sí:** el estado de la unidad en esta spec es solo `activa` o `inactiva`. «Ocupada», «disponible» y liberar la unidad se derivan de los inquilinos, en la SPEC 03.
- **Sí:** tipo más identificador libre, para cubrir «Habitación 3», «Apartamento 2A» y «Apartamento 2B» sin una lista cerrada.
- **No:** número de medidor por unidad. Hoy los medidores no están identificados.
- **Sí:** el identificador no distingue mayúsculas, y la unicidad se garantiza con un índice único de Mongo, no solo con una consulta previa.
- **Sí:** el admin puede editar sedes y unidades, así un error de tipeo no obliga a desactivar y crear de nuevo.
- **Sí:** seed de «Hostal Mayelewoo» al arrancar, igual que el usuario admin inicial. Las unidades las carga el admin a mano.
- **Sí (supuesto, a confirmar):** la dirección de la sede principal sale de `SEDE_PRINCIPAL_DIRECCION`, o queda `Dirección pendiente` si la variable no está. La dirección exacta no se definió durante la clarificación.
- **Sí:** una sola página `/sedes` con las unidades dentro de cada sede, y un link «Sedes» en el navbar de admin.
- **Sí:** todos los endpoints con JWT. Lo que se exponga al inquilino se decide en la SPEC 05.
- **Sí:** una sola spec en el backend que cubre los dos repos, igual que la SPEC 01.

## Riesgos

| Riesgo                                                                 | Mitigación                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| El PR del navbar no se mergea antes que esta spec y hay conflictos en `navLinks.js`. | El frontend de esta spec se basa en la rama `fix/admin-navbar-all-links`; si se mergea primero, se rebasa sobre la rama principal. |
| Dos peticiones simultáneas crean la misma unidad o sede.               | Índices únicos en Mongo; el error `11000` se traduce en 409.                                                 |
| Producción arranca sin `SEDE_PRINCIPAL_DIRECCION`.                     | La sede principal queda con `Dirección pendiente`, visible en `/sedes` y editable por el admin.              |
| Los registros existentes siguen con `hab` y `habitacion` como texto libre, sin relación con las unidades. | Esta spec no los toca. La relación se resuelve en las SPEC 03 a 05.                                          |
| El token del admin vence con la página abierta.                        | Las llamadas responden 401 y la página muestra el error; el admin vuelve a iniciar sesión.                   |

## Qué **no** incluye esta spec

- Inquilinos, ocupación y liberación de unidades.
- Precarga en comprobantes.
- Selección de unidad y validación por DNI del lado del inquilino.
- Número de medidor, precio o capacidad de la unidad.
- Jerarquía de unidades y borrado definitivo.
- Migración de los registros existentes.

Cada uno de estos puntos, si se hace, va en su propia spec.
