# SPEC 24 — Nombres más claros en el navbar del admin y en los títulos de sus páginas

> **Estado:** Implementado
> **Depende de:** SPEC 21 (menú de acciones y nav mobile)
> **Fecha:** 2026-12-27
> **Objetivo:** Cinco links del navbar del admin y el título de su página pasan a decir qué hace cada pantalla: Pagos recibidos, Recibo servicios, Mediciones de luz, Recibo alquiler y Calculadora kWh.

## Por qué existe esta spec

1. "Comprobantes", "Servicios", "Medidor", "Alquiler" y "Calcular Pago" no dicen qué hace la pantalla. "Alquiler" y "Servicios" generan recibos, pero el nombre no lo dice.
2. El link y el título de la página usan nombres distintos. Ejemplo: el link "Comprobantes" abre "Dashboard Administrativo".

Todo el trabajo es del frontend (`Hostal_Mayelewoo_Frontend`). El backend no cambia.

## Alcance

**Incluye:**

- `src/components/navLinks.js`, `ADMIN_LINKS`. Cambian estos `label`. El orden y los `to` quedan igual:

  | Ruta (`PATHS`) | Hoy | Nuevo |
  |---|---|---|
  | `dashboard` | Comprobantes | Pagos recibidos |
  | `comprobanteServicios` | Servicios | Recibo servicios |
  | `dashboardCalculator` | Medidor | Mediciones de luz |
  | `comprobantePago` | Alquiler | Recibo alquiler |
  | `calcularPago` | Calcular Pago | Calculadora kWh |
  | `sedes` | Sedes | Sedes (sin cambio) |
  | `inquilinos` | Inquilinos | Inquilinos (sin cambio) |

- El `title` de `PageSection` de cada página cambia al mismo nombre que su link:

  | Archivo | Hoy | Nuevo |
  |---|---|---|
  | `src/pages/Dashboard.jsx` | Dashboard Administrativo | Pagos recibidos |
  | `src/pages/ComprobanteServicios.jsx` | Comprobante de Servicios | Recibo servicios |
  | `src/pages/DashboardCalculator.jsx` | Calculadora de Medidor | Mediciones de luz |
  | `src/pages/ComprobantePago.jsx` | Comprobante de Pago | Recibo alquiler |
  | `src/pages/CalcularPago.jsx` | Calculadora de Pago de Electricidad | Calculadora kWh |

- Los tests que fijan esos textos se actualizan a los nombres nuevos:
  - Unitarios: `Layout.test.jsx`, `Dashboard.test.jsx`, `ComprobanteServicios.test.jsx`, `DashboardCalculator.test.jsx`, `ComprobantePago.test.jsx`, `CalcularPago.test.jsx`, `Sedes.test.jsx`.
  - E2E: `auth-guard.spec.js`, `dashboard.spec.js`, `dashboard-calculator.spec.js`, y cualquier otro spec de `e2e/` que busque un link o título viejo (`nav-mobile.spec.js`, `receipts.spec.js`, `inquilinos.spec.js` a revisar).

**No incluye:**

- Rutas y URLs (`PATHS`, redirecciones viejas). Siguen igual.
- Subtítulos de `PageSection`.
- Textos de los PDF (`COMPROBANTE DE PAGO`, `COMPROBANTE DE SERVICIOS`), nombres de archivo (`Comprobante_Servicios_...`) y el botón "Generar Comprobante de Servicios".
- Páginas del inquilino: `CalculatorMedidor.jsx` ("Calculadora de Medidor") y las tarjetas de `AppHome.jsx`.
- Links públicos (`HOME_LINKS`, `LOGIN_LINKS`, etc.).
- Nombres de componentes, archivos o módulos del backend (`ComprobantesModule`, etc.).

## Modelo de datos

Esta spec no agrega ni cambia datos.

## Plan de implementación

