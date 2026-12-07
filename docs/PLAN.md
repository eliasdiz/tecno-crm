# Plan por fases

## Fase 1 — MVP local (construido 2026-12-03)
- [x] WhatsApp por QR con modo prueba (lista de números permitidos), pausa cuando el encargado escribe a mano
- [x] Agente A: cotiza, mide intención, ofrece tienda o transferencia, avisa al encargado
- [x] ~~Agente B (consulta masiva a proveedores)~~ → reemplazado (2026-12-04) por el lector de listas: los
      proveedores ya le mandan a Andrés listas a toda hora; `worker/proveedores.js` lee sus chats cada hora (solo
      lee) y actualiza la tabla. El Agente A busca ahí; si no hay precio de menos de 48 h, avisa al encargado.
- [ ] Probar el lector con el WhatsApp de Andrés y listas reales (formatos, fotos, PDF)
- [ ] Registrar en /proveedores los números de los proveedores
- [ ] ¿Alguno manda las listas por grupo o en Excel? Hoy no se leen
- [x] Pedidos con código PED-xxxx, mensaje de pago configurable, lectura de comprobante con alertas, confirmación
      manual del encargado
- [x] Panel: inicio, conversaciones (enviar como encargado, pausar bot, etapa), pagos, precios (tabla producto × proveedor)
      (editar costo), proveedores, configuración
- [ ] Prueba de punta a punta con WhatsApp real (cliente + proveedor de prueba)

## Plataforma multi-tienda (white-label) — construida 2026-12-04
- [x] Tiendas con datos separados (`storeId`) y contenido de marca en la base
- [x] Cada tienda en `midominio.com/<tienda>`; dominio propio opcional
- [ ] Definir el dominio de la plataforma y ponerlo en `PUBLIC_BASE_URL`
- [x] Usuarios: super admin, dueño y vendedor; login con correo; /admin y /panel/usuarios
- [x] Workers por tienda (`--store`), con el modo prueba y el encargado configurados en la base
- [ ] Crearle a Andrés su usuario de dueño en /admin
- [x] Subir el logo y escoger el color de marca desde el panel (Configuración → Marca)
- [ ] Subir imágenes del catálogo y de la landing por tienda: hoy son rutas de `public/` o URLs
- [ ] Formularios para que el dueño edite su landing y su catálogo (hoy es JSON en /admin)
- [ ] Un solo proceso que maneje las sesiones de WhatsApp de varias tiendas
- [ ] Recuperar la contraseña por correo

## Fase 2 — Verificaciones de pago
- [ ] Pedir sandbox de Bancolombia (ver `BANCOLOMBIA_API.md`) y hablar con el ejecutivo comercial
- [ ] `src/lib/bancolombia.js` + link del botón en el mensaje de pago + consulta `validate` desde el worker
- [ ] Lectura del correo de abono de Bancolombia (Gmail API) → `payment.checks.correo`

## Fase 3 — Legal y facturación (ver `LEGAL_FACTURACION.md`)
- [ ] Con el contador: régimen, IVA de usados, retenciones
- [ ] Escoger proveedor tecnológico de facturación con API (factura, POS, documento soporte, IMEI)
- [ ] Capturar en el pedido: documento del comprador, IMEI, IVA, garantía, consentimiento de datos
- [ ] Compra de usados: vendedor, IMEI, consulta en base negativa, Anexo 2.7, documento soporte
- [ ] Autorización de datos en el primer mensaje del bot + política de tratamiento publicada
- [ ] AVETM de MinTIC si el negocio no la tiene

## Fase 4 — Producción
- [ ] Número aparte para el bot (no el personal). El lector de listas sigue en el WhatsApp de Andrés (solo lee)
- [ ] Pasar el bot de clientes a la API oficial de WhatsApp (Cloud API). El lector de listas se queda con QR en el WhatsApp de Andrés: la API oficial no puede leer chats personales (ver `DECISIONES.md`)
- [ ] Servidor siempre encendido para el worker (VPS); panel en Vercel o en el mismo VPS
- [ ] Notas de voz: transcribir en vez de pedir que escriban
- [ ] Inventario propio (hoy solo hay precios de proveedores)
