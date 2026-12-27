# SPEC 21 — Menú de acciones en la tabla de inquilinos y navegación mobile colapsable

> **Estado:** Implementado
> **Depende de:** SPEC 06, SPEC 17 (contrato digital)
> **Fecha:** 2026-12-26
> **Objetivo:** Las acciones de cada fila de `/admin/inquilinos` pasan a un menú desplegable ⋯ y, en pantallas de 768 px o menos, el header muestra un botón hamburguesa en lugar de la lista completa de links.

## Por qué existe esta spec

1. La tabla usa las recetas Preline de `DataTable`, pero la columna Acciones no sigue la guía. `STYLES_GUIDE.md` pide `Button variant="link"` o `TABLE_LINK` dentro de las celdas. `Inquilinos.jsx` apila hasta 6 `Button variant="secondary" size="sm"` en un `Td wrap`, y cada fila queda muy alta.
2. `Header.jsx` muestra los links con `flex-wrap` en todos los anchos. En el admin son 7 links, más la campanita y "Cerrar Sesión", y en mobile ocupan varias filas del header fijo.

Todo el trabajo es del frontend (`Hostal_Mayelewoo_Frontend`). El backend no cambia.

## Alcance

**Incluye:**

- Un componente nuevo y reutilizable, `ActionMenu`, en `src/components/ActionMenu.jsx`. Es React propio con la receta visual del Dropdown de Preline, sin el plugin JS.
- En `/admin/inquilinos`, cada fila muestra un solo botón ⋯ con el nombre accesible `Acciones de {nombre}`. El botón abre un menú con las acciones que aplican a ese inquilino. Las condiciones de hoy se mantienen:
  - Siempre: Editar, Contrato.
  - Confirmado: Cargar medición, Cargar voucher, Corregir lectura anterior.
  - Pendiente: Asignar unidad, Descartar.
  - Con cuenta: Resetear contraseña.
  - Siempre, al final: Borrar.
- Borrar va al final, después de una línea divisoria y en tono de peligro (token `ink`). Sigue abriendo `BorrarInquilinoModal` con su confirmación.
- Cada opción conserva su nombre accesible actual (`Editar {nombre}`, `Contrato de {nombre}`, `Borrar {nombre}`, etc.) y su acción `onClick`.
- El menú se maneja con teclado: Enter/Espacio/↓ lo abren, ↑/↓ recorren las opciones, Enter elige, Escape cierra y devuelve el foco al botón ⋯. También se cierra con un clic afuera y al elegir una opción.
- El menú se posiciona con `@floating-ui/dom` (ya es dependencia directa) y se monta en el `<body>`, para que el `overflow-x-auto` de `DataTable` no lo recorte. Si abajo no entra, se abre hacia arriba.
- Navegación mobile en el `Header` compartido. Con `tablet:` (≤768 px) aparece un botón hamburguesa (`aria-expanded`, `aria-controls`, nombre accesible `Abrir menú`/`Cerrar menú`) y los links quedan en un panel desplegable debajo del header. El cambio cubre el admin y los headers públicos.
- En el admin mobile la campanita (`NotificationBell`) queda visible junto al botón hamburguesa, y "Cerrar Sesión" pasa adentro del panel, al final.
- El panel se cierra al elegir un link, al cambiar de ruta, con Escape y al pasar a un ancho mayor a 768 px.
- Arriba de 768 px el header se ve igual que hoy.
- Las clases-gancho se conservan: `.header`, `.nav-link`, `.logout-btn`.
- `STYLES_GUIDE.md`: fila de `ActionMenu` en la tabla de componentes, la regla "más de 2 acciones por fila van en `ActionMenu`" y el comportamiento mobile del `Header`.

**No incluye (para specs futuras):**

- Pasar a `ActionMenu` las acciones de otras tablas (Sedes, Dashboard, CalcularPago).
- Cambiar columnas, orden o datos de la tabla de inquilinos.
- Convertir la tabla en tarjetas en mobile.
- Un menú lateral (drawer) o animaciones elaboradas del panel.
- Cambios en `NotificationBell` más allá de su ubicación.
- Cambios en el backend.

## Modelo de datos

Esta spec no agrega datos persistidos. La única estructura nueva es la entrada de `ActionMenu`:

```js
// src/components/ActionMenu.jsx
<ActionMenu
  label={`Acciones de ${nombre}`}
  items={[
    { label: 'Editar', ariaLabel: `Editar ${nombre}`, onSelect: () => openModal(/* ... */) },
    // ...
    { label: 'Borrar', ariaLabel: `Borrar ${nombre}`, onSelect: () => openBorrar(inquilino), tone: 'danger', separated: true },
  ]}
/>
```

- `items` ya llega filtrado por la página: `ActionMenu` no conoce las reglas de cada inquilino.
- `tone: 'danger'` aplica el token `ink`. `separated: true` dibuja la divisoria antes de la opción.
- Semántica ARIA: el botón tiene `aria-haspopup="menu"` y `aria-expanded`, el panel tiene `role="menu"` y cada opción tiene `role="menuitem"`.

