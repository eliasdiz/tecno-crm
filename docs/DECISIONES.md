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
 VPS (Docker): worker/supervisor.js arranca lo que se vincula en Panel → WhatsApp (colección waLinks)
   Número de la tienda, sesión 1 ──► worker/proveedores.js  (cada hora lee listas → prices; consulta precios con dudas)
   Número de la tienda, sesión 2 ──► worker/whatsapp.js ──► Agente A (cotizar, intención, pago, encargado)

 Next.js en Vercel (una sola app para todas las tiendas):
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
*(2026-12-14: ya no se arrancan a mano; un supervisor los arranca según el panel. Siguen siendo 2 Chromium por
tienda, unos 300–500 MB cada uno.)*

### 2026-12-04 · El agente nunca pierde la respuesta ni filtra datos internos
A veces Gemini escribía la respuesta en la misma vuelta en que llamaba una herramienta y después devolvía vacío. El
cliente se quedaba sin respuesta; era el "no contesta" de antes.

Ahora:
- Se junta el texto de todas las vueltas.
- Si aun así no hay texto, se pide una última respuesta sin herramientas.
- Se borra del texto cualquier JSON de herramientas que el modelo copie (`{"puntaje": 55…}`).

### 2026-12-07 · El panel se usa bien en celular
Revisé todas las pantallas en celular (360 y 390 px): el panel con dueño y con vendedor, el login, la página de la tienda y el chat.
- **Tablas:** en celular, conversaciones y la matriz de precios se muestran como tarjetas, con un precio por proveedor en cada producto.
- **Proveedores, usuarios y la edición manual de precios:** usan `.table-stack`. Cada fila se vuelve una tarjeta y cada celda muestra el nombre de su columna, que va en `data-label`. Las tablas nuevas deben usar esto también.
- **Cambios de precio:** se muestran en una lista compacta de dos renglones.
- **Cuadrículas:** siempre llevan `grid-cols-1` en la base. Sin eso, un texto largo ensancha la columna y la pantalla se sale del celular.
- **Estilos base:** `.card`, `.btn*`, `.input`, `.table` y `.badge` van en `@layer components`, para que las utilidades de Tailwind (anchos, márgenes) les ganen.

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

### 2026-12-08 · El lector también lee canales de WhatsApp y archivos Excel
Varios proveedores publican sus listas en un **canal de WhatsApp**, no por chat.
- **Canales:** el WhatsApp del lector (el de Andrés) tiene que **seguir** el canal. Cada hora el lector guarda la lista de
  canales que sigue (`waChannels`) y en /proveedores se elige el canal de cada proveedor. Un proveedor puede tener
  número, canal o los dos; los mensajes de ambos se leen juntos.
- **Archivos:** fotos y PDF los ve la IA directamente. Los Excel (`.xlsx`) y CSV se pasan a texto (una sección por hoja,
  columnas separadas por `|`) y se leen como una lista más. El mismo Excel reenviado no gasta IA.
- El Excel se lee con un lector propio (`src/lib/spreadsheet.js`, sin librerías). El formato viejo `.xls` no se lee y queda
  como "no soportado".

**Por qué un lector propio:** la librería SheetJS no está en el registro normal de npm (se instala desde su CDN) y
`exceljs` lleva más de un año sin publicar versión y trae muchas dependencias. Un `.xlsx` es un ZIP con XML, y se lee
con `node:zlib` en unas 100 líneas.
**Probado (2026-12-08):** con el canal real de un mayorista en iPhoneMelo, la primera lectura tomó 12 mensajes de 2 días
(texto y fotos), sacó 46 productos y detectó 13 cambios de precio entre el catálogo de ayer y el de hoy. Las fotos del canal
se descargan bien. WhatsApp Web carga los canales unos segundos después de conectar, por eso el lector reintenta.

### 2026-12-08 · Una sola copia por sesión de WhatsApp y salida limpia si WhatsApp la desvincula
- Cada worker toma un candado (`.wwebjs_auth/<sesión>.lock`). Si ya hay otra copia corriendo con la misma sesión, no
  arranca: dos copias con el mismo dispositivo hacen que WhatsApp lo desvincule.
