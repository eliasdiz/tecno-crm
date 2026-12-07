# Botón Bancolombia — integración directa por API

Investigado el 2026-12-03. Estado: **pendiente**. Mientras no haya credenciales de sandbox, el pago es por
transferencia directa y lo confirma el encargado (ver `src/lib/crm/orders.js`).

## Lo que dice Bancolombia (comercial)

- **Plata al instante**: "Tus clientes te pagan y recibes el dinero al instante" (página del producto).
- **Costo**: la página del producto dice "Sin costos", pero la FAQ de valores (16-jul-2026) publica una tarifa fija
  por transacción (sin IVA) para "Administra tu Negocio": $0–5.000 → $50 · hasta $20.000 → $300 · hasta $50.000 → $700 ·
  hasta $100.000 → $1.000 · hasta $500.000 → $2.000 · más de $500.000 → $2.500. Por API: "según negociación con el
  ejecutivo comercial". Un celular de $2.350.000 ≈ $2.975 con IVA (Wompi ≈ $75.000).
- Requisitos: persona natural o jurídica, cuenta de ahorros/corriente Bancolombia, clave dinámica activa, contacto técnico.

Fuentes: <https://www.bancolombia.com/negocios/productos/recaudos/boton-bancolombia> ·
<https://www.bancolombia.com/centro-de-ayuda/preguntas-frecuentes/valor-transferencias-boton-bancolombia> ·
<https://www.bancolombia.com/centro-de-ayuda/preguntas-frecuentes/requisitos-transferencias-boton-bancolombia>

## Documentación técnica (pública)

- API Market: <https://api-portal-external.apps.bancolombia.com/>
- Producto "Bancolombia Button" v4.0.1:
  <https://api-portal-external.apps.bancolombia.com/documentacion/productos/publicos/bancolombia-button>
- API "Transference Management" (OpenAPI):
  <https://api-portal-external.apps.bancolombia.com/api/public/bancolombia-button/public-partner/sb/4.0.1/bancolombia-button-transference-management>
- Soporte para desarrolladores: <https://soportedevs.bancolombia.com/hc/es-419>

### Autenticación
OAuth 2.0 *client credentials*. Scopes: `Transfer-Intention:write:app`, `Transfer-Intention:read:app`,
`Refund:write:app`. Headers en cada llamada: `accept: application/json`, `message-id: <UUID v4>`; algunos productos piden
además `X-IBM-Client-Id` / `X-IBM-Client-Secret`.

- Sandbox token: `https://gw-sandbox-qa.apps.ambientesbc.com/public-partner/sb/security/oauth-provider/oauth2/token`
- Base API (ruta relativa del contrato): `/v4/operations/cross-product/payments/payment-order`
  (la URL completa en sandbox es inferida: `https://gw-sandbox-qa.apps.ambientesbc.com/public-partner/sb/v4/...`)
- Producción: `gw-seguridad.apps.bancolombia.com/public-partner/production` (no verificado)

### Endpoints
| Operación | Método y ruta | Para qué |
|---|---|---|
| `transferRegistry` | `POST /transfer/action/registry` | Crea la intención de compra. Body `{ data: { commerceTransferButtonId, transferReference (≤100), transferAmount, commerceUrl, transferDescription?, confirmationURL? } }` → `{ data: { transferCode, redirectURL } }`. `redirectURL` = checkout del banco que se le manda al cliente. |
| `transferValidate` | `GET /transfer/{transferCode}/action/validate` | Estado: `transferState` (aprobado / pendiente / rechazado; en los ejemplos solo aparece `"pending"`). **Esta es la verificación "el banco dice que sí" sin depender del callback.** |
| refund | `POST /refund` | Reverso total o parcial. |
| health | `HEAD /health` | Monitoreo. |

`commerceTransferButtonId` lo asigna Bancolombia al vincular el comercio (ejecutivo comercial).

### No publicado
- Contrato del **callback** (payload, firma, uso de la "API Key para Callback"): solo existe el campo `confirmationURL`.
- Lista completa de `transferState`.
- Formato del archivo SFTP de conciliación (la FAQ pide SFTP:22 y firewall con IPs de "Sterling").

## Cómo pedir el sandbox (no es auto-registro)

Guía: <https://soportedevs.bancolombia.com/hc/es-419/articles/12467698138388--C%C3%B3mo-solicito-el-ingreso-a-Sandbox>

1. Solicitar acceso en Microsoft My Access con un correo Microsoft o Gmail, indicando la empresa y el producto
   (Bancolombia Button): <https://myaccess.microsoft.com/@bancolombia.onmicrosoft.com#/access-packages/58fc0633-64f3-4538-9150-d5955bc18e8f>
2. Bancolombia aprueba en < 24 h hábiles y avisa por correo.
3. Entrar al API Portal y configurar segundo factor.
4. En "Aplicaciones" crear la app → Client Id / Client Secret → suscribirla al producto Bancolombia Button.

En paralelo, con el **ejecutivo comercial**: vincular el comercio, tarifa por API y el `commerceTransferButtonId`
de producción.

## Plan de integración (cuando haya credenciales)
1. `src/lib/bancolombia.js`: token (cacheado), `registry()`, `validate()`.
2. En `enviar_datos_pago`: si el cliente tiene Bancolombia, crear la intención con `transferReference = PED-xxxx` y
   mandar el `redirectURL` junto con los datos de transferencia.
3. El worker consulta `validate` cada minuto para pedidos con `transferCode` pendiente y llena
   `payment.checks.bancoApi`. Si llega el callback, mejor; si no, la consulta basta.
4. El encargado sigue confirmando (tercera verificación).

## API de movimientos de la cuenta
No hay API corporativa "consultar abonos a mi cuenta". Lo más cercano es Open Finance *Account Information*
(`GET /open-banking/v1/deposits/accounts/{id}/transactions`), con consentimiento del titular; no está claro que aplique
al propio comercio. Por eso la segunda verificación será el **correo de abono** de Bancolombia (lectura de Gmail).
