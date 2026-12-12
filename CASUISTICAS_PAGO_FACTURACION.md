# Casuísticas de pago, facturación y cuentas por cobrar — GE703

**Estado:** implementación inicial de adelantos negociables, facturación neta y bloqueo de salida (sección 7). Las secciones 1–6 conservan la especificación funcional; los componentes no incluidos en la sección 7 siguen pendientes. Datos sintéticos de demostración, sin emisión tributaria ni movimientos bancarios reales.

## 1. Responsabilidades

| Agente | Entrada | Responsabilidad | Salida |
|---|---|---|---|
| Comercial | Cliente, cotización, modalidad, fechas y dirección | Pactar condiciones, validar el crédito con Finanzas, confirmar pedido | PEDIDO_CONFIRMADO |
| Finanzas / Tesorería | Pedido y evidencia de abono | Validar pago o crédito, emitir comprobante por el importe que corresponda, registrar abono y saldo, autorizar salida según condiciones | PAGO_VALIDADO, FACTURA_EMITIDA, LIBERACION_FINANCIERA |
| Almacén | Pedido aprobado | Picking, embalaje, guía de remisión | GUIA_EMITIDA |
| Transporte | Guía, carga, destino y ventana de recepción | Confirmar salida, trasladar, registrar nombre de receptor, fecha, hora, cantidades aceptadas e incidencias | ENTREGA_CONFIRMADA (POD) |
| Finanzas | POD o pago validado | Facturar importe aún no facturado, aplicar pagos, crear/actualizar CxC y conciliar | FACTURA_EMITIDA, COBRO_APLICADO, CONCILIACION |
| Orquestador | Estados y eventos persistidos | Señalar siguiente tarea y excepciones; no inventar confirmaciones | Tarea y alerta |
| CEO (pendiente) | Históricos de negocio | Consultar ventas, cobranza, vencidos, DSO y excepciones | Análisis de gerencia |

Transporte no emite facturas, no aprueba crédito, no declara cobrado un pedido por su cuenta y no retiene una confirmación de entrega real por un problema financiero. Puede consultar la condición de pago, informar al cliente del importe pendiente autorizado y reportar que el cliente presentó evidencia; Finanzas valida esa evidencia. No se modela cobro de efectivo por el conductor salvo que el grupo apruebe expresamente esa política y sus controles.

## 2. Matriz de casos

Ejemplo de pedido por S/ 10 000 con IGV. Los pagos anticipados se entienden recibidos y validados, no solamente prometidos.

| Modalidad | Antes del despacho | Al entregar | Saldo / vencimiento |
|---|---|---|---|
| Contado anticipado | Validar pago 100%; emitir factura S/ 10 000; liberar salida | POD; aplicar comprobante existente, sin facturar de nuevo | S/ 0 |
| Contado contra entrega | No requiere abono previo según la política demo | Facturar S/ 10 000 al entregar o cobrar, lo primero que suceda | S/ 10 000 hasta validar pago; vence el mismo día |
| Crédito a 30 días | Crédito autorizado; comprometer línea, sin cobrar | Facturar importe entregado | S/ 10 000 a 30 días desde cada factura por política demo |
| Adelanto 40% y saldo 60% | Validar S/ 4 000; factura de anticipo; liberar salida | Facturación final con aplicación/referencia del anticipo; incremento neto S/ 6 000 | S/ 6 000 hasta validar pago contra entrega |
| Entrega parcial a crédito | Crédito autorizado | POD 1: valor S/ 8 000. POD 2: valor S/ 2 000. Una factura por cada importe nuevo | Cada CxC con fecha de vencimiento propia; saldo acumulado S/ 10 000 si no hay cobros |

La entrega del 80% se refiere al valor, no necesariamente a la cantidad de cajas. Para pagos anticipados y entregas parciales combinados, aplicar el anticipo al valor de cada tramo en orden de entrega; el importe facturado acumulado no debe superar el pedido. Esta asignación es una política propuesta de la demo; la representación tributaria final deberá referenciar el anticipo y aplicar los descuentos/regularizaciones que correspondan.

Base tributaria general: Reglamento de Comprobantes de Pago de SUNAT, art. 5 numerales 1 y 4 (entrega o pago, lo primero; pagos parciales anticipados en fecha e importe percibido). Referencia: https://www.sunat.gob.pe/legislacion/comprob/regla/capituloI.pdf . No se pretende representar todos los supuestos tributarios reales, ni certificar un comprobante electrónico SUNAT.

## 3. Interfaz y secuencia de prueba

### Comercial
- Distinguir contado anticipado de contado contra entrega; conservar crédito y anticipo 40%.
- Mostrar calendario de pagos y vencimientos; confirmar condiciones sin afirmar que se recibió dinero.
- En la confirmación, mostrar qué agente tiene la siguiente tarea.