## Plan de implementación

1. `ActionMenu` con sus tests (`ActionMenu.test.jsx`). Los tests cubren abrir y cerrar, la navegación con teclado, Escape con devolución del foco, el clic afuera, que elegir una opción ejecute `onSelect` y cierre, el ítem `danger` separado y que el menú se monte en el `<body>`. Todavía no se usa en ninguna página.
2. `Inquilinos.jsx` reemplaza los `Button` de la celda Acciones por `ActionMenu`, con las mismas condiciones. Se actualizan `Inquilinos.test.jsx` y los E2E que clickean acciones (`e2e/inquilinos.spec.js`, `e2e/contrato-inquilino.spec.js`, `e2e/medicion-anterior-encadenada.spec.js` y los que correspondan). Primero abren `Acciones de {nombre}` y después eligen el `menuitem` con el mismo nombre que hoy.
3. `Header.jsx`: botón hamburguesa y panel colapsable con `tablet:`, y cierre por link, por ruta, por Escape y por resize. `AdminHeader` deja la campanita afuera del panel y "Cerrar Sesión" adentro. Se agregan tests en `Layout.test.jsx` y un E2E con viewport mobile (por ejemplo 375×812) para admin y para la home. Los E2E de desktop que leen `.nav-link` siguen pasando sin cambios.
4. `STYLES_GUIDE.md` con `ActionMenu`, la regla de acciones por fila y la nav mobile.

## Criterios de aceptación

- [ ] En `/admin/inquilinos`, cada fila tiene un solo botón `Acciones de {nombre}` en la columna Acciones y ningún otro botón de acción visible.
- [ ] El menú de un inquilino confirmado muestra Editar, Contrato, Cargar medición, Cargar voucher, Corregir lectura anterior y Borrar. Muestra Resetear contraseña solo si tiene cuenta.
- [ ] El menú de un inquilino pendiente muestra Editar, Contrato, Asignar unidad, Descartar y Borrar, y no muestra las acciones de carga.
- [ ] Borrar está al final, separado por una línea y en color `ink`, y abre el mismo modal de confirmación que hoy.
- [ ] Cada opción ejecuta la misma acción que el botón que reemplaza.
- [ ] El menú abierto en la última fila de la tabla se ve completo: no lo recorta el scroll de `DataTable`.
- [ ] Escape cierra el menú y el foco vuelve al botón ⋯. Las flechas recorren las opciones.
- [ ] Con 768 px de ancho o menos, el header del admin muestra el logo, la campanita y el botón hamburguesa, y ningún `.nav-link` visible hasta abrirlo.
- [ ] Al abrir el panel se ven los 7 links del admin en orden y "Cerrar Sesión" al final. Elegir un link navega y cierra el panel.
- [ ] La home en mobile muestra el botón hamburguesa con `Inicio` e `Inquilino` adentro.
- [ ] Con más de 768 px, el header se ve y se comporta igual que antes de esta spec.
- [ ] `npm test`, `npm run lint` y `npx playwright test` pasan.

## Decisiones

- **Sí:** una sola spec para las dos mejoras. Las dos son UI del frontend sin backend, y se entregan en pasos independientes.
- **Sí:** un menú ⋯ con todas las acciones. Descartados: dejar Editar visible más un menú (dos patrones por fila) y un `<select>` nativo (se ve menos prolijo, no permite marcar Borrar como peligro y ejecuta la acción apenas se elige).
- **Sí:** Borrar separado y en rojo. Es la acción destructiva y no debe quedar mezclada con las de uso diario.
- **Sí:** un componente React propio con la receta visual de Preline. **No** el plugin `@preline/dropdown`: agrega una dependencia y repite los problemas de `theme.css` y `destroy()` que la guía ya documenta para Select y Datepicker.
- **Sí:** `@floating-ui/dom` y el montaje en el `<body>`. Es la misma solución que usa `SelectField` contra el `overflow` del contenedor, y no agrega dependencias.
- **Sí:** el hamburguesa en el `Header` compartido con el breakpoint `tablet:` (≤768 px). Cubre admin y público con un solo cambio. **No** solo `phone:`: en tablet los 7 links del admin también ocupan varias filas.
- **Sí:** la campanita queda visible en mobile. Avisa de cargas nuevas y esconderla le quita su función.
- **Sí:** se mantienen los nombres accesibles de cada acción. Los tests solo agregan el paso de abrir el menú.

## Riesgos

- **El menú queda recortado o mal ubicado al hacer scroll horizontal de la tabla.** Floating UI recalcula la posición con `autoUpdate` mientras el menú está abierto, y el menú se cierra al desmontarse la fila.
- **Varios menús abiertos a la vez.** Abrir un menú cierra el que estaba abierto (un solo menú abierto por página).
- **E2E que dependen de los botones visibles.** Se rompen hasta el paso 2. Ese paso los actualiza en el mismo commit que el cambio de la página.
- **El header fijo cambia de alto en mobile.** `PageSection` compensa el header fijo, así que se verifica en el E2E mobile que el contenido no quede tapado.
