# SPEC 23 — Sedes: un select por tipo de unidad y acciones en menú ⋯

> **Estado:** Aprobado
> **Depende de:** SPEC 02 (sedes y unidades), SPEC 06 (borrar inquilinos), SPEC 21 (menú de acciones)
> **Fecha:** 2026-12-27
> **Objetivo:** En `/admin/sedes`, cada tarjeta de sede deja de listar todas sus unidades: muestra un select de habitaciones y otro de apartamentos, y la unidad elegida aparece en una sola fila con sus acciones dentro de un menú ⋯ (`ActionMenu`).

## Por qué existe esta spec

1. La tarjeta de una sede lista todas sus unidades una debajo de otra. Con 8 habitaciones y apartamentos, la tarjeta es muy larga.
2. Cada fila apila hasta 5 `Button variant="secondary" size="sm"` (Editar inquilino, Liberar, Borrar, Editar, Desactivar). `STYLES_GUIDE.md` (SPEC 21) pide que más de 2 acciones por fila vayan en `ActionMenu`.
3. SPEC 21 dejó fuera de alcance pasar a `ActionMenu` las acciones de la tabla de Sedes. Esta spec lo hace.

Todo el trabajo es del frontend (`Hostal_Mayelewoo_Frontend`). El backend no cambia.

## Alcance

**Incluye:**

- `src/pages/Sedes.jsx`, en cada tarjeta de sede:
  - **Cabecera.** "Nueva unidad" queda visible como botón `primary` (solo si la sede está activa, como hoy). Editar y Desactivar/Reactivar pasan a un `ActionMenu` con nombre accesible `Acciones de {sede.nombre}`. Desactivar/Reactivar va al final, separado y en tono `danger`.
  - **Dos selects** (`SelectField`) debajo de la cabecera: uno de habitaciones y otro de apartamentos.
    - La etiqueta muestra el total y las ocupadas: `Habitaciones · 8 (1 ocupada)`, `Apartamentos · 2 (0 ocupadas)`.
    - Cada opción muestra la unidad y su estado: `Habitación 1 · Ana Miranda`, `Habitación 2 · Disponible`, `Habitación 9 · Inactiva`.
    - Listan las unidades que ya muestra hoy la tarjeta (`visibleSedes`): con "Mostrar inactivas" apagado no aparecen las inactivas.
    - Si la sede no tiene unidades de un tipo, ese select se ve deshabilitado con el texto `Sin habitaciones` o `Sin apartamentos`.
  - **Sin selección**, la tarjeta muestra solo la cabecera y los dos selects. No hay filas debajo.
  - **Una unidad elegida a la vez por sede.** Elegir en un select limpia el otro. Debajo aparece una sola fila con el mismo contenido de hoy (nombre, badge Inactiva, inquilino · DNI o Disponible) y un `ActionMenu` con nombre accesible `Acciones de {label}`.
  - **Opciones del menú de la unidad**, con las mismas condiciones de hoy:
    - Disponible (sede y unidad activas): Cargar inquilino, Editar.
    - Ocupada: Editar inquilino, Liberar, Editar.
    - Siempre, al final y separadas en tono `danger`: Borrar inquilino (solo si está ocupada) y Desactivar/Reactivar.
  - Cada opción conserva su nombre accesible actual (`Cargar inquilino en {label}`, `Editar inquilino de {label}`, `Liberar {label}`, `Borrar inquilino de {label}`, `Editar {label}`, `Desactivar {label}` / `Reactivar {label}`) y su acción.
  - **La selección se conserva** después de cargar, editar, liberar o borrar el inquilino, y de editar, desactivar o activar la unidad. Una unidad nueva queda elegida en el select de su tipo. Si la unidad elegida deja de verse (por ejemplo, se desactiva con "Mostrar inactivas" apagado), la sede vuelve a no tener selección.