### Finanzas: pantalla propuesta
- Indicadores: total del pedido, facturado neto, cobrado validado, saldo facturado por cobrar, importe aún no facturado.
- Antes del despacho: panel de pago requerido, referencia única de operación, fecha, importe, medio y validación por Tesorería demo.
- Facturas: tipo (anticipo, venta/regularización), referencia a anticipos previos y POD cuando corresponde, base imponible, IGV, total, estado de pago.
- Cuentas por cobrar: saldo por factura y vencimiento, alertas y cartera. Documento pagado puede conservarse como historial con saldo cero.
- Conciliación: pedido–guías–POD–facturas–abonos. No confundir conciliación documental con conciliación bancaria.
- Chat de Finanzas: “¿Cuánto debe La Alameda?”, “¿Está liberado el pedido?”, “¿Qué falta cobrar?”. Los cálculos salen de registros y las escrituras exigen evidencia.

### Transporte
- Mostrar dirección, carga, guía, ventana, ETA, condición de pago y estado de liberación financiera.
- Registrar POD real aunque el cliente todavía no pague; reportar excepción financiera.
- Después del POD, notificar a Finanzas y mostrar estado (facturado, ya facturado por anticipado, pago pendiente). No dar al conductor permisos de cobro/conciliación.

## 4. Cambios técnicos propuestos (no implementados aquí)

1. Comercial: ampliar modalidad o subtipo de contado y persistirlo con el pedido, sin romper pedidos antiguos CONTADO (interpretarlos como contra entrega salvo evidencia contractual contraria).
2. Modelo financiero: conservar facturas, CxC y cobros existentes; añadir registro de abonos identificados por referencia, estado de validación, asignación de anticipos y tipo de comprobante. Usar migración nueva idempotente, con compatibilidad de sesiones. No representar un anticipo como cajas ya entregadas.
3. Facturación: separar cobertura monetaria de cantidad física. En céntimos, calcular importe facturable nuevo a partir del valor acumulado entregado, descontando lo previamente facturado/aplicado. Facturas de anticipo por pago validado; al POD aplicar anticipo disponible y facturar el resto que corresponda. Redondeo consistente de base/IGV; último tramo ajusta céntimos para cuadrar el total. El documento final referencia anticipos.
4. CxC: registrar saldo facturado no cobrado y vencimiento; abonos aplicados reducen saldo una sola vez. Separar saldo contractual pendiente de facturar del saldo de CxC.
5. Seguridad transaccional: bloqueo del pedido, clave única para evento (id del POD) y referencia única para abono, validar pertenencia al pedido y no permitir sobrecobro/duplicación. Reintentos devuelven el resultado existente. Un POD verdadero debe permanecer registrado aunque una excepción de facturación requiera recuperación.
6. Compuerta financiera: antes de salida exigir pago total validado si contado anticipado, o 40% si anticipo; crédito aprobado si crédito; contado contra entrega sin pago previo obligatorio. No bloquear picking por defecto. Almacén y Transporte consultan liberación; revalidar en backend al salir.
7. Estados: mantener entregas físicas independientes de pago, factura y conciliación; una factura anticipada pagada no convierte un pedido en entregado ni permite cerrar operación. La conciliación previa a POD de un anticipo es un estado esperado, no una discrepancia física.
8. Revisar y portar los PR #18 y #19 en vez de fusionarlos automáticamente: contienen cartera, crédito, abonos, conciliación bancaria y escalamiento, pero parten de una versión anterior de main y su regla “no se factura sin POD” no contempla anticipos. Además, sql/08_finanzas_fase2.sql y sql/08_ventana_recepcion.sql comparten numeración; coordinar orden de migraciones.

## 5. Criterios de aceptación de la solución completa

