# SPEC 22 — Quitar el precio fijo por kWh y el monto de las mediciones

> **Estado:** Aprobado
> **Depende de:** SPEC 17 (medición anterior encadenada)
> **Fecha:** 2026-12-26
> **Objetivo:** La app deja de calcular y guardar un monto por kWh en las mediciones (se borra el precio fijo `439.26` y todo el código que lo usa), y el inquilino sigue cargando sus mediciones igual que hoy.

## Por qué existe esta spec

1. El precio del kWh cambia todos los meses y el monto se le manda al inquilino por privado. El precio fijo `PRECIO_KWH = 439.26` ya no sirve.
2. Desde SPEC 17 el backend calcula `montoTotal = consumo × PRECIO_KWH` y guarda `precioKWH` en cada medición. Ninguna pantalla muestra esos valores.
3. En el frontend, `PRICE_PER_KWH` y `calculateMontoTotal` ya no los usa ningún componente. Solo quedan sus tests y los fixtures.

## Alcance

**Incluye:**

- Backend (`Hostal_Mayelewoo_Backend`):
  - `src/calculos-medidor/cadena.ts`: se borra `PRECIO_KWH`. `calcularMedicion` devuelve solo `medicionAnterior`, `medicionActual` y `consumoCalculado`. Se quitan `montoTotal` y `precioKWH` del tipo que devuelve.
  - `src/calculos-medidor/schemas/calculo-medidor.schema.ts`: se borran las props `montoTotal` y `precioKWH`, que hoy son `required: true`.
  - `src/calculos-medidor/dto/create-calculo-medidor.dto.ts`: se borran `montoTotal` y `precioKWH` con sus validadores.
  - `src/calculos-medidor/calculos-medidor.controller.ts`: se borran `montoTotal` y `precioKWH` de la interfaz `CrearCalculoBody`.
  - `src/calculos-medidor/calculos-medidor.service.ts`: `EstadisticasConsumo` y `getEstadisticas` dejan de calcular y devolver `totalMonto` y `promedioMonto`.
  - Tests y fixtures que usan esos campos: `cadena.spec.ts`, `calculos-medidor.cadena.spec.ts`, `calculos-medidor.controller.spec.ts` e `inquilinos.historial.spec.ts`.
  - `README.md`: la línea 89 ya no menciona el monto ni `PRECIO_KWH`.
- Frontend (`Hostal_Mayelewoo_Frontend`):
  - `src/lib/constants.js`: se borra `PRICE_PER_KWH`.
  - `src/lib/measurement.js`: se borra `calculateMontoTotal` y su import.
  - `src/lib/measurement.test.js`: se borran los tests de `PRICE_PER_KWH` y `calculateMontoTotal`.
  - `e2e/support/mock-api.js`: el mock deja de calcular `montoTotal` y `precioKWH`.
  - Fixtures con `montoTotal`/`precioKWH`: `MedicionForm.test.jsx`, `DashboardCalculator.test.jsx`, `meterCalculations.test.js`, `inquilinoCargas.test.js`, `e2e/calculator-medidor.spec.js`, `e2e/dashboard-calculator.spec.js`, `e2e/mobile.spec.js` y `e2e/calcular-pago.spec.js`.
  - `README.md`: la línea 132 ya no dice que la vista previa usa `PRICE_PER_KWH`.

**No incluye:**

- La página `CalcularPago.jsx` y sus helpers `calcularPrecioKwh`/`calcularTotalAPagar` en `src/lib/residents.js`. Se quedan sin cambios (decisión del usuario).
- Los datos guardados en MongoDB. Los documentos viejos conservan `montoTotal` y `precioKWH`. No hay migración.
- Los montos de vouchers (`monto`) y de los comprobantes de pago y servicios. No tienen relación con el precio por kWh.
- La carga de mediciones del inquilino y del admin: foto, lectura anterior encadenada, consumo y validaciones siguen igual.
- Specs ya implementadas (16, 17, 18). Son historia y no se reescriben.

## Modelo de datos

No se agrega ningún dato. Se quitan dos campos del modelo `CalculoMedidor`:

```ts
// src/calculos-medidor/schemas/calculo-medidor.schema.ts — se borran
@Prop({ required: true, type: Number }) montoTotal: number;
@Prop({ required: true, type: Number }) precioKWH: number;
```

```ts
// src/calculos-medidor/cadena.ts — resultado de calcularMedicion después del cambio
{ medicionAnterior: number; medicionActual: number; consumoCalculado: number }
```

```ts
// GET /api/calculos-medidor/estadisticas/habitacion/:habitacion — data después del cambio
{ habitacion, totalRegistros, totalConsumo, promedioConsumo, ultimaLectura }
```

