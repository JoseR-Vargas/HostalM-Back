# SPEC 01 — Envío de comprobantes por email

> **Estado:** Aprobado
> **Depende de:** —
> **Fecha:** 2026-12-19
> **Objetivo:** Al generar un comprobante de pago o de servicios, el PDF se descarga en el navegador y además se envía por email a uno o dos destinatarios opcionales.

## Por qué existe esta spec

Hoy los comprobantes (`/comprobante-pago` y `/comprobante-servicios`) se generan solo en el navegador con `html2pdf.js` (`Hostal_Mayelewoo_Frontend/src/lib/pdf.js`). El backend no envía correos. El único guard JWT existente es `src/auth/guards/jwt-auth.guard.ts`, usado por `calculos-medidor`.

Esta spec cubre los dos repositorios:

- **Backend** (este repo): un endpoint nuevo que recibe el PDF ya generado y lo envía desde la cuenta de Gmail del hostal.
- **Frontend** (`../Hostal_Mayelewoo_Frontend`): campos de correo en los dos formularios, más la subida del mismo PDF que se descarga.

El endpoint nuevo se protege con ese mismo guard JWT. Un endpoint público que envía correos a cualquier dirección serviría para mandar spam desde nuestro dominio.

## Alcance

**Incluye:**

- Endpoint `POST /api/comprobantes/enviar` en un módulo nuevo `src/comprobantes/`.
- Envío por SMTP de Gmail (nodemailer, `smtp.gmail.com:587`, contraseña de aplicación) con el PDF adjunto.
- Protección del endpoint con el `JwtAuthGuard` existente (`src/auth/guards/jwt-auth.guard.ts`).
- Variables de entorno nuevas: `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAIL_FROM` (opcional) y `MAIL_REPLY_TO` (opcional).
- Asunto y cuerpo fijos según el tipo de comprobante (`pago` | `servicios`).
- En los dos formularios del frontend: inputs fijos «Correo destinatario» y «Correo destinatario 2 (opcional)», ambos opcionales.
- Al hacer clic en el botón de generar: el PDF se descarga siempre y, si hay al menos un correo, se envía.
- Si el envío falla, la descarga ya ocurrió y se muestra un aviso de error.
- Tests unitarios y de controlador en el backend, y tests de las dos páginas y de la librería en el frontend.
- Documentar las variables de entorno nuevas y el endpoint en el `README.md` del backend.

**Fuera de alcance (para specs futuras):**

- Guardar en MongoDB un historial de los comprobantes enviados.
- Asunto o mensaje editables desde el formulario.
- Proteger con JWT los endpoints existentes (`vouchers`, `contadores`, `calculos-medidor`).
- Rate limiting.
- Más de dos destinatarios, CC o BCC.
- Generar el PDF en el backend.
- Reintentos automáticos o cola de envíos.
- Plantillas HTML elaboradas para el cuerpo del correo.

## Modelo de datos

Esta funcionalidad no agrega colecciones ni schemas de MongoDB.

### Contrato del endpoint

`POST /api/comprobantes/enviar`

- Header: `Authorization: Bearer <access_token>` (el token de `POST /api/auth/login`).
- Body: `multipart/form-data`.

| Campo           | Tipo                        | Regla                                                                              |
| --------------- | --------------------------- | ---------------------------------------------------------------------------------- |
| `file`          | archivo                     | Obligatorio. `application/pdf`. Máximo 5 MB.                                       |
| `tipo`          | string                      | Obligatorio. `pago` o `servicios`.                                                 |
| `destinatarios` | string (campo que se repite) | Obligatorio. Entre 1 y 2 emails válidos. Los duplicados se descartan.              |
| `cliente`       | string                      | Obligatorio, no vacío. Se usa en el asunto.                                        |
| `periodo`       | string                      | Obligatorio, no vacío. Se usa en el asunto.                                        |

```ts
// src/comprobantes/dto/enviar-comprobante.dto.ts (shape)
export class EnviarComprobanteDto {
  tipo: 'pago' | 'servicios';
  destinatarios: string[]; // 1..2, @IsEmail each, deduplicated
  cliente: string;
  periodo: string;
}
```

Respuestas:

| Caso                                                  | Status | Body                                                                         |
| ----------------------------------------------------- | ------ | ---------------------------------------------------------------------------- |
| Enviado                                               | 201    | `{ success: true, message: 'Comprobante enviado', data: { id: '<messageId>' } }` |
| Falta el token o no es válido                         | 401    | Respuesta estándar de Nest.                                                  |
| Validación (campos, más de 2 emails, no es PDF, más de 5 MB) | 400 | `{ success: false, message: '<motivo>' }` o la respuesta estándar de `ValidationPipe`. |
| `GMAIL_USER` o `GMAIL_APP_PASSWORD` no configuradas   | 503    | `{ success: false, message: 'Envío de correo no configurado' }`              |
| Gmail rechaza el envío o hay un fallo de red          | 502    | `{ success: false, message: 'No se pudo enviar el correo' }`                 |

### Contenido del correo

- **From:** valor de `MAIL_FROM`; si no está, `"Hostal Mayelewoo" <GMAIL_USER>`. Gmail envía siempre desde la cuenta autenticada.
- **Reply-To:** valor de `MAIL_REPLY_TO`; si no está, `GMAIL_USER`.
- **To:** `destinatarios`.
- **Asunto:**
  - `pago` → `Hostal Mayelewoo – Comprobante de pago {periodo} – {cliente}`
  - `servicios` → `Hostal Mayelewoo – Comprobante de servicios {periodo} – {cliente}`
- **Cuerpo (español), en texto plano y en HTML con el mismo contenido:** saludo con el cliente, «Adjuntamos su comprobante de {pago|servicios} correspondiente al período {periodo}.», aviso de que puede responder el correo y la firma «Hostal Mayelewoo». En el HTML, `cliente` y `periodo` se escapan.
- La versión HTML, el `Reply-To` y el nombre del hostal en el asunto reducen la probabilidad de que Gmail lo clasifique como spam; no la eliminan.
- **Adjunto:** el `file` recibido, con su nombre original (el mismo nombre de la descarga).

### Variables de entorno nuevas

```env
GMAIL_USER=hostal@gmail.com
GMAIL_APP_PASSWORD="abcd efgh ijkl mnop"
# Opcional
MAIL_FROM="Hostal Mayelewoo <hostal@gmail.com>"
MAIL_REPLY_TO=hostal@gmail.com
```

### Frontend: estado del formulario

Los dos formularios agregan dos claves a `values`:

```js
{ ...existing, email1: '', email2: '' }
```

Reglas de validación (en `src/lib/receipts.js`):

- `email1` y `email2` son opcionales.
- Un valor no vacío debe ser un email válido.
- Si los dos son iguales, se envía uno solo.

## Plan de implementación

### Backend (este repo)

1. Instalar `nodemailer` y agregar `GMAIL_USER`, `GMAIL_APP_PASSWORD` y `MAIL_FROM` al ejemplo de `.env` del `README.md`.
2. Reutilizar el `JwtAuthGuard` existente (`src/auth/guards/jwt-auth.guard.ts`, Bearer + `JWT_SECRET`), registrado como provider del módulo nuevo igual que en `CalculosMedidorModule`. Ningún endpoint existente cambia. Test: sin token, con token de otro secreto, vencido o con esquema distinto de `Bearer` responde 401.
3. Crear `src/comprobantes/mail.service.ts`, que envía con nodemailer por el SMTP de Gmail mediante un método `sendReceipt({ to, subject, text, attachment })`. Espera el envío antes de responder y corta a los 10 s. Si faltan las variables de entorno, lanza `ServiceUnavailableException`. Si Gmail falla, lanza `BadGatewayException`. Tests unitarios con nodemailer mockeado.
4. Crear `src/comprobantes/dto/enviar-comprobante.dto.ts` y una función pura que arma el asunto y el cuerpo según `tipo`, `cliente` y `periodo`. Test unitario de los dos asuntos.
5. Crear `src/comprobantes/comprobantes.controller.ts` con `POST comprobantes/enviar`, `@UseGuards(JwtAuthGuard)`, `FileInterceptor('file')` en memoria con límite de 5 MB, validación de mimetype `application/pdf`, normalización de `destinatarios` (string o array; trim, deduplicación, de 1 a 2) y llamada a `MailService`. Crear `src/comprobantes/comprobantes.module.ts` y registrarlo en `AppModule`. Tests de controlador para 201, 400, 401, 502 y 503 con `MailService` mockeado.
6. Documentar el endpoint en la sección «Rutas útiles» del `README.md`.

