# Facturación electrónica y obligaciones legales (Colombia)

Investigado el 2026-12-03, solo con fuentes públicas. **No reemplaza al contador**: lo marcado ⚠️ lo tiene que confirmar él.

UVT 2026 = **$52.374** (Res. DIAN 000238 de 2025). 5 UVT = $261.870 · 22 UVT = $1.152.228 · 3.500 UVT = $183.309.000.

## 1. ¿Hay que facturar electrónicamente?
- Persona jurídica (SAS…) o régimen SIMPLE: **sí, siempre**.
- Persona natural no responsable de IVA (ingresos y consignaciones < 3.500 UVT, un solo local, no importa): no está
  obligada. ⚠️ Una tienda de celulares con ventas por WhatsApp y transferencias probablemente pasa ese tope.

## 2. Factura vs. POS electrónico
- POS electrónico solo si la venta es ≤ 5 UVT ($261.870) sin impuestos y el cliente no pide factura.
- Celulares y tablets → casi siempre **factura electrónica**; POS solo para accesorios baratos.
- Al cliente solo se le pueden pedir: nombre/razón social, tipo y número de documento, y correo (Res. 000202 de 2025).
- ⚠️ No está claro si una venta a distancia por WhatsApp puede ir con POS: lo prudente es factura.

## 3. Documento soporte (compra de usados a personas)
Cuando el negocio le compra un celular a una persona natural debe generar el **documento soporte electrónico**
(Res. 000167 de 2021). Sin él, esa compra no se puede llevar como costo. Incluye vendedor, comprador, descripción
(marca, modelo, IMEI), valor, numeración DIAN y CUDS. ⚠️ Retenciones: contador.

## 4. IVA
- Celulares y tablets **inteligentes** de hasta 22 UVT ($1.152.228): **excluidos** (art. 424 num. 6 ET).
  Por encima: 19 % sobre el total. Celulares básicos: 19 %.
- Usados: no hay base especial para celulares. ⚠️ Contador.
- Accesorios: 19 %.
- Si el negocio es no responsable de IVA, no cobra IVA.
- ⚠️ El "Proyecto de Ley de Rescate Económico" (radicado el 29-oct-2026, no vigente) cambiaría exclusiones desde 2028.

## 5. ¿Cómo factura el CRM?
Recomendación: **proveedor tecnológico por API** (Alegra, Siigo, Dataico, Facture, The Factory HKA…), no software
propio. El software propio implica XML UBL 2.1, firma XAdES, certificado ONAC, set de pruebas y seguir cada cambio
de la DIAN. El proveedor debe cubrir: factura, POS, notas crédito, **documento soporte** y campo para IMEI.
Precios públicos: Siigo desde $119.900/año (24 documentos) hasta $1.107.810/año (1.500); Alegra ~ $74.900/mes.
Dataico, Facture y HKA: cotizar.

## 6. Obligaciones como vendedor de celulares (MinTIC / CRC)
- **AVETM** de MinTIC: autorización obligatoria para vender celulares nuevos o usados. Gratis, 3 años, ~30 días
  hábiles. Requiere Cámara de Comercio con CIIU 4652, 4741, 6120 o 6190.
- Al vender: solo equipos homologados, certificado de homologación de la CRC y **IMEI en la factura**.
- Usados: demostrar procedencia con factura o **Anexo 2.7** firmado + copia de cédulas.
- Garantía: usados 3 meses salvo renuncia escrita; nuevos 1 año.
- Recomendado (no obligatorio expreso): consultar el IMEI en la base negativa antes de comprar.

## 7. Sanciones
- No facturar estando obligado: cierre del local 3 días, o multa del 10 % de los ingresos del mes anterior (art. 657 ET).
- Factura sin requisitos: 1 % de lo facturado, tope 950 UVT (art. 652 ET).

## 8. Habeas data (Ley 1581 de 2012)
- Autorización previa y expresa del cliente para guardar sus datos, con prueba; política de tratamiento publicada;
  canal de reclamos.
- Publicidad por WhatsApp solo con autorización para esa finalidad, y en horario de la Ley 2300 de 2023
  (L–V 7 a. m.–7 p. m., sáb. 8 a. m.–3 p. m., nunca domingos ni festivos).
- Registro RNBD: casi seguro **no aplica** (solo sociedades con activos > 100.000 UVT).

## 9. Qué tiene que guardar el CRM (pendiente de construir)
**Venta**: documento y nombre del comprador; consentimiento de datos (fecha, canal, casilla aparte para publicidad);
por ítem: marca, modelo, nuevo/usado, **IMEI**, si es inteligente, precio, IVA calculado (0 % o 19 %), certificado de
homologación entregado; garantía; pago (medio, referencia); tipo de documento (factura o POS).

**Compra de usado**: nombre, cédula, teléfono y dirección del vendedor; equipo e **IMEI**; consulta en la base negativa
(fecha y captura); Anexo 2.7 firmado con cédulas; documento soporte (número y CUDS); vínculo IMEI compra → venta.

## Para el contador
Régimen (no responsable / responsable / SIMPLE); base de IVA en usados; retenciones en compras a personas naturales;
POS en ventas por WhatsApp; AVETM con ventas por redes; seguimiento de la reforma.