- Las mediciones nuevas se guardan sin `montoTotal` ni `precioKWH`.
- Las mediciones viejas los conservan en la base. Mongoose los lee, pero ya no están en el schema y el código no los usa.
- Si un cliente viejo manda `montoTotal` o `precioKWH` en el multipart de `POST /api/calculos-medidor`, el backend los sigue ignorando, como desde SPEC 17.

## Plan de implementación

1. **Backend: cálculo de la medición.** Se borra `PRECIO_KWH` de `cadena.ts`, y `calcularMedicion` deja de devolver `montoTotal` y `precioKWH`. Se sacan los dos campos del schema, del DTO y de `CrearCalculoBody`. Los tests de `cadena.spec.ts` y `calculos-medidor.cadena.spec.ts` verifican que la medición guardada tiene `consumoCalculado` y no tiene `montoTotal` ni `precioKWH`. El test del controller sigue mandando `montoTotal`/`precioKWH` en el body y verifica que se ignoran y que la carga responde 201.
2. **Backend: estadísticas.** `getEstadisticas` deja de devolver `totalMonto` y `promedioMonto`. El test verifica la forma nueva de la respuesta. Se actualizan `inquilinos.historial.spec.ts` y el `README.md`.
3. **Frontend: código muerto.** Se borran `PRICE_PER_KWH`, `calculateMontoTotal` y sus tests. Se limpian `mock-api.js`, los fixtures unitarios y E2E, y el `README.md`.
4. **Verificación final.** Un `grep` en los dos repos (sin contar `specs/`, `odd/` ni `package-lock.json`) no encuentra `PRECIO_KWH`, `PRICE_PER_KWH`, `precioKWH`, `montoTotal`, `calculateMontoTotal`, `totalMonto` ni `promedioMonto`. `CalcularPago` no usa ninguno de esos nombres. Excepciones a propósito: los tests que prueban que un cliente viejo puede mandar `montoTotal`/`precioKWH` y se ignoran (`calculos-medidor.controller.spec.ts`, `calculos-medidor.cadena.spec.ts`), el fixture de una medición vieja en `calculos-medidor.estadisticas.spec.ts` y la línea del `README.md` del backend que documenta esa tolerancia.

Cada paso deja el sistema funcionando. El frontend no lee `montoTotal` ni `precioKWH`, así que el backend del paso 1 se puede desplegar antes que el frontend.

## Criterios de aceptación

- [ ] Un inquilino carga una medición con foto y recibe el consumo en kWh igual que antes.
- [ ] El documento guardado en Mongo para una medición nueva no tiene `montoTotal` ni `precioKWH`.
- [ ] La respuesta de `POST /api/calculos-medidor` no trae `montoTotal` ni `precioKWH`.
- [ ] Un `POST /api/calculos-medidor` que manda `montoTotal` y `precioKWH` en el body responde 201 y los ignora.
- [ ] Las mediciones viejas (con `montoTotal`/`precioKWH` en la base) se siguen listando en el dashboard y en el historial sin errores.
- [ ] `GET /api/calculos-medidor/estadisticas/habitacion/:habitacion` no trae `totalMonto` ni `promedioMonto`.
- [ ] `CalcularPago` funciona igual que antes: calcula el precio por kWh a partir de la factura y el total por residente.
- [ ] El `grep` del paso 4 no encuentra resultados.
- [ ] Backend: `npm test` y `npm run lint` pasan.
- [ ] Frontend: `npm test`, `npm run lint` y `npx playwright test` pasan.

## Decisiones

- **Sí:** borrar `PRECIO_KWH` y no reemplazarlo por un precio configurable. El monto se manda por privado y la app no lo necesita.
- **Sí:** mantener `CalcularPago` sin cambios. Lo decidió el usuario: la página no se borra.
- **Sí:** dejar `montoTotal` y `precioKWH` en los documentos viejos de Mongo. **No** una migración `$unset`: es irreversible, pide backup y no aporta nada si el código ya no lee esos campos.
- **Sí:** quitar `totalMonto` y `promedioMonto` de las estadísticas. Sin monto en las mediciones nuevas, esos números quedarían mezclados y engañosos.
- **Sí:** el backend sigue ignorando `montoTotal`/`precioKWH` si llegan en el body. El multipart usa la interfaz `CrearCalculoBody`, que no tiene metadata de validación, así que `forbidNonWhitelisted` no la afecta, y un frontend viejo no recibe 400.
- **No:** reescribir las specs 16, 17 y 18. Documentan cómo era el sistema en su momento.

## Riesgos

- **Algún consumidor fuera del repo lee `montoTotal` o las estadísticas de monto.** No se encontró ninguno en el frontend. Si aparece uno, se rompe solo ese campo, no la carga.
- **Los documentos viejos tienen campos que el schema ya no declara.** Mongoose en modo `strict` los ignora al leer y al guardar documentos nuevos. Se verifica en el criterio de mediciones viejas.
