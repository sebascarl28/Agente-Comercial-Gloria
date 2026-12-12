# Prueba de regresión — fechas personalizadas (Delia)

Pedido de 300 cajas UHT: 250 liberadas y 50 previstas desde el 18/12/2026 según el escenario reportado. Fecha de simulación 12/12/2026.

1. Crear cotización de 300 cajas UHT y solicitar dos entregas. Revisar la propuesta original (250 + 50).
2. Escribir: «Quiero la primera entrega el 15 de diciembre y la segunda el 18 de diciembre». Debe mantener 250 y 50 cajas y cambiar las fechas.
3. Alternativa: «Quiero las 250 cajas disponibles el 15 de diciembre y las 50 restantes el 18 de diciembre». Debe generar la misma propuesta personalizada, no responder solo con stock.
4. Si las fechas están cubiertas por stock/producción, aceptar la propuesta. Si la segunda fecha es anterior a la disponibilidad de producción, el ERP debe rechazarla y conservar la propuesta anterior. Calidad debe liberar las 50 antes de su despacho.
5. Completar condiciones de pago, descuento, dirección y horario. Confirmar pedido.

Pruebas negativas: 250 + 40 (total incorrecto), segunda fecha anterior a primera, fecha pasada, consulta sin solicitud de cambio, producto ajeno. No cambiar cantidades ni fechas sin validación. Caso acotado a cotización de un producto y dos tramos. Pruebas en tests/reparto_dos_fechas.test.js.
