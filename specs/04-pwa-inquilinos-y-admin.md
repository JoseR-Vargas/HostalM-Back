# SPEC 04 — PWA para inquilinos y admin

> **Estado:** Aprobado
> **Depende de:** Ninguna (usa las rutas actuales del frontend)
> **Fecha:** 2026-12-21
> **Objetivo:** Los inquilinos instalan en Android o iPhone la app «Hostal Mayelewoo», que abre en Medidores y Vouchers, y el admin instala «Mayelewoo Admin», que abre en el login y el dashboard.

## Por qué existe esta spec

Hoy hay que mandarles el link a los inquilinos cada vez que tienen que cargar la medición de luz o el voucher, y el admin entra al panel desde el navegador del celular. Con dos apps instalables, cada uno abre directo lo suyo desde un ícono en la pantalla de inicio.

Esta spec cubre solo el frontend (`../Hostal_Mayelewoo_Frontend`). El backend no cambia. Se guarda acá porque todas las specs del proyecto viven en `specs/` de este repo.

La SPEC 03 dejó pendientes la precarga en Medidor y Calcular Pago y la carga del inquilino con validación por DNI (la «SPEC 05» planificada en la SPEC 02). Esta spec toma el número 04. Las pendientes reciben su número cuando se escriban.

## Alcance

**Incluye:**

- Dos apps instalables desde el mismo sitio, cada una con su manifest, su nombre y su ícono:
  - **«Hostal Mayelewoo»** (inquilinos): abre en `/app`.
  - **«Mayelewoo Admin»**: abre en `/admin/dashboard`. Sin sesión, `ProtectedRoute` lleva a `/admin/login`, y al iniciar sesión se entra al dashboard.
- Las páginas se mueven para que las dos apps tengan alcances (`scope`) que no se pisan:
  - Inquilinos, bajo `/app`: `/app`, `/app/vouchers` y `/app/medidores`.
  - Admin, bajo `/admin`: `/admin/login`, `/admin/dashboard`, `/admin/dashboard-calculator`, `/admin/calcular-pago`, `/admin/comprobante-pago`, `/admin/comprobante-servicios` y `/admin/sedes`.
  - Las URLs anteriores (`/vouchers`, `/calculator-medidor`, `/login`, `/dashboard`, `/sedes`…) y sus variantes `.html` redirigen a las nuevas, conservando `?query` y `#hash`. Los links ya enviados a los inquilinos siguen funcionando.
  - Todas las rutas quedan en un solo módulo, `src/app/paths.js`.
- Pantalla nueva `/app`: el título «Hostal Mayelewoo» y dos botones grandes, «Medidores» (`/app/medidores`) y «Vouchers» (`/app/vouchers`). No tiene links al admin.
- Banner inferior para instalar la app de inquilinos en `/`, `/app`, `/app/vouchers` y `/app/medidores`.
- Banner inferior para instalar la app del admin en `/admin/login` y en todas las páginas del admin.
- Cuándo se muestra el banner:
  - Nunca dentro de la app instalada.
  - En Android (Chrome y navegadores que emiten `beforeinstallprompt`): solo cuando el navegador ofrece instalar. «Instalar» abre el diálogo nativo. Si la persona desinstala la app, el navegador vuelve a ofrecerla y el banner vuelve a salir.
  - En iPhone (cualquier navegador de iOS fuera de la app instalada): el banner explica los pasos «Tocá Compartir y después “Agregar a inicio”», porque iOS no permite instalar desde un botón.
  - Si pulsa «Ahora no» o cancela el diálogo nativo, el banner de esa app no se muestra durante 7 días.
  - En otros navegadores (escritorio, Firefox en Android) no se muestra.
- Pantalla «Sin conexión» (`/offline.html`): la muestra un service worker mínimo cuando se abre una página sin internet.
- Dentro de la app de inquilinos instalada, `/` redirige a `/app`, y el link «Inicio» de Vouchers y Medidores lleva a `/app`.
- Sesión del admin:
  - En la app instalada, el token se guarda en `localStorage` y la sesión dura hasta que vence el JWT (24 h) o hasta que se cierra sesión.
  - En el navegador sigue en `sessionStorage`, como hoy.
  - Un token vencido se descarta al abrir, y se pide login de nuevo.
  - En `/admin/login`, si ya hay una sesión vigente, se redirige a `/admin/dashboard`.
