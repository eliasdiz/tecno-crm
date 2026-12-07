# Decisiones y arquitectura

Registro vivo del proyecto. Cada decisión lleva su fecha y el porqué, para no volver a discutir lo que ya se
decidió y para saber qué revisar si cambia el contexto. Lo que falta por hacer está en `PLAN.md`.

Plataforma **white-label** de CRM con IA para tiendas de celulares. El super admin (Elias) da acceso a las
tiendas que quiera; cada una sale con su propia marca y no ve nada de las demás. Primera tienda: **La Tienda de la
Manzana** (Andrés), Medellín.

---

## Arquitectura actual

```
                         ┌──────────── MongoDB (Atlas, base tecno-crm) ─────────────┐
                         │ stores · users                                           │
                         │ todo lo demás lleva storeId: leads · orders · suppliers ·│
                         │ prices · priceHistory · supplierMessages · priceSyncRuns │
                         │ · priceMisses · outbox · alerts · settings(_id=storeId)  │
                         └───────▲──────────────────▲──────────────────▲────────────┘
                                 │                  │                  │
 Por cada tienda (procesos con --store <id>, cada uno con su sesión de WhatsApp):
   WhatsApp del dueño ──► worker/proveedores.js  (cada hora, solo lee listas → prices)
   WhatsApp del bot   ──► worker/whatsapp.js ──► Agente A (cotizar, intención, pago, encargado)

 Next.js (una sola app para todas las tiendas):
   midominio.com/<tienda>        landing con su marca + chat web (mismo Agente A)
   midominio.com/<tienda>/login  login con su marca (solo sus usuarios)
   midominio.com/panel           panel de la tienda de la sesión (dueño, vendedor)
   midominio.com/admin           super admin: tiendas, WhatsApp, contenido, dueños
   (opcional) dominio propio de una tienda → su landing en la raíz
```

| Pieza | Qué hace |
|---|---|
| `src/lib/stores.js` | Tiendas: crear y editar, `getPublicStore(slug)` para `/<tienda>`, `getStoreByDomain` para el dominio propio opcional, `storeUrl` y los nombres reservados |
| `src/lib/session.js` | `requirePanel(permiso)`: usuario activo, tienda de la sesión y permiso. La usan todas las páginas y acciones |
| `src/lib/permissions.js` | Roles y permisos (superadmin, dueno, vendedor) y el menú del panel |
| `src/lib/users.js` | Usuarios con contraseña scrypt. `sessionVersion` invalida las sesiones abiertas al desactivar o cambiar la clave |
| `src/lib/brand.js` | Lo de marca que también corre en el navegador: enlace de WhatsApp, catálogo para el prompt, color de marca → variables CSS |
| `worker/proveedores.js` | Lector de listas de una tienda (`--store`). Cada `PRICE_SYNC_MINUTES` lee los chats de sus proveedores |
| `src/lib/crm/priceLists.js` · `quotes.js` | La IA lee las listas y las guarda en `prices`. `lookupPrice` da el costo vigente más barato más el margen |
| `worker/whatsapp.js` | Bot de una tienda (`--store`). Toma el modo prueba, los números permitidos y el encargado de la base y los relee cada minuto |
| `src/lib/agents/salesAgent.js` | Agente A. El prompt sale de la tienda: negocio, catálogo y `agent.policies` |
| `src/app/admin/` | Super admin |
| `src/app/panel/` | Panel de la tienda |
| `scripts/seed.js` | Crea el super admin y La Manzana, y migra los datos de la versión de una sola tienda |

## Decisiones

### 2026-12-03 · Stack igual a alfreTires / cash-ronald
Next.js 14 (App Router, JavaScript), Tailwind, el driver de MongoDB, sesiones con JWT (jose) y lucide-react.
**Por qué:** es el stack que ya manejamos; se reutilizan patrones y credenciales de prueba.

### 2026-12-03 · WhatsApp con whatsapp-web.js (QR), no la API oficial, por ahora
**Por qué:** permite probar ya con un número propio, sin aprobación de Meta y sin costo por mensaje.
**Riesgo:** no es oficial y WhatsApp puede bloquear el número. Por eso:
- Existe el modo prueba (`WA_TEST_MODE`), que solo responde a `ALLOWED_NUMBERS`.
- Nunca se responde en grupos ni estados.
- En producción se evalúa la API oficial para el bot (ver `PLAN.md`, fase 4).

### 2026-12-03 · Pausa del encargado: 30 min deslizantes
Si el encargado escribe a mano en un chat, el bot se calla en ese chat `HUMAN_TAKEOVER_MINUTES` (30). Cada mensaje del
encargado renueva la pausa. Cuando la pausa termina, si el cliente quedó sin respuesta, el agente retoma solo.
**Por qué:** la primera versión pausaba 12 h y dejaba clientes sin atender.

