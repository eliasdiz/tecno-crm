# Tecno CRM

CRM con IA **white-label** para tiendas de compra y venta de celulares. Cada tienda vive en
`midominio.com/<nombre-de-la-tienda>` y tiene su marca, su
landing con chat, su bot de WhatsApp y su panel. Sus datos van aparte. El agente cotiza con la tabla de precios de la
tienda, que se llena sola cada hora con las listas que mandan sus proveedores, y lleva la venta hasta el pago. El
encargado cierra y verifica. El super admin crea las tiendas y les da acceso.

## Stack

- Next.js 14 (App Router, JavaScript) + Tailwind: landing, panel y /admin, una sola app para todas las tiendas.
- MongoDB: tiendas, usuarios y, por tienda (`storeId`), leads, proveedores, precios y pedidos.
- `whatsapp-web.js`: WhatsApp vinculado con QR desde **Panel → WhatsApp**, con dos procesos por tienda:
  - `worker/whatsapp.js`: el bot (clientes).
  - `worker/proveedores.js`: lector de listas (y consultas a proveedores cuando un precio tiene dudas).
  - `worker/supervisor.js`: arranca y detiene los de todas las tiendas según el panel. Es lo que corre en la VPS.
- Despliegue: la web en Vercel; los WhatsApp en una VPS con Docker (ver "Producción").
- IA: Gemini o Claude (`AI_PROVIDER`), con herramientas.

## Arrancar en local

```bash
npm install
cp .env.local.example .env.local   # llena las variables (SUPERADMIN_EMAIL/PASSWORD, Mongo, IA, JWT_SECRET)
npm run seed                       # crea tu super admin y la tienda la-manzana (se puede repetir)
npm run llm:check                  # prueba IA + Mongo sin WhatsApp
npm run dev                        # http://localhost:3000/la-manzana (landing), /la-manzana/login, /login (tú), /admin
npm run supervisor                 # otra terminal: arranca los WhatsApp que vincules en Panel → WhatsApp
# o, a mano, una tienda a la vez (el QR sale en la consola):
npm run whatsapp -- --store la-manzana      # QR del número del bot
npm run proveedores -- --store la-manzana   # QR del WhatsApp donde llegan las listas
```

## Producción

- **Web → Vercel.** Se despliega con cada push a `main` si el repo está conectado al proyecto (o con `vercel --prod`).
  Variables: las de `.env.local.example` que usa la web, sin las de la semilla.
- **WhatsApp → VPS con Docker** (`Dockerfile`, `docker-compose.yml`). Lo despliega `.github/workflows/deploy-whatsapp.yml`.
  Antes de la primera vez:
  1. En la VPS: instalar Docker y darle al usuario SSH permiso para usarlo.
  2. En GitHub → Settings → Secrets → Actions: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` y `WHATSAPP_ENV` (el `.env`
     del servidor: `MONGODB_URI`, `MONGODB_DB`, `AI_PROVIDER`, `GOOGLE_API_KEY`, `GEMINI_MODEL`…).
  3. En MongoDB Atlas → Network Access: agregar la IP de la VPS.
  4. Correr el workflow (Actions → Deploy WhatsApp → Run workflow).
  5. En el panel de cada tienda → WhatsApp → Vincular, y escanear los QR.

  Revisar en la VPS: `cd ~/tecno-crm && docker compose logs -f whatsapp`.

- **Landing** (`/<tienda>`, por ejemplo `/la-manzana`). La dirección completa es `PUBLIC_BASE_URL/<tienda>`. Si
  la tienda tiene un dominio propio registrado en /admin (opcional), su landing también sale en la raíz de ese
  dominio. Todo su contenido está en la
  base y el dueño lo edita con formularios en el panel → **Mi página**: logo y color, negocio y horario, portada,
  catálogo con fotos, categorías, preguntas y reglas del asesor.
- **Login**: con correo y contraseña. Tú entras por `/login` y vas a /admin. Los usuarios de una tienda entran por
  `/<tienda>/login`, que lleva su marca y solo deja entrar a los de esa tienda, y van a /panel.
- **Super admin** (`/admin`): crea tiendas (con el nombre que va en la dirección) y dueños, y configura WhatsApp (modo prueba, números permitidos,
  encargado). El contenido de la página se edita en el panel → Mi página. "Entrar al panel" te deja ver el panel de cualquier tienda.
- **Panel** (`/panel`): el menú cambia según el rol. El dueño ve todo y crea vendedores en /panel/usuarios; el
  vendedor ve conversaciones y pagos.
- El chat web guarda la conversación en el servidor (`leads` con id `web-…`). Lo que el encargado le escriba desde el
  panel le aparece solo al visitante.

Escanea el QR desde **WhatsApp → Dispositivos vinculados → Vincular un dispositivo**. Cada sesión queda guardada en
`.wwebjs_auth/session-bot-<tienda>` y `session-listas-<tienda>`. No la subas a git: es como tener el teléfono abierto.

### Modo prueba (por tienda, en /admin)

Con el modo prueba activo (así nace toda tienda), el bot **solo** lee y escribe a los números permitidos y al
encargado. Todos los demás chats se ignoran, y nunca responde en grupos ni estados. A un número registrado como
proveedor nunca le contesta. Si el encargado escribe a mano en un chat, el bot se calla en ese chat mientras siga
activo: son los minutos de pausa de la tienda, y cada mensaje suyo los renueva.

### Lector de listas de proveedores

`npm run proveedores -- --store <id>` se vincula (con su propia sesión) al WhatsApp donde los proveedores mandan sus listas. Al
arrancar y luego cada `PRICE_SYNC_MINUTES` (60) mira los chats y canales de los proveedores activos del panel (para leer un canal, ese WhatsApp tiene que seguirlo). Cada mensaje
nuevo que traiga cifras, una foto, un PDF o un Excel (.xlsx/CSV) se lee con IA y actualiza `prices`. La misma lista reenviada no gasta IA
y solo renueva la fecha de los precios.

- **No envía nada ni marca chats como leídos.** Solo abre los chats de los números registrados en /proveedores.
- La primera vez lee las últimas `PRICE_SYNC_LOOKBACK_HOURS` (48) horas de cada proveedor.
- Con `npm run proveedores -- --store <id> --once` lee una vez y se cierra, para un cron del sistema en vez del proceso encendido.
- En /precios está la tabla: un renglón por producto y una columna por proveedor, con el más barato vigente marcado.
  Las preguntas de clientes que no estaban en las listas salen en el inicio del panel.
- No lee Excel ni grupos (todavía).

## Cómo funciona

```
WhatsApp de Andrés ─► worker/proveedores.js (cada hora, solo lee)
                        └─ chats y canales de proveedores ─► IA lee la lista (texto, foto, PDF, Excel) ─► tabla de precios

