# Configurar pagos Yappy

El checkout integra el botón oficial de Yappy para pagos desde móvil. Las credenciales permanecen en el servidor de Cloudflare y nunca se envían al navegador.

## 1. Crear credenciales

En Yappy Comercial, crea/activa un Botón de Pago para el dominio que vas a probar. Guarda el **ID de comercio** y la **Clave secreta** generados allí. La guía oficial describe este paso y los endpoints: [Integración del Botón de Pago Yappy](https://www.yappy.com.pa/comercial/desarrolladores/boton-de-pago-yappy-nueva-integracion/).

## 2. Configurar el Worker de Bongo

En Cloudflare Dashboard → Workers & Pages → `bongo-outdoors-staging` → Settings → Variables and Secrets, añade:

- Secret `YAPPY_MERCHANT_ID`: ID de comercio.
- Secret `YAPPY_SECRET_KEY`: clave secreta de Yappy, sin modificar.
- Variable `YAPPY_MODE`: `sandbox` para pruebas o `production` para cobros reales. Si se omite, usa sandbox.
- Variable `YAPPY_DOMAIN`: URL exacta registrada en Yappy Comercial, por ejemplo `https://bongoutdoors.com`.
- Opcional en sandbox: `YAPPY_ALIAS`, teléfono de prueba registrado en Yappy, sin `+507`.

Tras guardar los valores, en el dashboard de Bongo activa **Yappy** en Ajustes → Métodos de pago. El método permanece oculto en checkout hasta que el ID y la clave estén configurados.

## 3. Notificación de pago

Configura en Yappy el callback que entrega el checkout:

`https://bongoutdoors.com/api/webhooks/yappy`

El endpoint verifica la firma HMAC SHA-256 con la clave secreta y confirma una reserva solo cuando Yappy notifica estado `E` (ejecutado). Los estados `R`, `C` y `X` quedan como rechazado, cancelado y expirado.

Para ensayar, cambia `YAPPY_MODE` a `sandbox`, usa las credenciales/alias de prueba y confirma que el callback configurado es accesible. Antes de cobrar a clientes reales, coloca credenciales de producción, dominio registrado y `YAPPY_MODE=production`.