### 2026-12-03 · IA: Gemini con cadena de respaldo
El proveedor es Gemini (`AI_PROVIDER`) con la misma key de alfreTires; Claude queda como opción. Cadena de modelos:
`gemini-3-flash-preview` → `gemini-2.5-flash` → `gemini-3.5-flash-lite`. Cada modelo tiene un máximo de 30 s; la
lectura de listas grandes tiene 120 s.
**Por qué:** `gemini-3.8-flash` y `gemini-3.5-flash` estaban saturados, con respuestas de hasta 150 s.
**Revisar:** cuando el 3.8 se normalice, volver a ponerlo como principal.

### 2026-12-03 · Pagos por transferencia directa, sin pasarela
El agente manda un mensaje de pago armado (configurable en el panel) con el código PED-xxxx. No se usa Wompi ni
otras pasarelas, por costo. Hay tres verificaciones:
1. La API del Botón Bancolombia (pendiente del sandbox).
2. El correo de abono de Bancolombia (pendiente).
3. El encargado. **Solo esta marca el pedido como pagado.**

La lectura del comprobante con IA solo genera alertas; nunca cuenta como prueba de pago.

### 2026-12-03 · Facturación por proveedor tecnológico, no software propio
Las reglas aplicables están en `LEGAL_FACTURACION.md`: factura electrónica para celulares (el POS solo aplica hasta
5 UVT), documento soporte al comprar usados, IMEI en la factura y habeas data.

### 2026-12-03 · Landing propia, solo en español
La landing toma como base latiendadelamanzana.tech, pero piensa primero en el celular y usa un verde menos chillón.
El chat del asesor va integrado y usa el mismo Agente A que WhatsApp. Los datos del negocio están en
`src/config/business.js`.

### 2026-12-04 · Sin Agente B: los precios salen de las listas que los proveedores ya mandan
**Antes:** cuando no había precio, un "Agente B" les escribía en masa a los proveedores, esperaba sus respuestas y
escogía la mejor.
**Ahora:** los proveedores ya le mandan a Andrés listas actualizadas a toda hora. Un proceso programado
(`worker/proveedores.js`) lee esos chats cada hora y actualiza la tabla de precios. El Agente A solo consulta esa tabla.
**Por qué:**
- Los datos ya llegan solos.
- No se les escribe a los proveedores, así que no hay riesgo de spam ni de bloqueo.
- El cliente recibe el precio en el momento, sin esperar 10 minutos.

**Consecuencias:**
- Si no hay precio vigente, el agente no inventa ni estima un valor. Le dice al cliente que ya le confirma y avisa al
  encargado con el último precio conocido. El caso queda en `priceMisses` y sale en el inicio del panel.
- El lector **solo lee**: no envía mensajes ni marca chats como leídos.
- La misma lista reenviada no gasta IA; solo renueva la fecha de los precios.

### 2026-12-04 · Vigencia de precios: 48 h
El agente solo cotiza con precios de las últimas `precioVigenteHoras` (48, se cambia en Config).
**Por qué:** la tienda cierra el domingo. Con 24 h, el bot se quedaba sin precios el domingo y el lunes temprano.

### 2026-12-04 · Precio al cliente = el costo vigente más barato entre proveedores más el margen
El margen es el mayor entre 12 % y $60.000, redondeado a miles. Se configura en Config.

### 2026-12-04 · Lectura de listas solo programada, sin botón manual
Las listas se actualizan solo por el proceso programado. No hay botón "leer ahora" en el panel.

### 2026-12-04 · La vista de precios es una tabla producto × proveedor
En /precios hay un renglón por producto (modelo + capacidad + estado) y una columna por proveedor:
- El costo vigente más barato va en verde.
- Los precios vencidos van en gris (el agente no los usa).
- Los agotados van en rojo.
- La última columna es el precio al cliente.

No se muestran los mensajes leídos. La corrección manual de un precio quedó en una sección plegable.

### 2026-12-04 · Dos sesiones de WhatsApp, cada una con su número
- **Lector de listas:** se vincula por QR al WhatsApp de Andrés y solo lee.
- **Bot de clientes:** usa otro número. Por ahora entra por QR; en producción pasa a la API oficial de WhatsApp
  (Cloud API).

**Por qué:**
- La API oficial no puede leer los chats del WhatsApp personal de Andrés, porque solo recibe los mensajes que llegan
  a un número registrado en ella. El lector solo puede funcionar como dispositivo vinculado.
- Como el lector no envía nada, el riesgo de bloqueo es bajo.
- Si el bot estuviera en el número de Andrés y WhatsApp lo bloqueara, Andrés perdería su número personal.