### Frontend (`../Hostal_Mayelewoo_Frontend`)

7. En `src/lib/pdf.js`: separar la generación del PDF de la descarga, de modo que se genera un `Blob` una sola vez y ese mismo `Blob` se descarga. La firma pública de `downloadPdf` y el comportamiento actual se mantienen, y los tests existentes de `pdf.test.js` siguen en verde.
8. En `src/lib/useReceiptPdf.js`: hacer que `generate` devuelva el `Blob` generado. Los dos usos actuales siguen funcionando sin cambios.
9. Agregar en `src/lib/` una función `sendReceiptEmail({ token, blob, filename, tipo, destinatarios, cliente, periodo })`. Usa el cliente HTTP existente (`apiClient.js` / `apiConfig.js`), arma el `FormData` y hace `POST /api/comprobantes/enviar` con el header Bearer. Tests con `fetch` mockeado para éxito y error.
10. En `src/lib/receipts.js`: agregar la validación de `email1` y `email2` a `validatePaymentReceipt` y `validateServicesReceipt`, y un helper que devuelve la lista de destinatarios sin vacíos ni duplicados. Tests.
11. En `ComprobantePago.jsx`: agregar los dos inputs de correo y extender `handleGenerate` a este orden: validar, generar y descargar, y luego enviar solo si hay destinatarios. Mientras se envía, el botón muestra «Enviando correo...». Al terminar, mostrar «Comprobante enviado a {emails}» o «El PDF se descargó, pero no se pudo enviar el correo». Tests de la página.
12. Hacer en `ComprobanteServicios.jsx` el mismo cambio que en el paso 11, con `tipo: 'servicios'`. Tests de la página.

## Criterios de aceptación

- [ ] `POST /api/comprobantes/enviar` sin header `Authorization` responde 401.
- [ ] Con un token válido, un PDF, `tipo=pago`, 1 destinatario, `cliente` y `periodo`, responde 201 y el correo sale con un adjunto con el nombre original del archivo.
- [ ] Con 3 destinatarios responde 400 y no se envía ningún correo.
- [ ] Con un email inválido en `destinatarios` responde 400.
- [ ] Con un archivo que no es `application/pdf` responde 400.
- [ ] Con un archivo de más de 5 MB responde 400.
- [ ] Sin `GMAIL_USER` o sin `GMAIL_APP_PASSWORD` responde 503 con `Envío de correo no configurado`.
- [ ] Si Gmail falla, responde 502 con `No se pudo enviar el correo`.
- [ ] El asunto es `Hostal Mayelewoo – Comprobante de pago {periodo} – {cliente}` para `pago` y `Hostal Mayelewoo – Comprobante de servicios {periodo} – {cliente}` para `servicios`.
- [ ] Los endpoints existentes (`vouchers`, `contadores`, `calculos-medidor`, `auth`) mantienen su autenticación actual, sin cambios.
- [ ] En `/comprobante-pago` y `/comprobante-servicios` aparecen los inputs «Correo destinatario» y «Correo destinatario 2 (opcional)».
- [ ] Si los dos correos están vacíos, el clic descarga el PDF y no hace ninguna petición a `/api/comprobantes/enviar`.
- [ ] Con 1 o 2 correos válidos, el clic descarga el PDF y envía ese mismo PDF a esos destinatarios.
- [ ] Un correo con formato inválido muestra un error de validación y no se descarga ni se envía nada.
- [ ] Si los dos correos son iguales, se envía una sola dirección.
- [ ] Si el envío falla, el PDF ya se descargó y se muestra «El PDF se descargó, pero no se pudo enviar el correo».
- [ ] Si el envío funciona, se muestra «Comprobante enviado a {emails}».
- [ ] `npm test` pasa en el backend y la suite de tests pasa en el frontend.
- [ ] El `README.md` del backend documenta `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAIL_FROM` y el endpoint nuevo.

