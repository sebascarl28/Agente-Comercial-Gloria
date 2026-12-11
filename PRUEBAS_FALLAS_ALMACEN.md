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

## Verificación original del PR #21

Los tres comportamientos se cubren en `tests/almacen_chat.test.js`. La prueba enfocada del módulo pasa (11/11) y `npm run check` pasa. La suite completa tiene limitaciones de entorno documentadas en la solicitud de revisión #21.


## Guía de ejecución ampliada — escenario de excepción

**Preparación:** entra a https://agente-comercial-gloria.vercel.app/ → Personal de Gloria → Iniciar caso PC4 (pedido de 360 cajas). Usa una sesión nueva si el pedido ya tiene preparación o guía. Abre Agente de Almacén. Comprueba las reservas y cantidades liberadas: no reportes cajas que el sistema no permite preparar. La disponibilidad de otros productos puede depender de Calidad; si es así, usa su liberación cuando corresponda. Para reproducir el faltante de 20, deben estar reportadas las 180 UHT y 120 frescas y solo 40 evaporadas. Si existen otros faltantes, el agente mostrará el total real, no necesariamente 20.

### Caso 4 — Consultar sin registrar
- Mensaje: «¿Hay alguna incidencia de evaporada?».
- Esperado: lista de incidencias existentes o mensaje de que no hay ninguna.
- Evidencia: no aparece un nuevo evento PICKING_INCIDENCIA ni se modifican cantidades.

### Caso 5 — Negación explícita
- Mensaje: «No registres una incidencia de evaporada».
- Esperado: confirma que no registrará ni eliminará nada. No cambia la bitácora ni cantidades.
- Variante: «No hay ninguna incidencia».

### Caso 6 — Cero ambiguo en varios productos
- Con 40 evaporadas reportadas, enviar «0 cajas de evaporada y 120 de fresca».
- Esperado: pide aclaración y no modifica ninguno de los productos (registro atómico).
- Enviar «0 adicionales de evaporada» para conservar 40, o «total 0 cajas de evaporada» únicamente si la revisión física confirmó que el total es realmente cero.
- Reenviar los totales correctos de los demás productos, siempre dentro de las reservas vigentes.

### Caso 7 — Incidencia, orquestador y revisión humana
1. Reportar cantidades disponibles por producto; ejemplo: «Encontré 180 cajas de UHT y 40 de evaporada y 120 de fresca», solo si las tres cantidades están cubiertas por stock liberado. Verificar 340/360.
2. Enviar «Reporto una incidencia: faltan 20 cajas de evaporada porque el lote reservado está incompleto».
3. Abrir Orquestador. Debe mostrar INCIDENCIA_PICKING_PENDIENTE y señalar al supervisor de Almacén. La bitácora conserva la descripción.
4. Intentar «Confirmar picking parcial» antes de revisar: se bloquea el cierre, no se genera guía.
5. Volver a Almacén → Incidencias de picking. En el rol simulado de supervisor, escribir «Faltante verificado físicamente; escalar a Comercial» y pulsar «Registrar revisión del supervisor».
6. Comprobar estado REVISADA y el evento PICKING_INCIDENCIA_REVISADA. El registro original no se borra; repetir una revisión no duplica el evento.
7. Si todos los productos están verificados y el faltante permanece, pulsar «Confirmar picking parcial» o escribirlo en el chat. Esperado: 340 cajas preparadas, 20 pendientes, propuesta comercial si corresponde y cero cajas despachadas. La propuesta no equivale a una autorización.
8. Jefatura Comercial y cliente deben aprobar/aceptar la nueva promesa antes de proceder a la planificación de la entrega parcial. Solo una guía emitida y una salida confirmada permiten descontar stock.

**Importante:** registrar una revisión no certifica Calidad ni reasigna lotes, no corrige inventario automáticamente y no autoriza la entrega. El supervisor es un rol de demostración, sin autenticación real. El cliente no ve la descripción interna en el seguimiento comercial. Si hay un faltante en una fecha programada, la continuidad depende de la aprobación y de las restricciones de fecha/capacidad del caso.

## Caso 8 — Regresión del recorrido normal (nuevo pedido)
1. En otra sesión, crear un pedido de 20 cajas de evaporada y 50 de fresca con disponibilidad y fechas válidas.
2. Confirmar desde Comercial. En Almacén: «Encontré 20 cajas de evaporada y 50 de fresca».
3. Tras verificar preparación y embalaje, confirmar una sola vez. Debe emitirse la guía automáticamente si el plan es válido; aún no hay salida de inventario.
4. Transporte: «Ya salí». Después, con recepción efectiva, «Entregado a Juan Pérez a las 10:30».
5. Consultar Finanzas: factura y cuenta por cobrar automáticas; el cobro requiere evidencia independiente. No se debe crear factura duplicada.
6. Comprobar Comercial y Orquestador.

## Pruebas técnicas

Ejecutar desde la raíz del repositorio:

    npm ci
    npm run check
    node --test --import ./tests/entorno.mjs tests/almacen_chat.test.js tests/ia_operativa.test.js tests/orquestador.test.js tests/transporte_ef.test.js tests/recorrido.test.js
    npm test

Las nuevas pruebas verifican consultas/negaciones sin escritura, cero multiproducto sin pérdida de avance, corrección explícita, incidente sin duplicado, bloqueo previo a revisión, evento de revisión y cierre parcial sin despacho. Los resultados de ejecución en memoria no sustituyen las pruebas con PostgreSQL ni el recorrido en el navegador. Los resultados de la suite original y sus limitaciones quedan preservados arriba.