WhatsApp del bot ──► worker/whatsapp.js
              ├─ foto de cliente con pedido abierto ─► lee el comprobante ─► avisa al encargado
              └─ cliente ─► Agente A (ventas)
                              ├─ cotizar ─► tabla de precios: ¿precio de menos de 48 h? sí → precio con margen
                              │                                no → avisa al encargado, que responde a mano
                              ├─ registrar_intencion ─► puntaje 0–100; sobre el umbral avisa al encargado
                              ├─ enviar_datos_pago ─► crea PED-xxxx y manda el mensaje de pago armado
                              └─ pasar_a_encargado
Panel (Next) ─► outbox ─► worker envía
```

| Carpeta | Qué hay |
|---|---|
| `worker/supervisor.js` · `worker/link.js` · `src/lib/crm/whatsappLinks.js` | Vinculación desde el panel: el supervisor arranca los procesos; cada proceso reporta su QR, estado y latido (`waLinks`) |
| `worker/whatsapp.js` | Bot: conexión a WhatsApp, enrutamiento, modo prueba, envío de `outbox` |
| `worker/proveedores.js` | Lector de listas: lee cada hora los chats y canales de proveedores |
| `worker/consultas.js` · `src/lib/crm/supplierQueries.js` | Le confirma al proveedor un precio con dudas antes de cotizarlo (desde el WhatsApp del lector) |
| `src/lib/agents/salesAgent.js` | Agente A: prompt, herramientas, puntaje de intención |
| `src/lib/agents/receipts.js` | Lectura de comprobantes de transferencia |
| `src/lib/crm/priceLists.js` | Lectura de listas de proveedores con IA |
| `src/lib/crm/quotes.js` | Búsqueda de precio para el Agente A |
| `src/lib/crm/` | Además: leads, precios/proveedores, pedidos/pagos, mensajes, configuración |
| `src/lib/llm.js` | Capa Gemini/Claude (agente con herramientas + extracción a JSON) |
| `src/config/defaults.js` | Valores por defecto de una tienda nueva (configuración, WhatsApp, plantilla de landing) |
| `src/config/stores/la-manzana.js` | Semilla de la primera tienda (la usa `npm run seed`) |
| `src/lib/stores.js`, `session.js`, `permissions.js`, `users.js` | Multi-tienda: tiendas por ruta (`/<tienda>`), sesión, roles y usuarios |
| `src/app/admin/` | Super admin: tiendas, dominios, WhatsApp, contenido de marca, dueños |
| `src/app/panel/` | Panel: inicio, conversaciones, pagos, precios, proveedores, mi página, WhatsApp, usuarios, configuración |

## Pagos

Transferencia directa (sin pasarela). El Agente A manda el mensaje de pago configurado en /config con el código
del pedido. Verificaciones:

1. **Botón Bancolombia (API)**: pendiente del sandbox, ver `docs/BANCOLOMBIA_API.md`.
2. **Correo de abono de Bancolombia**: pendiente (lectura de Gmail).
3. **Encargado**: lo ve en la app del banco y confirma en /pagos. Solo esta pasa el pedido a "pagado".

## Decisiones y pendientes

- `docs/DECISIONES.md`: arquitectura y registro de decisiones (con fecha y porqué). Actualízalo con cada cambio de rumbo.
- `docs/PLAN.md`: lo que falta.