- `src/components/SelectField.jsx`: acepta además opciones `{ value, label }` y una prop `disabled`. Las opciones como strings siguen funcionando igual.
- Tests: `Sedes.test.jsx`, `SelectField.test.jsx` y los E2E que usan las acciones de la página (`e2e/sedes.spec.js`, `e2e/inquilinos.spec.js` y los que correspondan). Primero eligen la unidad en su select, después abren `Acciones de {label}` y eligen el `menuitem` con el mismo nombre que hoy.
- `STYLES_GUIDE.md`: opciones `{ value, label }` y `disabled` de `SelectField`, y la tarjeta de sede como ejemplo de `ActionMenu`.

**No incluye (para specs futuras):**

- Cambios en el backend o en los datos de sedes y unidades.
- Búsqueda dentro del select (`ComboboxField`).
- Ver varias unidades a la vez, o la lista completa de unidades.
- Guardar la selección entre recargas o en la URL.
- Pasar a `ActionMenu` las acciones de Dashboard o CalcularPago.
- Cambiar los modales (unidad, inquilino, liberar, borrar) o sus validaciones.

## Modelo de datos

No se agregan datos persistidos. El estado nuevo vive en `Sedes.jsx`:

```js
// unidad elegida por sede: { [sedeId]: unidadId }. Sin clave = sin selección.
const [selected, setSelected] = useState({});
```

- El select de habitaciones y el de apartamentos de una sede leen y escriben la misma clave, por eso elegir en uno limpia el otro: el select que no tiene la unidad elegida muestra el placeholder.
- La fila se deriva: `sede.unidades.find((u) => u._id === selected[sede._id])`. Si no existe, no se muestra fila.

Opciones de `SelectField`:

```js
// antes (sigue valiendo): options={['Habitación', 'Apartamento']}
// nuevo:
options={[
  { value: 'u1', label: 'Habitación 1 · Ana Miranda' },
  { value: 'u2', label: 'Habitación 2 · Disponible' },
]}
disabled={habitaciones.length === 0}
```

Entradas de los `ActionMenu` (mismo formato que SPEC 21):

```js
<ActionMenu
  label={`Acciones de ${label}`}
  items={[
    { label: 'Editar inquilino', ariaLabel: `Editar inquilino de ${label}`, onSelect: () => openModal(/* ... */) },
    { label: 'Liberar', ariaLabel: `Liberar ${label}`, onSelect: () => openModal(/* ... */) },
    { label: 'Editar', ariaLabel: `Editar ${label}`, onSelect: () => openModal(/* ... */) },
    { label: 'Borrar inquilino', ariaLabel: `Borrar inquilino de ${label}`, onSelect: () => openBorrar(inquilino), tone: 'danger', separated: true },
    { label: 'Desactivar', ariaLabel: `Desactivar ${label}`, onSelect: () => toggle(/* ... */), tone: 'danger' },
  ]}
/>
```

## Plan de implementación

1. **`SelectField` con opciones `{ value, label }` y `disabled`.** Tests en `SelectField.test.jsx`: las opciones objeto muestran `label` y devuelven `value` en `onChange`, `disabled` deshabilita el select, y las opciones string siguen funcionando. Los usos actuales no cambian.
2. **Menú ⋯ de la cabecera de la sede.** Editar y Desactivar/Reactivar pasan a `ActionMenu`; "Nueva unidad" queda visible. Se actualizan los tests unitarios y E2E que editan o desactivan una sede.
3. **Selects y fila única con su menú ⋯.** Los dos selects con totales y estados, la fila de la unidad elegida, el `ActionMenu` de la unidad y la conservación de la selección. Se actualizan `Sedes.test.jsx` y los E2E de unidades e inquilinos en el mismo commit que el cambio de la página.
4. **`STYLES_GUIDE.md`.** Opciones nuevas de `SelectField` y el ejemplo de la tarjeta de sede.

Cada paso deja la página funcionando y los tests en verde.

## Criterios de aceptación