**Descartado:**
- *Un solo login en el número de Andrés:* por ese mismo riesgo de bloqueo.
- *Pedirles a los proveedores que manden las listas al número del bot:* obliga a cambiarles la costumbre.

---

### 2026-12-04 · Plataforma white-label con varias tiendas
Elias es el **super admin** y da acceso a las tiendas que quiera. Cada tienda sale con su propia marca: nombre, logo,
color, dominio, textos, catálogo y su WhatsApp. Ni sus clientes ni sus empleados ven nada de la plataforma ni de
otras tiendas.

**Por qué:** el CRM sirve igual para otras tiendas como la de Andrés. Se hizo ahora, antes de tener datos reales,
porque agregar `storeId` después habría obligado a migrar todo.

### 2026-12-04 · Datos de cada tienda totalmente separados
Cada documento de negocio lleva `storeId` y toda consulta lo filtra; las funciones de `src/lib/crm/` lo exigen como
primer parámetro.
- **La tienda sale siempre de la sesión**, nunca de lo que manda el navegador. En la landing y el chat web sale del
  dominio.
- Las consultas por id también filtran por `storeId`, así que un id de otra tienda no encuentra nada.
- Los comprobantes van en `storage/comprobantes/<storeId>/`.
- Cada tienda numera sus pedidos desde PED-0001.

**Descartado:** compartir proveedores y precios entre tiendas. Cada tienda tiene sus proveedores y sus costos.

### 2026-12-04 · Roles: super admin, dueño y vendedor
| Rol | Puede |
|---|---|
| superadmin | Todo, en todas las tiendas, más /admin: crear tiendas y dueños, dominios, WhatsApp y contenido de marca. Escoge la tienda con "Entrar al panel" |
| dueno | Todo su panel: costos, proveedores, configuración, confirmar pagos y crear o desactivar usuarios de su tienda |
| vendedor | Conversaciones y pagos. Ve los pedidos pero no confirma pagos. No ve costos, proveedores, configuración ni usuarios |

- Los avisos que ve el vendedor muestran el precio al cliente, nunca el costo.
- Una tienda no puede quedarse sin dueño activo, y nadie puede quitarse su propio acceso.
- Desactivar a alguien o cambiarle la contraseña o el rol **cierra sus sesiones abiertas** (`sessionVersion`).
- El login es con correo y contraseña (scrypt) y reemplaza a la contraseña única (`ADMIN_PASSWORD`).

### 2026-12-04 · ~~Landing y login por dominio de la tienda~~ → reemplazada el 2026-12-05
Ver la decisión siguiente.

### 2026-12-05 · Cada tienda en midominio.com/<nombre-de-la-tienda>
La dirección de cada tienda es el dominio de Elias más el nombre de la tienda
(`PUBLIC_BASE_URL/<slug>`):
- `midominio.com/la-manzana`: la landing con el chat.
- `midominio.com/la-manzana/login`: el login con su marca.

El panel es `midominio.com/panel`; la tienda sale de la sesión.

**Por qué:** un solo dominio para todas las tiendas. No hay que comprar ni configurar DNS por tienda, y crear una
tienda es inmediato.

**Consecuencias:**
- El slug es el `_id` de la tienda y no se puede cambiar después.
- Hay nombres reservados que no pueden ser tiendas: admin, panel, login, api, brand, images…
- Como todas las tiendas comparten dominio, el chat web guarda su sesión del navegador por tienda
  (`chat-session:<tienda>`) y le dice a la API de qué tienda es.
- Al salir o al vencerse la sesión, el usuario vuelve al login de **su** tienda: una cookie recuerda la última
  tienda, para que no vea el login general.
- En `/<tienda>/login` solo entran los usuarios de esa tienda y el super admin.
- La raíz `midominio.com/` no muestra ninguna marca.

**Se mantiene, opcional:** si una tienda trae su propio dominio (Andrés tiene latiendadelamanzana.tech), se registra
en /admin y su landing se ve también en la raíz de ese dominio.
**Descartado:** subdominios (`la-manzana.midominio.com`) y la tienda por defecto en localhost (`DEFAULT_STORE_ID`).

### 2026-12-04 · ~~El contenido de marca vive en la base y se edita como JSON en /admin~~ → la edición por JSON se reemplazó el 2026-12-07
En el documento de la tienda están:
- `business`: datos, horario y WhatsApp público.
- `catalog`: precios publicados.
- `categories`
- `landing`: textos, imágenes, preguntas frecuentes, promo y `theme.primary` (el color de marca).
- `agent.policies`: domicilios, contraentrega, cuotas… Van tal cual al prompt.

La landing esconde las secciones que la tienda no llenó. Lo que antes estaba fijo en `business.js` y `catalog.js`
quedó como semilla de La Manzana en `src/config/stores/la-manzana.js`.