- Íconos placeholder: una «M» sobre el color primario (`#152751`), en dos variantes, inquilinos y admin (este último con la palabra «Admin»).
- Tests unitarios, de componentes y e2e, y la sección «PWA» en el `README.md` del frontend.

**Fuera de alcance (para specs futuras):**

- Notificaciones push.
- Cargar mediciones o vouchers sin conexión y sincronizarlos después.
- Guardar en caché el código de la app o los datos de la API para usarlos sin conexión.
- El logo definitivo. Se reemplazan los PNG cuando exista, sin tocar código.
- Publicar en Google Play o en el App Store.
- Detectar desde Safari si la app ya está instalada en iPhone (iOS no lo permite).
- Mandar el link de instalación por WhatsApp o por email desde el panel.
- Cambios en el backend.

## Modelo de datos

Esta feature no agrega datos en el backend. Agrega archivos estáticos y dos claves en el almacenamiento del navegador.

### Archivos estáticos (`public/`)

```jsonc
// public/manifest-inquilinos.webmanifest
{
  "id": "/app",
  "name": "Hostal Mayelewoo",
  "short_name": "Mayelewoo",
  "start_url": "/app",
  "scope": "/app",
  "display": "standalone",
  "theme_color": "#152751",
  "background_color": "#ffffff",
  "lang": "es",
  "icons": [
    { "src": "/icons/inquilinos-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/inquilinos-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/inquilinos-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}

// public/manifest-admin.webmanifest: same shape with
//   "id": "/admin/dashboard", "name": "Mayelewoo Admin", "short_name": "MW Admin",
//   "start_url": "/admin/dashboard", "scope": "/admin", icons "/icons/admin-*.png"
```

```text
public/icons/icon-inquilinos.svg        source of the placeholder icon
public/icons/icon-admin.svg
public/icons/inquilinos-192.png  inquilinos-512.png  inquilinos-maskable-512.png  inquilinos-apple-180.png
public/icons/admin-192.png       admin-512.png       admin-maskable-512.png       admin-apple-180.png
public/sw.js                            minimal service worker
public/offline.html                     static «Sin conexión» page, no external resources
```

Los PNG se generan una sola vez a partir de los SVG y se commitean. No se agrega ningún script ni dependencia al build.

### Qué app corresponde a cada ruta

```js
// src/pwa/pwaApps.js (shape)
export const PWA_APPS = {
  inquilinos: {
    manifest: '/manifest-inquilinos.webmanifest',
    appleIcon: '/icons/inquilinos-apple-180.png',
    appleTitle: 'Mayelewoo',
    scope: '/app',
    bannerPaths: ['/', '/app', '/app/vouchers', '/app/medidores'],
  },
  admin: {
    manifest: '/manifest-admin.webmanifest',
    appleIcon: '/icons/admin-apple-180.png',
    appleTitle: 'MW Admin',
    scope: '/admin',
    bannerPaths: ['/admin/login', '/admin/dashboard', /* ...every admin page, from PATHS */],
  },
};

// appForPath('/admin/sedes') === 'admin'; any path outside /admin === 'inquilinos'.
// An old URL is matched as the page it redirects to: appForPath('/login') === 'admin'.
```

### Almacenamiento del navegador

```js
// src/lib/constants.js
export const PWA_DISMISSED_KEYS = {
  inquilinos: 'mayelewoo_pwa_dismissed_inquilinos', // ISO date of the last «Ahora no»
  admin: 'mayelewoo_pwa_dismissed_admin',
};
export const PWA_DISMISS_DAYS = 7;

// TOKEN_STORAGE_KEY ('mayelewoo_admin_token') does not change.
// Installed app: localStorage. Browser: sessionStorage.
```

### Service worker (`public/sw.js`)

- Caché `mayelewoo-pwa-v1`, con `/offline.html` y los íconos. Al activarse borra las cachés con otro nombre.
- Navegaciones (`request.mode === 'navigate'`): primero la red. Si falla, responde `/offline.html`.
- Todo lo demás (JS, CSS, imágenes, la API) pasa directo a la red, sin caché.
- El service worker se registra con scope `/` (cubre las dos apps), solo en el build de producción (`import.meta.env.PROD`).