- Si WhatsApp desvincula el dispositivo (`LOGOUT`), el worker cierra Chrome, borra la sesión y sale con un mensaje claro.
  Antes la librería intentaba borrarla con Chrome abierto y en Windows tumbaba el proceso con `EBUSY`.
- Si WhatsApp Web recarga y vuelve a avisar "listo", la lectura cada hora no se programa dos veces.

**Pendiente:** en la prueba con el WhatsApp personal de Elias, la sesión del lector se desvinculó a los pocos minutos y
otros dispositivos se cerraron. No se sabe aún la causa (límite de dispositivos, otra copia o WhatsApp Web abierto en
otro lado).

### 2026-12-08 · Qué considera WhatsApp "mensajes masivos" (para el doble chequeo con proveedores)
Lo que dicen las fuentes oficiales de WhatsApp:
- Los Términos prohíben el envío masivo, los mensajes automáticos y el uso "no personal" sin autorización. Usar o
  vincular clientes no oficiales (como `whatsapp-web.js`) también va contra los Términos.
- Los bloqueos salen de **aprendizaje automático y reportes de usuarios**: banean cuentas que mandan mensajes automáticos
  no deseados y cuentas **reportadas varias veces**. Recibir muchos mensajes no causa bloqueo.
- No publican un número límite de mensajes.

Lo que más pesa, según la práctica: volumen y velocidad, escribir a gente que no te tiene agendado ni te escribió antes,
bloqueos y reportes, y mensajes idénticos a muchos números.

**Conclusión:** preguntarle a 5 proveedores con los que Andrés ya conversa, unas pocas veces al día, con texto propio y
sin ráfagas, es de riesgo bajo. Lo que no se elimina es que el lector es un cliente no oficial. Si algún día se manda algo
desde ahí, que sea con pausas, aprobado por el encargado y con tope diario.
**Decidido después:** ver "Se le confirma al proveedor un precio con dudas" (abajo).

### 2026-12-08 · Se le confirma al proveedor un precio con dudas (vuelve un "Agente B", liviano)
**Antes:** desde el 2026-12-04 no se le escribía a ningún proveedor.
**Ahora:** con la primera lista real apareció una promo ("IPHONE 15 PRO MAX 256GB 1'700'000") sin decir si era nuevo o
usado, mucho más barata que el resto. Cotizarla así es arriesgado. Por eso, cuando el precio más barato tiene dudas,
se le pregunta al proveedor antes de dárselo al cliente.
- **Cuándo hay duda:** la lista no dice si es nuevo o usado; es usado sin dato de batería; o cuesta menos del 85 % de la
  siguiente opción. Aunque el precio sea de hace minutos, se pregunta igual. Una confirmación vale 6 horas.
- **Desde dónde:** el WhatsApp del lector (el del dueño), que el proveedor ya conoce. Solo a proveedores registrados con
  número. Un proveedor que solo tiene canal no se puede consultar: se cotiza otra opción clara.
- **Cómo se envía, para que se vea a mano:** sale solo, con saludo por nombre ("Cómo saludarlo" en el proveedor),
  4 redacciones que se turnan, "escribiendo…" unos segundos, 30–90 s al azar entre una pregunta y otra, 3 min entre
  dos preguntas al mismo proveedor, solo de 8:00 a 20:00 y máximo 20 por día. Todo se ajusta en Configuración.
- **El cliente:** recibe "déjame confirmarte disponibilidad y estado" y, si hay, otra opción con su precio.
- **La respuesta:** el lector espera 45 s de silencio (responden en varios mensajes), la IA la interpreta (si lo
  tiene, estado, batería, detalles, precio nuevo) y se guarda en el precio (`prices.confirmation`). El agente le
  responde a cada cliente que esperaba (por WhatsApp sale por el bot; en la web queda en el chat).
- **Sin respuesta en 20 min, tope diario alcanzado o error al enviar:** el agente le da otra opción al cliente y se
  avisa al encargado.
- Las consultas se ven en /proveedores ("Consultas a proveedores").

**Por qué automático:** son unos 5 proveedores que ya conversan con el dueño, pocas preguntas al día y con texto propio.
El riesgo de bloqueo es bajo (ver la entrada sobre mensajes masivos).

