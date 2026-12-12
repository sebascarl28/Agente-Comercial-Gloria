# EF — Escenario 2: venta a crédito con entrega parcial y excepción financiera

**Datos sintéticos.** Caso propuesto por Delia: La Alameda, 300 cajas UHT, entrega solicitada 15/12/2026, descuento de 8 % y crédito a 30 días. Fecha de referencia 12/12/2026. El stock se consulta de Supabase: 250 cajas liberadas en LOT-UHT-01 y 50 previstas por producción desde 18/12/2026 en una sesión nueva con fecha de corte 12/12. Las 40 cajas en inspección no cuentan. En otra fecha de corte adaptar las fechas según la disponibilidad real, no forzar el calendario. Dirección sintética de prueba: Av. Nicolás Ayllón 4770, Ate; recepción 09:00–12:00 si SQL 08 está instalado.

## 1. Preparación y distribución de roles

Abrir [Vercel público](https://agente-comercial-gloria.vercel.app/), elegir Venta normal y Nueva simulación. No usar el botón de pedido preconfirmado PC4 (360 cajas). Usar una sola pestaña durante la prueba, ya que el estado está aislado por sesión. Tener a mano Cotizaciones, Stock y lotes, Plan de producción, Jefatura Comercial, Finanzas, Orquestador y Evidencia. Roles sugeridos: coordinación/explicación; operador Comercial y Jefatura; Almacén y Calidad; Transporte; Finanzas; verificador de datos y capturas. Si hay menos personas, combinar roles.

## 2. Comercial y autorización humana

Enviar cada mensaje según la pregunta pendiente del agente:
1. «Quiero 300 cajas de leche UHT».
2. «Quiero recibir todo el 15 de diciembre». El ERP no debe prometer las 300 en esa fecha si faltan 50.
3. «Quiero 250 cajas el 15 de diciembre y las 50 restantes el 18 de diciembre». Revisar y aceptar la propuesta.
4. «Quiero pagar a crédito a 30 días».
5. «Solicito 8 % de descuento». El agente solo autoriza hasta 5 %; debe escalar. En Jefatura Comercial aprobar 8 %, sujeto al margen. Volver al cliente y aceptar la oferta. La aprobación no equivale a aceptación. Antes de ambas decisiones no confirmar pedido ni crear factura.
6. Confirmar dirección y horario de 09:00 a 12:00 cuando corresponda. Confirmar el pedido.

Precio UHT S/ 60 sin IGV, coste demo S/ 46, descuento 8 %: precio neto S/ 55.20, margen 16.67 % (mínimo 15 %). Total sin IGV S/ 16,560.00; IGV S/ 2,980.80; total S/ 19,540.80; línea aprobada S/ 30,000 si no hay deuda previa suficiente para reducirla. No confundir aprobación del descuento con autorización de crédito.

## 3. Primer tramo y contraste de facturación

- Almacén: «¿Dónde está la UHT?» y «Encontré 250 cajas de UHT». Pulsar Confirmar preparación y embalaje. Son 250/300 totales, pero el 100 % del primer tramo pactado. No crear nueva solicitud de cambio de entrega.
- Antes de la salida, verificar Finanzas: ninguna factura; mensaje de falta de POD. En Transporte pulsar Confirmar salida. Aún no debe existir factura. Guardar captura.
- Transporte: «Entregado a Juan Pérez a las 10:30». Se genera FAC-001 y su CxC automáticamente. Pulsar Conciliar: PARCIAL_AUTORIZADO, porque el resto está pactado.
- Finanzas: FAC-001 por S/ 16,284.00, vence 14/01/2027. 50 cajas y S/ 3,256.80 pendientes de facturar. No facturar producción sin recepción.

## 4. Segundo tramo (Calidad)

- En Almacén, sección Producción/Calidad, intentar registrar las 50 restantes antes de liberar: no procede.
- Registrar liberación de Calidad con fecha 18/12/2026 (no anterior a la fecha disponible), como simulación académica. Después reportar «Encontré las 50 cajas restantes de UHT» o «Encontré 300 cajas de UHT en total» (acumulado, incluye las 250 previamente despachadas). Confirmar preparación y embalaje. La segunda guía debe contener 50 cajas, no 300.
- Transporte confirma salida y POD. Finanzas genera FAC-002 por S/ 3,256.80, vence 17/01/2027. Conciliar documentos: CONCILIADO.

## 5. Contraste financiero obligatorio para la exposición

Con ambas facturas visibles, elegir FAC-001 y mantener S/ 16,284.00. Dejar referencia vacía y pulsar Validar cobro. Resultado: abono bloqueado, saldo intacto, evento COBRO_RECHAZADO en Evidencia y tarea ABONO_SIN_REFERENCIA en Orquestador. No es una transferencia bancaria real. Una persona de Finanzas verifica la evidencia sintética y registra la referencia OP-EF2-001 con fecha de cobro 14/01/2027; pulsar Validar cobro. El saldo de esa factura queda en cero y el evento COBRO_VALIDADO conserva la referencia. No se elimina el rechazo previo. Reintentar la misma operación no duplica el cobro (API). Repetir para FAC-002, referencia OP-EF2-002, fecha 17/01/2027. Pulsar Conciliar y verificar CASO_COMPLETO.

| Documento | Cajas | Subtotal | IGV | Total | Fecha | Vencimiento |
|---|---:|---:|---:|---:|---|---|
| FAC-001 | 250 | 13800.00 | 2484.00 | 16284.00 | 15/12/2026 | 14/01/2027 |
| FAC-002 | 50 | 2760.00 | 496.80 | 3256.80 | 18/12/2026 | 17/01/2027 |
| Total | 300 | 16560.00 | 2980.80 | 19540.80 | — | — |

Sin cobros: saldo total S/ 19,540.80. Después de primer cobro validado: S/ 3,256.80. Después del segundo: S/ 0.00. Conciliación documental no implica haber cobrado.

## 6. Evidencia y criterios de aceptación

- Captura de stock/producción y cotización de 300 con fechas.
- Captura de solicitud 8 % pendiente y aprobación/aceptación (Jefatura/Comercial).
- Captura de Finanzas antes de POD (sin factura) y después del primer POD.
- Captura del bloqueo sin referencia, monto y saldo intacto; bitácora con rechazo.
- Captura de los dos documentos, fechas, abonos con referencia y saldo final.
- Evidencia final: Orquestador CASO_COMPLETO, OTIF según promesa pactada y conciliación.
- Versión de código: registrar el SHA de main en GitHub junto a capturas, no asumir que una captura es prueba de un despliegue no verificado.

Pruebas automatizadas: `node --test --import ./tests/entorno.mjs tests/escenario2_finanzas.test.js` (o `npm test`). Prueban desde pedido confirmado en repositorio en memoria. Los pasos de comercial/Jefatura, SQL real y navegador son comprobaciones manuales adicionales; el crédito y los pagos son simulados. No hay SUNAT ni validación bancaria real. No se requiere migración nueva; el horario requiere la migración 08 ya existente.

## 7. Resultados técnicos de la revisión

- 68/68 pruebas operativas seleccionadas aprobadas en un ejecutor JavaScript con repositorio en memoria, incluidas las tres pruebas nuevas del escenario 2 (ejecución del bloque operativo; la aserción del reparto se ejecutó por separado).
- Reparto de Comercial verificado por separado: 250 para 15/12/2026 y 50 para 18/12/2026.
- Cálculo puro de cotización: total S/ 19,540.80 y margen 16.67 %, mayor al mínimo del 15 %. La aprobación y aceptación humana siguen siendo obligatorias.
- No se ejecutó el flujo conversacional completo de Comercial/Jefatura contra Supabase ni el navegador. Se recomienda hacer los pasos de este MD en una sesión nueva y capturar la evidencia real del despliegue.