**Por qué JSON:** el super admin es desarrollador; los formularios para el dueño vienen después.
**Pendiente:** subir imágenes por tienda. Hoy las imágenes son rutas de `public/` o URLs.

### 2026-12-04 · Workers por tienda
Cada tienda corre sus dos procesos:
- `npm run whatsapp -- --store <id>`
- `npm run proveedores -- --store <id>`

Cada proceso tiene su propia sesión de WhatsApp: `bot-<id>` y `listas-<id>`. El modo prueba, los números permitidos,
el encargado y los minutos de pausa se configuran por tienda en /admin. El dueño solo cambia el número del encargado.
**Revisar:** con muchas tiendas son 2 Chromium por tienda. Más adelante conviene un solo proceso que maneje varias
sesiones, o la API oficial para el bot.

### 2026-12-04 · El agente nunca pierde la respuesta ni filtra datos internos
A veces Gemini escribía la respuesta en la misma vuelta en que llamaba una herramienta y después devolvía vacío. El
cliente se quedaba sin respuesta; era el "no contesta" de antes.

Ahora:
- Se junta el texto de todas las vueltas.
- Si aun así no hay texto, se pide una última respuesta sin herramientas.
- Se borra del texto cualquier JSON de herramientas que el modelo copie (`{"puntaje": 55…}`).

### 2026-12-07 · El dueño edita su página con formularios ("Mi página"), sin JSON
Los dueños de las tiendas no saben de programación, así que el editor de JSON de /admin se quitó. Ahora todo se
edita en el panel → **Mi página**, con pestañas:
- Logo y color
- Negocio: datos, dirección, redes y horario día por día
- Portada
- Catálogo
- Categorías
- Por qué nosotros
- Preguntas
- Chat y asesor: reglas de la tienda en texto normal

Cómo funciona:
- **Fotos:** se suben desde el formulario. Se guardan en Mongo (`storeAssets`) y se sirven en `/api/tiendas/<tienda>/img/<id>`. Al guardar se borran las fotos que ya no se usan y tienen más de un día.
- **Validación:** `src/lib/storeContent.js` (`cleanStoreContent`) limpia todo en el servidor.
  - A un enlace sin `https://` se le agrega solo.
  - Se rechaza `javascript:` y cualquier enlace o imagen que no sea http(s) o de la tienda.
  - Del texto del horario y el WhatsApp con indicativo se encarga el sistema.
- **Precios:** si el dueño pone un solo precio, vale para efectivo y tarjeta, y la página lo muestra una vez.
- **Permiso:** nuevo permiso `pagina`. Lo tiene el dueño; el vendedor no.
- **Super admin:** desde /admin → tienda → "Editar su página" entra directo a esa pestaña.
- **Lo que sigue en /admin:** el nombre, el dominio propio, si la tienda está activa y la configuración de WhatsApp.

### 2026-12-07 · Marca de la tienda desde el panel y menú lateral
El dueño cambia en el panel (Mi página → "Logo y color"):
- **El logo:** PNG, JPG o WebP de hasta 1 MB. También es el ícono de la pestaña.
  - Se guarda en Mongo (`storeAssets`) y no en disco, para no depender del servidor.
  - Se sirve en `/api/tiendas/<tienda>/logo?v=<fecha>`, una ruta pública que queda en caché.
  - SVG no se acepta, porque puede llevar scripts.
- **El color principal:** se guarda en `landing.theme.primary`.

El color se aplica a la landing, el chat, el login de la tienda y **el panel**. Antes el panel era siempre verde.
- En la landing y el chat, que tienen fondo oscuro, un color muy oscuro (negro, azul noche) se aclara solo a un tono claro. Si no, los botones no se verían.
- En el panel y el login, que son claros, el color va tal cual. Si es muy claro, se oscurece para los textos.
- El formulario muestra cómo queda en los dos fondos.

El menú del panel pasó de barra superior a **barra lateral**, con íconos y el logo de la tienda. En celular se abre con ☰.

### 2026-12-07 · No se usa el conector "WhatsApp Business Tools" de Meta
Es un MCP oficial de Meta, en beta: `mcp.facebook.com/whatsapp_business_tools`.
- **Lo que hace:** configura la Cloud API (registrar números, plantillas, webhooks, pago y token) y manda mensajes de prueba.
- **Lo que no hace:**
  - No lee mensajes recibidos ni el historial, así que no sirve para el lector de listas, que va por QR al WhatsApp de Andrés.
  - Meta dice que no es para producción, así que no reemplaza al bot.

**Revisar:** cuando el bot pase a la Cloud API, se puede usar una sola vez para dejar listo el número.

## Preguntas abiertas

- ¿Algún proveedor manda la lista por un grupo o en Excel? Hoy no se leen.