### 2026-12-08 · La búsqueda de precios ya no confunde variantes
"iPhone 17 Air" se cotizaba con el precio del "iPhone 17" porque el nombre se comparaba con "contiene". Ahora los
modelos tienen que coincidir palabra por palabra; solo pueden sobrar la marca ("Apple", "Samsung", "Galaxy"…) y
"5G". Además, si el cliente pide nuevo y solo hay usado (o al revés), el bot le ofrece el otro con su precio, y ya no
asume "nuevo" cuando el cliente no lo dijo.

### 2026-12-14 · La web sigue en Vercel; los WhatsApp van a una VPS con Docker
Vercel no puede tener procesos encendidos con Chrome, así que se separa:
- **Vercel** (`tecno-crm.vercel.app` y luego el dominio): landing, chat web, panel y /admin.
- **VPS** (la consigue Sebas): un solo contenedor, `worker/supervisor.js`, que arranca los procesos de WhatsApp de
  **todas** las tiendas. Una tienda nueva no requiere tocar el servidor: se vincula desde el panel.

Las sesiones de WhatsApp viven en un volumen de Docker (`wa_auth`): un despliegue nuevo no pide QR otra vez.
**Por qué así y no un contenedor por tienda:** con varios contenedores, cada tienda nueva obligaba a editar el
`docker-compose.yml` y redesplegar.

### 2026-12-14 · Cada tienda vincula sus WhatsApp desde el panel (Panel → WhatsApp)
Dos tarjetas por tienda, una por agente (desde 2026-12-15 los dos van en el número de la tienda, en sesiones aparte):
- **Agente de precios:** lee las listas y les pregunta a los proveedores.
- **Agente de ventas:** atiende a los clientes.

Cada tarjeta muestra el estado, el QR para escanear en el navegador, el número, la última actividad y **Desvincular**.
Cómo funciona:
- El panel escribe en `waLinks` lo que se quiere.
- El supervisor arranca o detiene el proceso.
- El proceso reporta su QR, su estado y un latido cada 30 s. Sin latido por 2 minutos, el panel muestra "Sin señal del
  servidor".

Detalles:
- El QR vence a los ~3 minutos sin escanear y se apaga solo, para no dejar Chrome prendido.
- Si lo desvinculan desde el celular, no se vuelve a arrancar solo.
- Si un proceso se cae, se reintenta con espera creciente (10 s … 5 min).
- Si un arranque falla, se cierra Chrome antes de salir. Si se queda vivo, sigue usando la carpeta de la sesión y los
  siguientes intentos se cuelgan (pasó en la prueba).

**Quién lo ve:** el dueño y el super admin, con el permiso `whatsapp`. El super admin entra al panel de cualquier
tienda desde /admin. Los permisos van por sección en `permissions.js`: si más adelante hay más roles, se reparten
ahí.
Se sigue pudiendo arrancar a mano (`npm run whatsapp|proveedores -- --store <id>`) y el panel lo muestra igual.

### 2026-12-14 · Los comprobantes de pago se guardan en Mongo
Antes iban al disco (`storage/comprobantes`). Ahora el bot corre en la VPS y el panel en Vercel, y no comparten disco,
así que se guardan en la colección `receiptFiles` (hasta 15 MB cada uno). Los viejos se siguen leyendo del disco.

### 2026-12-14 · Despliegue con GitHub Actions
- `ci.yml`: lint y tests en cada push y pull request.
- `deploy-whatsapp.yml`: cuando cambia algo de los workers, construye la imagen, la sube a GHCR
  (`ghcr.io/eliasdiz/tecno-crm-whatsapp`) y la arranca en la VPS por SSH con `docker compose`. Las credenciales van en
  los Secrets del repo: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, opcionales `VPS_PORT`, `VPS_KNOWN_HOSTS` y
  `WHATSAPP_ENV` (el `.env` del servidor). Sin `VPS_HOST`, el despliegue se salta.
- La web la despliega Vercel.