## Decisiones

- **Sí:** nodemailer con el SMTP de Gmail y una contraseña de aplicación. Es gratis, no necesita comprar ni verificar un dominio y es el mismo patrón que ya funciona en BookingApp. El backend corre en Vercel, que solo bloquea el puerto 25, así que el 587 está disponible.
- **No (cambiado el 2026-12-19):** Resend. Requería un dominio verificado para enviar a cualquier destinatario. Se había elegido con la premisa equivocada de que el hosting era Render y bloqueaba SMTP.
- **No:** Brevo. Es equivalente a Resend y tiene un SDK más pesado.
- **Sí:** el frontend genera el PDF y lo sube, así el adjunto es idéntico a la descarga y la plantilla queda en un solo lugar.
- **No:** regenerar el PDF en el backend, porque duplicaría la plantilla y sumaría una librería de PDF.
- **Sí:** los correos son opcionales, así el flujo actual (solo descargar) no cambia.
- **Sí:** la descarga ocurre antes del envío y no depende de él. Un fallo de correo nunca bloquea el comprobante local.
- **Sí:** JWT del login admin en este endpoint, porque un endpoint público de envío de correos es un relay de spam.
- **Sí:** reutilizar el `JwtAuthGuard` existente (`src/auth/guards/jwt-auth.guard.ts`). Se descubrió durante la implementación; una segunda estrategia de passport duplicaría el mismo control con otra forma.
- **No:** proteger ahora los endpoints existentes, porque cambiaría el comportamiento de otras pantallas. Queda para otra spec.
- **No:** público con rate limit. Seguiría expuesto y necesitaría infraestructura nueva.
- **Sí:** dos inputs fijos, porque la validación por campo es simple y los errores son claros.
- **No:** un input separado por comas, ni un botón «Agregar otro».
- **Sí:** asunto y cuerpo fijos por tipo, y remitente desde `MAIL_FROM` o, si no está, desde la cuenta de Gmail.
- **No:** asunto o mensaje editables.
- **No:** historial en MongoDB. Queda para otra spec.
- **Sí:** una sola spec en el backend que cubre los dos repos, así el contrato del endpoint vive en un solo lugar.
- **Sí:** límite de 5 MB para el PDF, porque un comprobante A4 de una página pesa mucho menos y el límite corta abusos.

## Riesgos

| Riesgo                                                                                        | Mitigación                                                                                                                                          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail exige verificación en 2 pasos para crear la contraseña de aplicación y limita a unos 500 envíos por día. | Activar la verificación en 2 pasos en la cuenta del hostal y generar la contraseña de aplicación. El volumen de comprobantes está muy por debajo del límite. |
| El SMTP de Gmail tarda o se cuelga desde una función serverless. | El envío se espera antes de responder y los timeouts de 10 s lo convierten en un 502. La descarga del PDF no se afecta. |
| El token expira (24 h) mientras el admin tiene el formulario abierto.                         | El envío devuelve 401. La descarga ya ocurrió y se muestra el aviso de error de envío.                                                              |
| Cold start del backend en Vercel, con un envío lento.                                         | El botón muestra «Enviando correo...». El PDF ya está descargado, así que el usuario no pierde nada.                                                 |
| Separar la generación de la descarga en `pdf.js` rompe el posicionamiento del PDF, que ya tuvo bugs. | Mantener `TEMPLATE_CAPTURE_STYLE` y `PDF_OPTIONS` sin cambios, y no cambiar lo que se captura. Los tests existentes de `pdf.test.js` deben seguir pasando. |
| Faltan las variables de entorno en producción.                                                | El endpoint responde 503 con un mensaje explícito y el frontend muestra el aviso. La descarga no se afecta.                                          |

## Qué **no** incluye esta spec

- Historial de comprobantes enviados en MongoDB.
- Asunto o mensaje editables.
- JWT en los endpoints existentes.
- Rate limiting.
- Más de dos destinatarios, CC o BCC.
- Generación del PDF en el backend.
- Reintentos o cola de envíos.

Cada uno de estos puntos, si se hace, va en su propia spec.