### Textos de la interfaz

| Caso                     | Texto                                                                                        | Botones                 |
| ------------------------ | -------------------------------------------------------------------------------------------- | ----------------------- |
| Inquilinos, Android      | «Instalá Hostal Mayelewoo en tu celular para cargar medidores y vouchers sin buscar el link.» | «Instalar», «Ahora no» |
| Inquilinos, iPhone       | «Para instalar Hostal Mayelewoo, tocá Compartir y después “Agregar a inicio”.»               | «Ahora no»              |
| Admin, Android           | «Instalá Mayelewoo Admin para entrar al panel desde el celular.»                             | «Instalar», «Ahora no» |
| Admin, iPhone            | «Para instalar Mayelewoo Admin, tocá Compartir y después “Agregar a inicio”.»                | «Ahora no»              |
| `/offline.html`          | «Sin conexión. Revisá tu internet e intentá de nuevo.»                                       | «Reintentar»            |

## Plan de implementación

Todos los pasos son en `../Hostal_Mayelewoo_Frontend`.

1. Crear los íconos placeholder (SVG fuente y PNG), los dos manifests y `public/offline.html`. Agregar a `index.html` el `<link rel="manifest">` de inquilinos, `theme-color`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-title` y `apple-touch-icon`. Prueba manual: en Chrome DevTools → Application → Manifest se ven los dos manifests sin errores.
2. Crear `src/pwa/pwaApps.js` con `PWA_APPS` y `appForPath`, y `src/pwa/pwaHead.js` con `applyPwaHead(app)`, que cambia el manifest, el `apple-touch-icon` y el `apple-mobile-web-app-title` del `<head>`. Llamarlo en `src/main.jsx` antes del primer render, y en cada cambio de ruta desde un componente `PwaHead` en `App.jsx`. Tests unitarios.
3. Crear `public/sw.js` y registrarlo en `src/main.jsx` solo en producción. Agregar a `netlify.toml` y `vercel.json` el header `Cache-Control: no-cache` para `/sw.js`. Prueba manual: `npm run build && npm run preview`, cortar la red en DevTools y recargar muestra «Sin conexión».
4. Crear `src/pwa/installState.js`: `isStandalone()` (`display-mode: standalone` o `navigator.standalone`), `isIos()`, `isDismissed(app, now)` y `dismiss(app, now)`, con la regla de 7 días. Tests unitarios.
5. Crear `src/pwa/useInstallPrompt.js`: guarda el evento `beforeinstallprompt`, expone `install()` y escucha `appinstalled`. Crear `src/components/InstallBanner.jsx`, que decide si mostrarse con `installState` y la ruta, y usa los textos de la tabla. Montarlo en `App.jsx`. Tests del hook y del componente.
6. Crear `src/pages/AppHome.jsx` (`/app`) y agregarla a `PUBLIC_ROUTES`. En la app instalada, `/` redirige a `/app` y el link «Inicio» de `VOUCHERS_LINKS` y `CALCULATOR_LINKS` lleva a `/app`. Tests de la página y de las rutas, con los tests existentes en verde.
7. Crear `src/auth/tokenStorage.js` con `getToken()`, `setToken()` y `clearToken()`: usan `localStorage` en la app instalada y `sessionStorage` en el navegador, y `getToken()` descarta el token si su `exp` ya pasó. Usarlo en `AuthContext.jsx` y en `meterCalculations.js`, que hoy lee `sessionStorage` directo. En `Login.jsx`, una sesión vigente redirige a `/admin/dashboard`. Tests unitarios y de `AuthContext`, con los existentes en verde.
8. E2E (Playwright): el manifest correcto en una ruta de inquilinos y en una del admin; el banner con un `beforeinstallprompt` simulado; el banner con user agent de iPhone; «Ahora no» oculta el banner y no vuelve antes de 7 días; no hay banner en modo standalone emulado; `/` redirige a `/app` en standalone.
9. Documentar en el `README.md` del frontend la sección «PWA»: cómo instalar en Android y en iPhone, cómo reemplazar los íconos, y cómo probar el service worker en local.

## Criterios de aceptación

- [ ] En Chrome DevTools → Application → Manifest, `/app` muestra «Hostal Mayelewoo» y `/admin/login` muestra «Mayelewoo Admin», los dos sin errores de instalabilidad.
- [ ] En Android, desde Chrome, se instalan las dos apps y aparecen dos íconos distintos en la pantalla de inicio.
- [ ] La app de inquilinos abre en `/app`, con los botones «Medidores» y «Vouchers», que llevan a `/app/medidores` y a `/app/vouchers`.
- [ ] La app del admin sin sesión abre en `/admin/login`, y al iniciar sesión muestra el dashboard.
- [ ] La app del admin instalada, cerrada y vuelta a abrir antes de 24 h, muestra el dashboard sin pedir login.
- [ ] Con un token vencido, la app del admin pide login de nuevo, y no queda en el dashboard con errores de sesión.
- [ ] En el navegador (sin instalar), cerrar la pestaña cierra la sesión del admin, como hoy.
- [ ] En iPhone, desde Safari, «Compartir → Agregar a inicio» en `/app` crea el ícono «Mayelewoo», y en `/admin/login` crea el ícono «MW Admin». Cada uno abre su app sin la barra del navegador.
- [ ] En Android, en `/`, `/app`, `/app/vouchers` y `/app/medidores`, sale el banner de inquilinos con «Instalar» y «Ahora no», y «Instalar» abre el diálogo nativo.
- [ ] En iPhone, en esas mismas rutas, sale el banner con los pasos de «Compartir → Agregar a inicio».
- [ ] En `/admin/login` y en las páginas del admin sale el banner de «Mayelewoo Admin», y nunca el de inquilinos.
- [ ] En Android, con la app de inquilinos ya instalada, `/admin/login` sigue ofreciendo instalar «Mayelewoo Admin» (y al revés).
- [ ] Las URLs anteriores (`/vouchers`, `/calculator-medidor`, `/login`, `/dashboard`…) llevan a la página nueva.
- [ ] Dentro de una app instalada no sale ningún banner.
- [ ] «Ahora no», o cancelar el diálogo nativo, oculta el banner de esa app durante 7 días. Al día 8 vuelve a salir.
- [ ] En Android, después de desinstalar la app, el banner vuelve a salir en la próxima visita, si no se pulsó «Ahora no» en los últimos 7 días.
- [ ] Sin internet, abrir la app muestra «Sin conexión» con el botón «Reintentar».
- [ ] Con internet, los formularios de Vouchers y Medidores y el panel del admin funcionan igual que en el navegador.
- [ ] La suite de tests y los e2e del frontend pasan, y el `README.md` del frontend tiene la sección «PWA».

## Decisiones

- **Sí:** dos apps separadas («Hostal Mayelewoo» y «Mayelewoo Admin»). El inquilino nunca ve el admin, y el admin abre directo al panel.
- **No:** una sola app con el admin adentro. El admin tendría que navegar cada vez hasta el login.
- **Sí:** alcances separados, `/app` para inquilinos y `/admin` para el admin, moviendo las páginas bajo esos prefijos. Con la app de inquilinos instalada, Chrome en Android no ofrecía instalar la del admin, porque `/login` también caía dentro del alcance `/` de la app ya instalada ([web.dev](https://web.dev/articles/building-multiple-pwas-on-the-same-domain)).
- **No (corregido en la implementación):** las dos apps con scope `/` y distinto `id`. Era la primera versión de esta spec, y en un Android real impedía instalar la segunda app.
- **No:** un subdominio para el admin. Es lo que más recomienda Google, pero exige un segundo sitio en Netlify y cambiar el CORS del backend.
- **Sí:** las URLs anteriores redirigen a las nuevas, así no se rompen los links ya enviados. Quien ya instaló la app de inquilinos con la versión anterior la desinstala y la vuelve a instalar una vez.
- **Sí:** el manifest se elige según la ruta, antes del primer render y en cada cambio de ruta. iOS usa el manifest de la página desde la que se agrega a inicio.
- **Sí:** pantalla nueva `/app` con dos botones, en vez de abrir la landing pública. Deja libre `/inquilinos`, que la SPEC 03 reservó para una futura página del admin.
- **Sí:** banner inferior, no modal. No tapa los formularios de carga.
- **Sí:** «Ahora no» oculta el banner 7 días, guardado por app en `localStorage`.
- **No:** mostrarlo en cada visita (insistente) ni ocultarlo para siempre (no volvería a ofrecerse si desinstala la app).
- **Sí:** en Android se usa `beforeinstallprompt`. Chrome solo lo emite si la app no está instalada, y así se resuelve «si la borra, ofrecerla de nuevo».
- **Sí:** en iPhone se muestran los pasos a mano. iOS no tiene un botón de instalación ni avisa si la app ya está instalada, así que en Safari el banner puede salir aunque esté instalada (con la misma regla de 7 días).
- **Sí:** el banner del admin sale en `/admin/login` y en todas las páginas del admin.
- **Sí:** sesión del admin en `localStorage` solo dentro de la app instalada, hasta que vence el JWT (24 h). En iPhone, la app instalada borra `sessionStorage` al cerrarse y obligaría a iniciar sesión cada vez.
- **No:** `localStorage` también en el navegador. Ahí se mantiene el comportamiento actual.
- **Sí:** descartar el token vencido al abrir, leyendo su `exp`. Con sesiones de 24 h, sin esto el admin quedaría en el dashboard con errores 401.
- **Sí:** service worker mínimo con una pantalla «Sin conexión», sin caché del código ni de la API. Evita mostrar una versión vieja después de un deploy.
- **Sí:** archivos propios (manifests, `sw.js`, íconos), sin dependencias nuevas.
- **No:** `vite-plugin-pwa`. Maneja un solo manifest por defecto, y acá hacen falta dos.
- **Sí:** íconos placeholder con una «M» sobre `#152751`. El logo real se cambia reemplazando los PNG.
- **Sí:** los nombres cortos «Mayelewoo» y «MW Admin», para que entren bajo el ícono. Se pueden cambiar en los manifests.
- **Sí:** en la app de inquilinos instalada, `/` redirige a `/app` y «Inicio» lleva a `/app`, así el inquilino no cae en la landing pública.

