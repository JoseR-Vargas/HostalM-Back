# Backend Mayelewoo (NestJS)

Guía rápida para levantar el backend en local y conectarlo con el frontend estático incluido en `../mayelewoo`.

## 1. Requisitos

- Node.js 18+ (recomendado 18 LTS)
- npm 9+
- Acceso a una base MongoDB (puede ser Atlas o local)

## 2. Clonar e instalar dependencias

```bash
npm install
```

## 3. Variables de entorno (`.env`)

Ejemplo mínimo para desarrollo local (crear/ajustar `.env` en la carpeta raíz del backend):

```env
NODE_ENV=development
PORT=3000
MONGO_URI=mongodb://localhost:27017/mayelewoo
JWT_SECRET=dev_secret_key_change_me
ADMIN_EMAIL=admin@mayelewoo.com
ADMIN_PASSWORD=admin123
FRONTEND_URL=http://localhost:5500
GMAIL_USER=hostal@gmail.com
GMAIL_APP_PASSWORD="abcd efgh ijkl mnop"
MAIL_FROM="Hostal Mayelewoo <hostal@gmail.com>"
SEDE_PRINCIPAL_DIRECCION="Calle Ejemplo 123, Ciudad"
```

Notas:
- `ADMIN_EMAIL` y `ADMIN_PASSWORD` se usan una sola vez al iniciar para crear el usuario admin si no existe.
- Si usas MongoDB Atlas coloca allí la URL completa (con usuario y contraseña).
- `FRONTEND_URL` ayuda a CORS en producción; en desarrollo CORS está abierto (`origin: true`).
- `SEDE_PRINCIPAL_DIRECCION` es opcional. Al iniciar, si no existe la sede principal, se crea «Hostal Mayelewoo» con esa dirección (o `Dirección pendiente` si la variable no está). No se vuelve a crear aunque el admin la renombre.
- Al iniciar, las unidades guardadas con la sede como texto (creadas antes de la corrección del tipo) se convierten una sola vez a ObjectId. Si no hay ninguna, no se modifica nada.
- `JWT_SECRET` firma el token del login y lo valida `JwtAuthGuard` (`src/auth/guards/jwt-auth.guard.ts`) en los endpoints protegidos.
- `GMAIL_USER` y `GMAIL_APP_PASSWORD` habilitan el envío de comprobantes por email desde una cuenta de Gmail (SMTP `smtp.gmail.com:587`, no hace falta dominio propio). La contraseña es una [contraseña de aplicación](https://myaccount.google.com/apppasswords), que requiere la verificación en 2 pasos activada; no es la contraseña normal de la cuenta. `MAIL_FROM` es opcional (por defecto `"Hostal Mayelewoo" <GMAIL_USER>`). `MAIL_REPLY_TO` es opcional (por defecto `GMAIL_USER`). Los primeros correos de una cuenta nueva suelen caer en Spam: marcalos como «No es spam» y agregá el remitente a contactos. Si falta `GMAIL_USER` o `GMAIL_APP_PASSWORD`, `POST /api/comprobantes/enviar` responde 503 (`Envío de correo no configurado`) y el resto de la API sigue funcionando. Gmail limita a unos 500 envíos por día.

## 4. Ejecutar en desarrollo

```bash
npm run start:dev
```

La API quedará en: `http://localhost:3000/api`

Rutas útiles:
- Salud: `GET http://localhost:3000/health`
- Login: `POST http://localhost:3000/api/auth/login`
- Vouchers: `POST http://localhost:3000/api/vouchers` (FormData) / `GET /api/vouchers`
- Contadores: `POST http://localhost:3000/api/contadores` (FormData) / `GET /api/contadores`
- Archivos subidos: `http://localhost:3000/uploads/...`
- Enviar comprobante por email: `POST http://localhost:3000/api/comprobantes/enviar` (requiere `Authorization: Bearer <access_token>` del login)
  - `multipart/form-data` con `file` (PDF, máximo 5 MB), `tipo` (`pago` o `servicios`), `destinatarios` (1 o 2 emails; repetir el campo para el segundo), `cliente` y `periodo`.
  - Respuestas: `201` enviado (`data.id` es el `messageId` del correo), `400` validación, `401` sin token o token inválido, `502` Gmail rechazó el envío o falló la conexión (`No se pudo enviar el correo`), `503` email no configurado.
- Sedes y unidades (todas requieren `Authorization: Bearer <access_token>`, body JSON):
  - `GET /api/sedes`: todas las sedes, activas e inactivas, cada una con sus `unidades`. La principal va primero.
  - `POST /api/sedes` con `{ nombre, direccion }` → `201`.
  - `PATCH /api/sedes/:id` con `{ nombre?, direccion?, activa? }` → `200`. `activa: false` desactiva la sede sin borrarla.
  - `POST /api/sedes/:id/unidades` con `{ tipo, identificador }` (`tipo`: `habitacion` o `apartamento`; `identificador`: «3», «2A»…) → `201`.
  - `PATCH /api/unidades/:id` con `{ tipo?, identificador?, activa? }` → `200`.
  - Errores: `400` validación o id inválido, `401` sin token, `404` (`Sede no encontrada` / `Unidad no encontrada`), `409` (`Ya existe una sede con ese nombre`, `Ya existe Apartamento 2A en esta sede`, `La sede está inactiva`). Los nombres de sede y los identificadores no distinguen mayúsculas.
  - Cada unidad de `GET /api/sedes` trae `inquilino`: el inquilino vigente (`_id`, `nombre`, `apellido`, `dni`, `email`, `email2` o `null`, `fechaEntrada`) o `null`.
  - Desactivar una unidad ocupada responde `409` (`La unidad tiene un inquilino; liberala antes de desactivarla`), y una sede con unidades ocupadas también (`La sede tiene unidades ocupadas; liberalas antes de desactivarla`).
- Inquilinos (requieren `Authorization: Bearer <access_token>`, body JSON). Hay un registro por estadía; el inquilino vigente es el que no tiene `fechaSalida`.
  - `POST /api/unidades/:id/inquilino` con `{ nombre, apellido, dni, email, email2?, fechaEntrada? }` → `201`. `fechaEntrada` es `YYYY-MM-DD` y, si falta, es hoy.
  - `PATCH /api/inquilinos/:id` con `{ nombre?, apellido?, dni?, email?, email2?, fechaEntrada? }` → `200`. `email2: ''` quita el segundo correo.
  - `POST /api/inquilinos/:id/liberar` con `{ fechaSalida? }` (por defecto, hoy) → `200`. Cierra la estadía y la unidad queda disponible.
  - Una unidad tiene a lo sumo un inquilino vigente, y el DNI no se repite entre inquilinos vigentes. El DNI se compara sin puntos, espacios ni guiones.
  - Errores: `400` (validación, `null`, id inválido, `El segundo correo debe ser distinto del primero`, `La fecha de salida no puede ser anterior a la de entrada`), `401` sin token, `404` (`Unidad no encontrada` / `Inquilino no encontrado`), `409` (`La unidad ya tiene un inquilino`, `Ya hay un inquilino vigente con ese DNI`, `La unidad está inactiva`, `La sede está inactiva`, `La estadía ya terminó`).

## 5. Conectar con el frontend

El frontend (carpeta `../mayelewoo`) es HTML/JS estático que detecta si está en `localhost` y usa automáticamente `http://localhost:3000`.

Opciones para servir el frontend:
1. Abrir directamente los HTML (login, vouchers, etc.) en el navegador (funciona, pero algunas APIs pueden bloquear ciertas features si se abre con `file://`).
2. Servir con un server estático simple (recomendado):
	 ```bash
	 # Dentro de la carpeta frontend
	 npx serve . --listen 5500
	 # o
	 python3 -m http.server 5500
	 ```
	 Luego navegar a: `http://localhost:5500/login.html`

Los scripts del frontend ya construyen la URL base según hostname:
- `login.js` -> `${origin}:3000/api`
- `vouchers.js` -> `${origin}:3000/api/vouchers` (añade `/api` internamente)
- `contadores-luz.js` -> `${origin}:3000/api`

## 6. Credenciales iniciales

Al primer arranque se crea el usuario admin definido en `.env` si no existe.

```json
{
	"email": "admin@mayelewoo.com",
	"password": "admin123"
}
```

## 7. Subida de imágenes

- Vouchers: campo `files` (múltiples) → carpeta `uploads/vouchers`
- Contadores: campo `fotoMedidor` (uno) → carpeta `uploads/contadores`
- Acceso público vía `http://localhost:3000/uploads/...`

## 8. Producción (Render / Docker)

Build:
```bash
npm run build
NODE_ENV=production node dist/main.js
```

En Docker (ejemplo simplificado):
```bash
docker build -t mayelewoo-back .
docker run -p 3000:3000 --env-file .env mayelewoo-back
```

## 9. Problemas comunes

| Problema | Causa | Solución |
|----------|-------|----------|
| 401 al loguear | Admin no creado | Revisar `.env` y reiniciar servidor |
| CORS bloquea peticiones | Front no en whitelist en producción | Añadir URL a `allowedOrigins` en `main.ts` o setear `FRONTEND_URL` |
| 413 Payload Too Large | Imagen excede límites | Ver límites en `main.ts` y multer en controladores |
| Cannot connect Mongo | URI incorrecta/firewall | Probar conexión con `mongosh` |

## 10. Tests

```bash
npm test
```

## 11. Estructura rápida

```
src/
	auth/ (login JWT y creación admin inicial)
	contadores/ (mediciones de luz)
	vouchers/ (registro de vouchers)
	uploads/ (archivos públicos)
```

## 12. Próximos pasos sugeridos

- Añadir protección JWT a rutas administrativas
- Paginación y filtros en listados grandes
- Endpoint para reintento de subida offline
- Logs estructurados (pino)

---
Documentación generada para apoyo de desarrollo local.