1. **Tests en rojo.** Actualizar los tests unitarios a los nombres nuevos (lista del navbar y título de cada página). Correrlos y ver que fallan.
2. **Navbar.** Cambiar los cinco `label` de `ADMIN_LINKS`. Los tests de la lista de links pasan.
3. **Títulos.** Cambiar el `title` de `PageSection` en las cinco páginas. Todos los tests unitarios pasan.
4. **E2E.** Actualizar los specs de `e2e/` que usan los textos viejos y correr la suite e2e.
5. **Revisión visual.** Ver el header en escritorio (>768 px) y en mobile (≤768 px, panel hamburguesa). Ningún link se corta ni salta a una segunda fila en escritorio.

## Criterios de aceptación

- [ ] El navbar del admin muestra, en este orden: `Pagos recibidos`, `Recibo servicios`, `Mediciones de luz`, `Recibo alquiler`, `Calculadora kWh`, `Sedes`, `Inquilinos`.
- [ ] Cada link abre la misma ruta que antes.
- [ ] El título de cada una de las cinco páginas es igual al texto de su link.
- [ ] Los PDF generados siguen con su título actual (`COMPROBANTE DE PAGO`, `COMPROBANTE DE SERVICIOS`).
- [ ] `CalculatorMedidor` (inquilino) sigue con el título "Calculadora de Medidor".
- [ ] En escritorio los 7 links, la campanita y "Cerrar Sesión" entran en una sola fila del header.
- [ ] El panel mobile (SPEC 21) muestra los nombres nuevos.
- [ ] La suite unitaria y la suite e2e pasan.
- [ ] No queda en `src/` ni en `e2e/` ningún test que busque los nombres viejos del navbar admin.

## Decisiones tomadas y descartadas

- **"Pagos recibidos" en lugar de "Recibos de pago".** La pantalla lista los pagos (vouchers) que mandan los inquilinos. "Recibos de pago" se confundía con "Recibo alquiler" y "Recibo servicios", que generan recibos.
- **"Recibo servicios" y "Recibo alquiler" sin "de".** Elegido por el usuario. Se descartó "Recibo de servicios"/"Recibo de alquiler": es más largo en el navbar.
- **"Mediciones de luz".** Elegido por el usuario. Se descartaron "Lecturas de luz" y "Consumo de luz".
- **"Calculadora kWh" en lugar de "Calculadora de kW".** La factura cobra energía (kWh); kW es potencia. Se descartó "Calcular luz".
- **Link y título iguales.** El usuario reconoce la pantalla por el mismo nombre que clickeó. Se descartó cambiar solo el navbar.
- **PDF y botón sin cambio.** El documento impreso conserva su nombre legal ("Comprobante"). Cambiarlo es otra decisión.
- **Gap fluido entre links (tomada en la implementación).** Con los nombres nuevos el menú medía ~1200 px con `gap-10` (40 px) y se partía en 2 o 3 filas incluso a 1440 px; el header crecía y tapaba el título (falló `e2e/receipts.spec.js`). `Header.jsx` pasa a `gap-y-10 gap-x-[clamp(0.5rem,calc((100vw-960px)/8),2rem)]`: 32 px en anchos grandes, menos en intermedios. El menú admin entra en una fila desde 980 px (antes desde ~1016 px). Se descartaron subir el corte del menú hamburguesa (cambia el layout de tablets) y acortar nombres (ya elegidos). Debajo de 980 px y arriba de 768 px el menú sigue partiéndose en dos filas, como antes. Lo fija un e2e nuevo en `e2e/nav-mobile.spec.js` (980, 1024 y 1280 px).

## Riesgos identificados

- **Ancho del header en escritorio.** Los nombres nuevos son más largos ("Mediciones de luz", "Calculadora kWh"). Entre 769 px y ~1100 px los links pueden no entrar en una fila. Mitigación: revisarlo en el paso 5. Si no entran, se decide en esta spec si el corte del menú hamburguesa sube de 768 px o se acortan nombres.
- **E2E con textos viejos.** Un spec que busque `getByRole('link', { name: 'Alquiler' })` falla. Mitigación: grep de los cinco nombres viejos en `e2e/` antes de cerrar.