### 2026-12-15 · Los dos agentes van en el número de la tienda, en dos sesiones por QR
WhatsApp deja vincular hasta 4 dispositivos a un mismo número. Cada agente es uno, con su propia sesión:
- **Agente de ventas:** atiende a los clientes. Ignora a los proveedores registrados, los canales y los grupos, y
  también los mensajes que el agente de precios les manda a los proveedores.
- **Agente de precios:** lee los chats de los proveedores y los canales que siga ese número, y les pregunta cuando
  un precio tiene dudas.
- Los dos se comunican por la base de datos, no por WhatsApp.
- El dueño recibe en su WhatsApp personal el aviso de una venta casi hecha, que con QR es gratis, y también la ve en
  el CRM.

Por qué no la API oficial: no lee canales, así que el QR hace falta igual. Lo único que se ganaría es quitarle el
riesgo de baneo al agente de ventas. Queda para cuando una tienda crezca.

Hay que tener en cuenta:
- **Si banean el número, se caen los dos agentes.** Si se quiere separar el riesgo, el de precios puede ir en otro
  número Business sin cambiar código.
- **Todos los proveedores tienen que estar registrados con su número.** Uno sin registrar se atiende como cliente.
- El número tiene que seguir los canales de los proveedores.
- El celular tiene que conectarse a internet al menos cada ~14 días, o WhatsApp cierra las sesiones vinculadas.
- Los proveedores tienen que mandar las listas al número de la tienda, no al personal del dueño.

### 2026-12-16 · Pruebas: confirmar pagos sin verificar (solo en local)
Para probar el flujo completo sin transferir el valor real, `TEST_AUTO_CONFIRM_PAYMENTS=<storeId>` hace que el
agente de ventas dé por pagado cualquier comprobante de esa tienda, sea del valor que sea. Le manda al cliente la
confirmación y le avisa al encargado que fue automático.
- Solo aplica si la tienda está en **modo prueba**. Si no lo está, se ignora y se deja un aviso en la consola.
- Se pone solo en la terminal (`$env:TEST_AUTO_CONFIRM_PAYMENTS='la-manzana'; npm run supervisor`). **Nunca** va en
  `.env.local` ni en el `.env` del servidor.
- Fuera de esto, un comprobante nunca confirma el pago solo: lo confirma el encargado en Panel → Pagos.

### 2026-12-16 · Arreglos de la primera prueba real (La Manzana)
- **Mensajes de clientes ignorados:** WhatsApp ahora identifica a muchos contactos con un id interno (`…@lid`) en vez
  de su número, y el bot comparaba ese id con los números permitidos. Ahora se traduce siempre al número real
  (`worker/phone.js`), en el bot y en el lector de listas. Cuando el bot ignora a alguien, lo dice en la consola.
- **Lectura de listas lenta (2 min por mensaje):** `gemini-3-flash-preview` se queda colgado si se le fuerza un
  esquema JSON (`responseJsonSchema`), y solo respondía el modelo de respaldo después del timeout de 120 s. El
  esquema ahora va dentro de las instrucciones: ~7 s por mensaje, mismo resultado.
- **Precios:** el estado (nuevo/usado) tiene su propia columna.
- **Búsqueda:** "14 Pro Max" ahora es lo mismo que "iPhone 14 Pro Max". El agente buscó sin "iPhone", no encontró un
  precio que sí estaba y le pasó la pregunta al encargado.
- **Respuestas con basura:** se quita la narración del modelo ("*Por ahora, registraré tu interés…*") y los restos de
  bloques de código ("text").
- **Colores:** "cotizar" devuelve los colores de cada opción. El agente los dice él mismo y sigue con la venta; si hay
  uno solo, dice que está en ese color. Solo si la lista no trae color, lo confirma al apartar. Antes cortaba la
  conversación y le pasaba la pregunta al encargado.

### 2026-12-16 · El encargado responde los avisos desde su WhatsApp y el bot se lo pasa al cliente
Antes el aviso decía "Respóndele tú desde el chat", pero el encargado no siempre tiene el WhatsApp de la tienda en su
celular (en la prueba, Andrés respondió "Está para $1.890.000" en su chat y no le llegó a nadie).
- Los avisos que se pueden responder (sin precio, cliente que quiere vendernos, pasar a encargado, lead caliente,
  consultas) terminan con "↩️ Responde a este mensaje y se lo paso al cliente".
