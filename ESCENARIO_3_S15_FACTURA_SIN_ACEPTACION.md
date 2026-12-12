# Caso 3 — S15: factura sin aceptación del cliente

## Datos y alcance
Dos ambientes independientes, normales y de excepción. Pedido sintético de La Alameda por 100 cajas de leche UHT, S/ 60 por caja sin IGV, sin descuento, crédito 30 días. Subtotal S/ 6,000; IGV S/ 1,080; total de factura y CxC S/ 7,080. **Ajuste explícito frente al enunciado S15 de S/ 6,000:** el catálogo ya usa precios sin IGV y se mantiene la regla común de la aplicación. Stock disponible consultado en la sesión nueva (250 liberadas de UHT según datos iniciales). No se requiere producción. Fecha prevista 15/12/2026; si se inicia después, se utiliza el día siguiente a la fecha de inicio y se recalcula el vencimiento. Las fechas y pagos son académicos.

## Accesos
- Normal: https://agente-comercial-gloria.vercel.app/?escenario=s15-normal&vista=personal
- Excepción: https://agente-comercial-gloria.vercel.app/?escenario=s15-excepcion&vista=personal

Cada acceso tiene su propia sesión y pedido. Pulsar **Preparar caso S15 · 100 cajas**. Precarga transaccional del pedido confirmado, reserva, preparación, embalaje, guía emitida y salida simulada, sin recepción, factura ni CxC. No altera la venta normal ni PC3/PC4. No inventa un POD. Para repetir, pulsar Nueva simulación en ese ambiente. Si ya existe el pedido, recuperar el mismo sin duplicar.

## Parte 1 — Normal (2 min)
1. Abrir Transporte. En la guía GR-001 registrar receptor J. Pérez, almacén y hora 10:30. Pulsar Registrar entrega. El agente registra POD y Finanzas emite FAC-001 por S/ 7,080, vence el 14/01/2027 si se entrega el 15/12/2026.
2. Finanzas: abrir documento, comprobar ID factura, ID pedido y guía; pulsar Conciliar. Pedido, guía, recepción y factura: 100 cajas. CONCILIADO.
3. Validar cobro S/ 7,080 con referencia OP-S15-001 y fecha de cobro igual al vencimiento (simulada). Saldo 0; Orquestador CASO_COMPLETO.

## Parte 2 — Excepción (3 min)
1. Abrir el ambiente Sin aceptación y pulsar Preparar caso S15. En Transporte dejar vacío el nombre, poner 10:30 y pulsar Registrar entrega. Mensaje: «Falta la aceptación del cliente (quién recibió). No se puede facturar sin prueba de entrega». La guía ya existente permanece DESPACHADA, no se crea POD, factura ni CxC; el intento POD_BLOQUEADO persiste.
2. Finanzas: pulsar Intentar emitir factura. Se bloquea y registra FACTURA_BLOQUEADA. En Orquestador, POD_BLOQUEADO: Transporte debe obtener constancia. Capturar ambos eventos en Evidencia con fecha y actor (rol demo). No se inventa una aceptación.
3. Responsable de Transporte obtiene la constancia sintética: escribir J. Pérez, almacén y 10:30 en el formulario y pulsar Registrar entrega. Se generan POD_ACEPTADO y FACTURA_EMITIDA. Los rechazos anteriores se conservan. En Finanzas verificar FAC-001, CxC y Conciliar; cobrar usando OP-S15-002 si se quiere cerrar completamente.

## Extra
Con una CxC abierta, dejar referencia de abono en blanco y pulsar Validar cobro. Se registra COBRO_RECHAZADO, deuda intacta. Finanzas verifica y registra referencia válida. El formulario ya selecciona una factura concreta; **no se simula una bandeja bancaria de abonos sin número de factura** ni conciliación bancaria real.

## Evidencia
Capturar: los IDs distintos, guía y estado, constancia, bloqueo persistente en Transporte/Finanzas, ausencia de factura y CxC, Orquestador, bitácora con actor de demo/fecha/hora, factura vinculada a POD, conciliación y cobro. Evidencia muestra SHA de Vercel si disponible; si no, consultar commit main. Datos sintéticos, no comprobantes SUNAT. No hay autenticación por persona; actor es el rol simulado.
## Pruebas
`node --test --import ./tests/entorno.mjs tests/caso_s15.test.js` o `npm test`. Incluye normal, excepción, hora/receptor incompleto, abono sin referencia, precarga simulada e idempotencia. No se necesita SQL adicional si el esquema existente está instalado. Las pruebas de memoria y conexión SQL simulada no sustituyen verificar el despliegue con Supabase real.

### Resultado de pruebas
70/70 pruebas operativas seleccionadas aprobadas en ejecutor JavaScript con repositorio en memoria, incluidas 5 nuevas pruebas S15. La precarga se ejecutó con conexión SQL simulada e inyección del repositorio en memoria; no se verificó SQL contra Supabase real ni la interfaz en navegador. No se emite ningún documento tributario real. Versión publicada: consultar el SHA de main o Evidencia en Vercel.