| ID | Acción | Resultado esperado |
|---|---|---|
| FIN-01 | Contado anticipado sin comprobante de abono, intentar salida | Bloqueado; no hay factura inventada |
| FIN-02 | Validar abono S/ 10 000, repetir misma referencia | Una factura, un abono, saldo 0, salida autorizada |
| FIN-03 | POD después de FIN-02, repetir POD | No duplicar factura; cantidades entregadas actualizadas |
| FIN-04 | Contado contra entrega, POD sin pago | Factura S/ 10 000, CxC S/ 10 000, alerta de cobro |
| FIN-05 | Validar pago contra entrega S/ 10 000 | Saldo 0, sin segunda factura |
| FIN-06 | Crédito 30 días, POD y luego cobro S/ 3 000 | CxC S/ 7 000, vencimiento conserva el plazo, deuda vigente disminuye una sola vez |
| FIN-07 | Anticipo S/ 4 000, salida y POD completo | Facturación neta acumulada S/ 10 000; saldo S/ 6 000 hasta validar pago |
| FIN-08 | Dos POD a crédito de S/ 8 000 y S/ 2 000 | Facturas y CxC por tramo; total S/ 10 000; reintentos sin duplicar |
| FIN-09 | Anticipo S/ 4 000 y dos entregas de S/ 8 000 y S/ 2 000 | Nuevo importe facturado de S/ 4 000 y S/ 2 000; total neto S/ 10 000 |
| FIN-10 | Intento de cobro sobre saldo, referencia repetida o ajena | Rechazo o respuesta idempotente, sin cambiar saldos |
| FIN-11 | Conciliar antes de POD con anticipo | No marcar como entregado; anticipo válido pendiente de aplicación |
| FIN-12 | Excepción de pago al entregar | Conservar POD; generar tarea Finanzas, no inventar cobro ni impedir constancia real |

## 6. Estado previo a la implementación (histórico)

En la revisión de main (commit 79793e5), el sistema genera factura y CxC cuando se confirma la recepción; el cobro se registra aparte. La facturación existente está basada en cajas entregadas y no contempla documentos por anticipos. Los PR #18 y #19 siguen pendientes de una integración compatible. Este archivo fija los criterios de implementación y no cambia el comportamiento de producción.


## 7. Implementación inicial — adelanto negociable

Comercial permite porcentaje entero de 1 a 100; 100 equivale a pago anticipado completo. El formulario requiere elegir el porcentaje; el chat lo solicita si no se indicó. Por ejemplo: “Quiero pagar con anticipo” → “¿Qué porcentaje?” → “25 %”; o “Adelanto del 75 %”. El porcentaje se congela al confirmar el pedido, se calcula sobre el importe total con IGV y genera las filas ANTICIPO_n y SALDO_n. Usa la columna existente porcentaje_anticipo.

**Prueba manual (nueva sesión):** crea 100 cajas de UHT (S/ 7 080, sin descuento) y confirma fechas, dirección, ventana si habilitada, pago y cotización. En Almacén reporta las cajas y confirma preparación/embalaje. Si hay anticipo, el orquestador muestra Finanzas como tarea prioritaria y la salida queda bloqueada. En Finanzas registra referencia de abono única (p. ej. OP-025), importe acordado y confirma. Luego Transporte confirma salida y POD. Finanzas genera solo lo no cubierto, o registra aplicación del anticipo si el tramo ya está totalmente pagado. Comprueba factura, CxC y conciliación. Repite en sesiones distintas:

| Modalidad | Factura por abono | Factura neta al POD | CxC al POD sin otros pagos |
|---|---:|---:|---:|
| Crédito | 0 | 7080 | 7080 a 30 días |
| Contado contra entrega | 0 | 7080 | 7080 al día |
| Anticipo 20 % | 1416 | 5664 | 5664 |
| Anticipo 25 % | 1770 | 5310 | 5310 |
| Anticipo 50 % | 3540 | 3540 | 3540 |
| Anticipo 75 % | 5310 | 1770 | 1770 |
| Anticipo 100 % | 7080 | 0 | 0 |

Si el abono es parcial, registra otra referencia hasta completar el requerido. Una referencia repetida para el mismo importe devuelve el resultado anterior; una referencia reutilizada con otro importe se rechaza. Se conserva el historial de CxC pagada con saldo cero. No se mueve dinero ni se emiten CPE reales. Las referencias se controlan por pedido; no son un control bancario global. El estado de aplicación del anticipo no representa una entrega hasta registrar POD. Las pruebas de módulo se encuentran en tests/anticipos_flexibles.test.js. Los PR financieros #18/#19 no se fusionan todavía; se requieren adaptación y revisión independiente.

**Verificación:** 65/65 pruebas seleccionadas ejecutadas en un entorno JavaScript con repositorio en memoria; 14 son nuevas y cubren anticipo variable, abonos parciales, bloqueo, reintentos, contado/crédito, aplicación en entregas parciales y conciliación. No equivale a ejecutar toda la suite Node ni a verificar Supabase/Vercel en navegador. No requiere un SQL nuevo si el esquema instalado incluye porcentaje_anticipo (sql/01). El pago previo para una condición ya pactada de contado contra entrega o crédito todavía requiere renegociación; no se simula recepción de pago fuera de la modalidad acordada. El POD y su facturación continúan en una transacción; la recuperación independiente ante error de facturación queda pendiente. El cálculo de anticipos aplica importes netos para la demo, sin emitir CPE electrónicos reales.
