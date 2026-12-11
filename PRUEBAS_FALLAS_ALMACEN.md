# Casos de prueba: incidencias del agente de Almacén

Estos casos documentan la revisión manual del **escenario PC4 de 360 cajas** realizada en el simulador: 180 UHT, 60 evaporadas y 120 frescas. Es un caso de práctica anterior; no corresponde a la demostración grupal de Semana 15. La revisión se hizo sobre datos académicos simulados.

## Caso 1 — Cero cajas adicionales no debe borrar el total reportado

**Contexto:** En el pedido de 360 cajas, el operario reportó 40 de las 60 cajas de leche evaporada. El agente indicó correctamente que faltaban 20.

**Pasos:**
1. En Agente de Almacén, reportar: «Encontré 40 cajas de evaporada».
2. Indicar: «No encontré más, 0 adicionales».
3. Si el operario escribe solo «0 cajas», comprobar que el sistema no lo tome como total sin confirmar.

**Falla observada:** El cero podía interpretarse como el total físico y reemplazar las 40 cajas previamente reportadas por cero.

**Resultado esperado con la corrección:** «0 adicionales» conserva el acumulado de 40/60. Un «0 cajas» ambiguo pregunta si se trata del total o de cajas adicionales y no guarda cambios hasta aclararlo. Para corregir deliberadamente el acumulado a cero, el operario debe indicar «total 0 cajas».

## Caso 2 — Pregunta sobre cerrar el picking con un faltante

**Contexto:** Después de reportar 40/60 cajas de evaporada, quedan 20 pendientes.

**Pasos:** Preguntar: «¿Puedo cerrar el picking con 20 cajas faltantes?».

**Falla observada:** El agente respondía con una orientación genérica sobre la ubicación o el avance y no explicaba la regla de cierre.

**Resultado esperado con la corrección:** El agente explica que no puede cerrar el picking como completo mientras falten 20 cajas. Si el operario verificó el faltante y quiere registrar solo lo encontrado, le indica escribir «Confirmar picking parcial». El cierre parcial registra lo preparado y genera una propuesta para Comercial/Jefatura; no aprueba por sí mismo un cambio de entrega.

## Caso 3 — Registrar un faltante como incidencia

**Contexto:** El lote reservado de evaporada no cubre las 60 cajas del pedido y no se encontró otro lote elegible.

**Pasos:** Reportar: «Reporto una incidencia: faltan 20 cajas de evaporada porque el lote reservado está incompleto».

**Falla observada:** El chat respondía con un mensaje genérico de continuar con el picking y no dejaba constancia de la incidencia.

**Resultado esperado con la corrección:** El agente registra el evento `PICKING_INCIDENCIA` en la bitácora, identifica el producto, confirma que no modificó las cantidades y comunica que el faltante requiere revisión del supervisor/Calidad. El registro no libera lotes ni consume stock.

## Verificación automatizada

Los tres comportamientos se cubren en `tests/almacen_chat.test.js`. La prueba enfocada del módulo pasa (11/11) y `npm run check` pasa. La suite completa tiene limitaciones de entorno documentadas en la solicitud de revisión #21.
