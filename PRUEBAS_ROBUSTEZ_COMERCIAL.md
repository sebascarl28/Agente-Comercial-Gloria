# Pruebas de robustez del agente comercial

Fecha de referencia: 12/12/2026. Usar una cotización no confirmada. Los resultados dependen de stock y producción reales del caso simulado; no se reservan ni prometen cajas por el solo hecho de interpretar el mensaje.

| Entrada reproducida | Falla previa | Comportamiento esperado |
|---|---|---|
| 200 cajas el 15 de diciembre y 50 el 18 y 50 el 20 | Reparto de tres tramos no reconocido | Proponer 200/50/50, si hay cobertura |
| 150 cajas el 15 y 50 el 18 y 50 el 20 y el resto el 22 | No reconoce cuatro tramos | Proponer 150/50/50/50 |
| -250 cajas el 15 y 50 el 18 | Convierte -250 en 250 | Rechazar cantidad negativa |
| Quiero saber si hay 250 cajas el 15 y 50 el 18 | Consulta interpretada como cambio | No escribir la propuesta; pedir intención explícita |
| 250 cajas el 15 y 50 el 18 o el 20 | Alternativa ambigua caía al intérprete anterior | Solicitar una fecha única por tramo |
| 80 UHT el 15 y 60 evaporada el 18 (pedido de 100 UHT + 60 evaporada) | Sustituía 80 por 100 sin aviso | Exigir cantidades que cubran pedido |
| UHT el 15 y UHT el 17 y evaporada el 18 | Ignoraba fecha repetida de UHT | Pedir cantidades por tramo |
| 80 cajas UHT el 15 y 20 cajas UHT el 17 y 60 cajas evaporada el 18 | No representa varios tramos de una leche | Validar reparto por producto |
| Adelanto -20% | Convertía a +20% | Aclarar, sin modificar pago |
| Adelanto 20 o 30% | Seleccionaba 30% | Aclarar, sin elegir |
| Adelanto 20% o al contado | Elegía 20% | Solicitar una sola modalidad |
| Adelanto 25% y saldo 75% | Pedía aclaración innecesaria | Aceptar 25% y calcular saldo |
| No puedo recibir de 9 a 12 | Podía confirmar 9–12 | No cambiar ventana |
| ¿Puedo recibir de 9 a 12? | Podía confirmar una consulta | Pedir horario explícito |
| de 9 a 123 | Truncaba 123 a 12 | Rechazar hora inválida |
| de 10 a 20 cajas | Podía interpretar cantidad como horario en paso de ventana | Solicitar horas |
| de 9 a 12 o de 14 a 16 | Elegía primer horario | Pedir una sola ventana |
| Acepto 250 cajas el 15 de enero y 50 el 18 de enero (propuesta de diciembre) | Comparaba día sin mes natural | No aceptar una fecha distinta |

## Ejecución manual

1. Crear cotización de 300 UHT. Ensayar cada reparto sin confirmar el pedido y comprobar que conserva las 300 cajas. Para probar los negativos conservar captura de propuesta anterior y posterior.
2. Crear otra cotización de 100 UHT + 60 evaporada; ensayar el reparto incompleto y luego el correcto. No se alteran cantidades al negociar fechas.
3. En pago, enviar adelanto negativo o alternativo y luego «Adelanto del 25% y el saldo del 75%». Comprobar que no se fija una condición hasta la selección válida.
4. En horario, probar entradas ambiguas y luego «de 9 a 12». No confirmar horarios rechazados. La ventana requiere SQL 08 ya instalado.
5. Confirmar un caso normal y seguir Almacén, Transporte y Finanzas para comprobar que no hay regresión.

Pruebas automatizadas: `node --test --import ./tests/entorno.mjs tests/robustez_comercial.test.js` (o `npm test`). Alcance: reglas deterministas y revalidación de negocio ya existente. No representa un ensayo exhaustivo de lenguaje natural, producción ni base de datos.

Pruebas adicionales: día de semana junto a fecha (martes 15 de diciembre), cantidades con signo menos Unicode, aceptación que nombra una leche distinta de la cotizada. Una aceptación agregada PC3 continúa disponible si no contradice el producto expresamente nombrado.
