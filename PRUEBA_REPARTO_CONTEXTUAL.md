# Regresión: selección de entregas separadas

## Conversación reportada
- «quiero 300 cajas de leche uht para el 15 de diciembre»
- «las otras cajas el 18 por favor»
- «Acepto la entrega separado»
- «si»

Antes se perdía la fecha inicial y se repetía la pregunta «¿por partes o juntas?». El selector no reconocía la palabra separado. No es evidencia de una caída de API.

## Comportamiento corregido
Con stock liberado de 250 y producción prevista de 50 desde 18/12/2026, fecha de simulación 12/12/2026:
1. El agente conserva 15/12 como preferencia del primer tramo.
2. «las otras cajas el 18 por favor» crea propuesta 250 para 15/12 y 50 para 18/12, previa validación del ERP. Se solicita aceptación.
3. «Acepto la entrega separado» acepta la propuesta pendiente y pasa a pago. No confirma el pedido ni reserva stock por sí mismo.
4. Un sí antes de elegir entre modalidades no se convierte en aceptación; el sistema pide elegir. Un sí posterior solo se interpreta según la etapa pendiente. Si ya está en pago, indicar «crédito a 30 días».
5. Si la sesión existía antes del arreglo, se intenta recuperar la preferencia inicial del historial de esa cotización.

No se aceptan fechas de producción anteriores a la disponibilidad, alternativas o cantidades incompatibles. Las reglas de selección contextual funcionan sin consultar IA y no requieren SQL nuevo. Alcance: cotizaciones de un producto con stock parcial y producción suficiente; no cambia la lógica multiproducto. La propuesta siempre se revalida en el ERP.

Pruebas: `tests/reparto_contextual.test.js`. Falta verificar en navegador contra Supabase real.