- [ ] La cabecera de cada sede muestra el botón "Nueva unidad" (sede activa) y un botón `Acciones de {sede}` con Editar y Desactivar/Reactivar. Desactivar/Reactivar está al final, separado y en tono `danger`.
- [ ] Cada sede muestra un select de habitaciones y uno de apartamentos, con etiquetas `Habitaciones · N (M ocupada/s)` y `Apartamentos · N (M ocupada/s)`.
- [ ] Cada opción muestra `{unidad} · {inquilino}`, `{unidad} · Disponible` o `{unidad} · Inactiva`.
- [ ] Sin unidad elegida, la tarjeta no muestra ninguna fila de unidad.
- [ ] Una sede sin apartamentos muestra el select deshabilitado con `Sin apartamentos` (lo mismo para habitaciones).
- [ ] Elegir una habitación muestra su fila; elegir después un apartamento reemplaza la fila y el select de habitaciones vuelve al placeholder.
- [ ] La fila de la unidad tiene un solo botón `Acciones de {label}` y ningún otro botón de acción visible.
- [ ] Una unidad disponible ofrece Cargar inquilino, Editar y, separado al final, Desactivar.
- [ ] Una unidad ocupada ofrece Editar inquilino, Liberar, Editar y, separados al final en tono `danger`, Borrar inquilino y Desactivar.
- [ ] Cada opción ejecuta la misma acción que el botón que reemplaza y abre el mismo modal.
- [ ] Después de cargar un inquilino en una unidad, esa unidad sigue elegida y su opción del select muestra el nombre del inquilino.
- [ ] Al crear una unidad nueva, queda elegida en el select de su tipo.
- [ ] Con "Mostrar inactivas" apagado, desactivar la unidad elegida deja la sede sin selección.
- [ ] Los usos actuales de `SelectField` con opciones string se ven y funcionan igual.
- [ ] `npm test`, `npm run lint` y `npx playwright test` pasan.

## Decisiones

- **Sí:** un select por tipo que elige una unidad. Descartados: un filtro con "Todas" (mantiene la lista larga como estado por defecto) y bloques desplegables por tipo (no achica la tarjeta al abrirlos).
- **Sí:** sin selección se ve solo el resumen. **No** elegir la primera unidad por defecto: la tarjeta sería distinta según el orden de carga.
- **Sí:** una sola unidad elegida por sede. Elegir en un select limpia el otro. Es más simple de leer y de testear.
- **Sí:** el estado en cada opción (`· Ana Miranda`, `· Disponible`). Permite encontrar una unidad libre sin abrir cada una.
- **Sí:** `SelectField` (estilo Preline de la app), extendido con `{ value, label }` y `disabled`. Descartados: `ComboboxField` con búsqueda (innecesario con pocas unidades por sede) y el `<select>` nativo (se ve distinto al resto). **No** usar el texto de la opción como valor: dos unidades podrían tener el mismo texto y el texto cambia al cargar un inquilino.
- **Sí:** todas las acciones de la unidad en el ⋯, incluida Cargar inquilino. Mismo patrón que `/admin/inquilinos` (SPEC 21).
- **Sí:** "Nueva unidad" queda visible en la cabecera. Es la acción principal de la sede; Editar y Desactivar se usan poco.
- **Sí:** Borrar inquilino y Desactivar al final, separados y en `danger`. Liberar queda con las acciones normales: no borra datos.
- **Sí:** se mantienen los nombres accesibles de cada acción. Los tests solo agregan elegir la unidad y abrir el menú.
- **Sí:** la selección se conserva tras cada acción y una unidad nueva queda elegida, para ver el resultado sin volver a buscarla.

## Riesgos

- **Cambio en `SelectField`, que usan otros formularios.** Las opciones string tienen que seguir igual. El paso 1 agrega tests de no regresión antes de tocar `Sedes.jsx`.
- **El plugin de Preline no refleja `disabled` o las opciones nuevas al recargar las sedes.** `SelectField` ya recrea la instancia del plugin; el test del paso 1 verifica que un cambio de `options` o de `disabled` se ve en el select.
- **E2E que dependen de los botones visibles.** Se rompen hasta el paso 3. Ese paso los actualiza en el mismo commit que el cambio de la página.
- **La unidad elegida desaparece tras recargar** (se desactivó o se borró). La fila se deriva de los datos cargados, así que la sede vuelve a no tener selección sin errores.