- **A qué cliente va:** si el encargado cita el aviso, a ese cliente. Si no lo cita y hay avisos de un solo cliente en
  las últimas 3 h, a ese. Si hay de varios, se le pide que cite el aviso.
- El agente recibe la respuesta como `[Nota interna]` y se la dice al cliente con sus palabras, siguiendo la venta.
  Al encargado le llega la confirmación ("✅ Se lo paso a +57…").
- **Precio:** si el aviso era "sin precio" y la respuesta trae un valor, se guarda como **precio al cliente**
  (columna "Encargado" en Precios), vigente lo mismo que una lista. Se guarda con el costo que da ese precio con el
  margen de la tienda, así que se compara con los de las listas. Si dice "no hay", queda agotado. Ese precio no se le
  confirma a ningún proveedor.
- Pagos y pedidos **no** se responden así: se confirman en Panel → Pagos.
- **Fotos, videos y documentos** del encargado se le reenvían al cliente. Lo que llega seguido (un álbum más un texto)
  se junta en una sola respuesta, con 6 s de espera. Antes cada foto respondía "Escríbeme la respuesta en texto".
- El agente no afirma nada del estado de un equipo (originalidad, piezas, batería, revisión técnica) que no venga de
  la lista o del encargado. En la prueba dijo "todos pasan por una revisión técnica rigurosa".
- Código: `src/lib/crm/managerReplies.js`; el aviso guarda su `waKey` en `outbox` al enviarse.

### 2026-12-20 · Todo corre en la VPS de Sebas (web y WhatsApp)
Reemplaza el despliegue del 2026-12-14. Al unir los cambios se tomó la versión de Sebas de `Dockerfile`,
`docker-compose.yml` y `.dockerignore`.
- `docker-compose.prod.yml` levanta la web, el bot y el lector de listas, detrás de Traefik (Coolify).
- Cada push a `main` se despliega solo: un timer en la VPS revisa cada 2 min. `deploy.yml` lo hace al instante si
  existen los secrets `VPS_HOST` y `VPS_SSH_KEY`.
- Se eliminó `deploy-whatsapp.yml`: habría levantado un segundo bot en la misma VPS. `ci.yml` (lint y tests) sigue.
- La VPS y el entorno local usan la **misma base** (Atlas, `tecno-crm`). Los workers se corren en un solo lado a la vez:
  en los dos, el cliente puede recibir respuestas dobles.
- **Pendiente:** ese compose arranca los workers fijos de una sola tienda (`STORE_ID`, por defecto `la-manzana`), sin
  `worker/supervisor.js`. Las demás tiendas no se pueden vincular desde el panel. *(2026-12-21: "Desvincular" ya funciona sin supervisor.)*

### 2026-12-21 · El más barato también dentro de la lista de un mismo proveedor
Si una lista trae el mismo equipo con dos precios (17 Pro Max 256: Azul/Naranja a $4.550.000, Silver a $4.600.000),
antes quedaba solo el último renglón.
- Sigue habiendo una fila por proveedor y producto, con el precio más barato, y las demás opciones van en `variants`
  (`mergeListItems`). Al cotizar compiten todas: las de cada proveedor y las de los demás.
- Sin color, se ofrece la más barata. Si el cliente pide un color, la más barata en ese color.
- Si un proveedor manda después otra lista con el mismo producto, la nueva reemplaza todas sus opciones.
- Los colores separados con "|" se leen como colores distintos.

### 2026-12-21 · Cancelar un QR no es desvincular
En la VPS (sin supervisor) la orden de desvincular quedaba marcada y el proceso se cerraba en cada arranque.
- **Cancelar** (QR sin escanear) vuelve de una a "Sin vincular"; no cierra ninguna sesión.
- **Desvincular** sin supervisor: el propio proceso cierra la sesión, la borra y da la orden por cumplida.
- El QR solo se muestra después de darle "Vincular", aunque el proceso ya lo tenga listo.

## Preguntas abiertas

- ¿Algún proveedor manda la lista por un grupo? Hoy no se leen (los canales y los Excel sí, desde 2026-12-08).