## Riesgos

| Riesgo | Mitigación |
| ------ | ---------- |
| Dos apps en el mismo origen con alcances que se pisan: Android no ofrece instalar la segunda. | Alcances `/app` y `/admin`, que no se superponen. Un test comprueba que ninguna página pertenezca a las dos apps. |
| Chrome no detecta el cambio de manifest en una navegación interna del SPA. | El manifest se fija antes del primer render, según la URL de entrada. El inquilino y el admin llegan cada uno por su propia URL. El e2e comprueba el `href` del manifest y el criterio manual en Android lo confirma. |
| iOS abre la app en la página desde la que se agregó, no en `start_url`. | En standalone, `/` redirige a `/app`. En `/admin/login`, una sesión vigente redirige a `/admin/dashboard`. |
| En iPhone, la app instalada no comparte almacenamiento con Safari. | Es esperado. El admin inicia sesión una vez dentro de la app, y la regla de 7 días es independiente en cada lado. |
| Token del admin en `localStorage`: si alguien usa el celular desbloqueado, entra al panel. | Solo dentro de la app instalada, con un máximo de 24 h. «Cerrar sesión» lo borra. |
| `sw.js` en caché del CDN deja un service worker viejo. | Header `Cache-Control: no-cache` para `/sw.js` en Netlify y Vercel. El SW no guarda en caché el código de la app. |
| iOS anterior a 16.4 no lee el manifest. | `apple-touch-icon`, `apple-mobile-web-app-title` y `apple-mobile-web-app-capable` permiten igual agregarla a inicio, con ícono y nombre. |
| El rewrite del SPA (`/(.*)` → `/index.html`) tapa `sw.js` o los manifests. | Netlify y Vercel sirven primero los archivos que existen. Se verifica en el criterio de DevTools sobre el deploy. |

## Qué **no** incluye esta spec

- Notificaciones push.
- Carga sin conexión con sincronización posterior.
- Caché offline del código o de los datos.
- El logo definitivo.
- Publicación en Google Play o App Store.
- Detectar desde Safari si la app ya está instalada en iPhone.
- Envío del link de instalación desde el panel.
- Cambios en el backend.

Cada una de esas, si se hace, va en su propia spec.
