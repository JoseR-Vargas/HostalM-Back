# SPEC 20 — Recibos que no bloquean el envío ni las cargas del inquilino

> **Estado:** Implementado
> **Depende de:** SPEC 16, SPEC 19
> **Fecha:** 2026-12-26
> **Objetivo:** Guardar un recibo para la app nunca demora el envío más de 5 segundos, y un fallo al leer los recibos no le saca al inquilino sus mediciones y vouchers.

## Por qué existe esta spec

La revisión de la SPEC 19 marcó dos advertencias de resiliencia:

1. `POST /api/comprobantes/enviar` responde recién cuando termina de guardar el recibo en MongoDB, que es después de enviar el correo. Si la base está lenta, el admin espera aunque el correo ya salió. Si el navegador corta antes de la respuesta, el admin cree que falló y reintenta, y el inquilino recibe el correo dos veces.
2. `GET /api/auth/inquilinos/me/cargas` lee los recibos junto con las mediciones y los vouchers. Si fallan las consultas de recibos, falla el endpoint entero y el inquilino deja de ver también sus mediciones y vouchers.

## Alcance

**Incluye:**

- El envío espera el guardado como máximo 5 segundos (`GUARDADO_TIMEOUT_MS = 5000`). Si no terminó a tiempo, responde `201` con `guardado: false` y deja un aviso en el log.
- El guardado que superó el límite sigue en curso. Si termina bien, el recibo queda en la app aunque la respuesta haya dicho `guardado: false`.
- En `me/cargas`, si falla la lectura de recibos de un tipo, esa lista vuelve vacía y el error queda en el log. Las mediciones, los vouchers y la otra lista no cambian.
- Tests y `README.md`.

**No incluye:**

- Cancelar el guardado que superó el límite.
- Evitar el correo duplicado cuando el admin reintenta. El límite solo lo hace menos probable.
- Avisar en la interfaz que la lista de recibos no se pudo leer.
- Cambios en el frontend.

## Modelo de datos

Esta spec no agrega datos. Reusa `comprobantes_enviados` de la SPEC 19.

## Plan de implementación

1. `ComprobantesEnviadosService.guardarConLimite(envio)`: corre `guardar` y responde `false` si no terminó en 5 segundos. El controller lo usa en lugar de `guardar`. Tests con temporizadores falsos: a tiempo, fuera de tiempo y el aviso en el log.
2. `recibosDeEstadia`: si la consulta falla, devuelve `[]` y registra el error. Test: la consulta de recibos falla y `me/cargas` igual devuelve mediciones y vouchers.
3. `README.md`: el límite de 5 segundos y la lista vacía ante un fallo.

## Criterios de aceptación

- [ ] Un guardado que tarda más de 5 segundos responde `201` con `guardado: false` a los 5 segundos.
- [ ] Un guardado a tiempo sigue respondiendo `guardado: true`.
- [ ] Si falla la consulta de recibos de alquiler, `me/cargas` devuelve `recibosAlquiler: []` y el resto de las listas completas.
- [ ] Los tests existentes siguen pasando.

## Decisiones

- **Sí:** un límite de 5 segundos. Guardar un PDF de 5 MB tarda mucho menos en condiciones normales, y es lo que un admin espera tras ver salir el correo.
- **No:** guardar en segundo plano y responder enseguida. `guardado` dejaría de decir si el recibo quedó en la app.
- **Sí:** no cancelar el guardado lento. GridFS no ofrece una cancelación segura a mitad de la subida, y un recibo guardado tarde no hace daño.
- **Sí:** la lista vacía ante un fallo, sin aviso en la interfaz. Mantiene el contrato de la SPEC 16 y el frontend no cambia.
- Definida rápido desde la revisión de la SPEC 19, con el visto bueno del usuario a los puntos 1 y 2 («me parece que esta bien im´plemtentar el puno 1 y 2»), sin una ronda de preguntas aparte.
