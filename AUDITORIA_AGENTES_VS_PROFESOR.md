# Auditoría de agentes frente a lo enseñado por el profesor (S13/S14) y la rúbrica del examen final

Fecha: 17/12/2026 · Base: `main` de Rubén (commit 2ddf0aa, con el flujo «Siguiente acción»).

**Método y límites.** Leí el código (`lib/finanzas.js`, `lib/cxp-reglas.js`, `lib/decision-factura.js`, `lib/recorrido.js`, `public/recorrido-ui.js`, `public/fin-ui.js`, `public/agente-ficha.js`, `lib/cuenta-cliente.js`) y lo contrasté con las láminas S13/S14 y con las reglas R1–R7 y casos de demostración que mostraste. No ejecuté los casos en la app con datos reales. El resumen «qué explicó el profesor» viene de un resumen de otra IA; la autoridad es la rúbrica y las instrucciones del examen.

## 1. Finanzas frente a la lista de prioridades del profesor

| Prioridad del profesor | ¿Está? | Dónde / observación |
|---|---|---|
| 1. Entrega aceptada → ¿se puede facturar? | **Sí** | `decision-factura.js`: PUEDE_FACTURARSE / NO_PUEDE_FACTURARSE / INCONSISTENCIA; vista Finanzas muestra estado, fuentes, ids de constancia y factura, quién autoriza. |
| 2. Cuenta por cobrar y cobro previsto | **Sí** | CxC por factura con saldo y vencimiento; panel «Proyección de caja · cobros previstos»: cambiar la fecha no registra cobro ni asiento (regla R5). |
| 3. Cotejo a tres vías | **Sí** | `cxp-reglas.js` `cotejarTresVias` (cantidad y precio, tolerancia parametrizable, bloquea y escala). |
| 4. Conciliación de cobros y pagos con el banco | **No** | Ver hallazgo F1. |
| 5. Proyección de caja | **Sí** | `proyectarCaja` (horizonte 30 días, caja mínima). |

## 2. Reglas R1–R7 y casos de demostración

| Regla / caso | Estado | Comentario |
|---|---|---|
| R1 Entrega completa y aceptada → se puede facturar | Cumple | Exige constancia con nombre y hora, guía despachada y ERP coherente. |
| R2 Entrega parcial → no se factura el pedido | Cumple con matiz | Se factura un tramo solo si estaba pactado en la promesa vigente; si no, «NO_PUEDE_FACTURARSE». Decirlo así en el video. |
| R3 TMS entregó pero ERP no lo sabe → inconsistencia | Cumple en regla | Mensaje «TMS registra aceptación pero el estado ERP no confirma…». Cubierto por test; no verifiqué que haya forma de provocarlo desde la pantalla. |
| R4 Factura sin POD → inconsistencia | Cumple | Factura superior a lo aceptado → INCONSISTENCIA. |
| R5 Cobro previsto cambia → proyección, sin asiento | Cumple | `tests/proyeccion-cobro.test.js`. |
| R6 Cotejo OC/recepción/factura con tolerancia | Cumple | Caso OC 100, recibidas 90, facturadas 100: diferencia 10, factura bloqueada. |
| R7 Abono bancario: cruzar importe, referencia y factura abierta; si no se identifica, escalar | **Parcial** | Un abono sin referencia válida se bloquea y queda como incidencia («Abono bloqueado», requiere persona). No hay cruce contra un extracto bancario. |
| Caso Normal 200/200, ERP confirmado | Cumple | Equivalente en nuestro caso: 300 cajas UHT. |
| Excepción 1 (150 de 200) | Cumple | No factura, informa pendiente. |
| Excepción 2 (TMS sí, ERP no) | Cumple en regla | Ver R3. |
| Excepción 3 (compras 100/90/100) | Cumple | Bloquea pago, indica la diferencia, escala a Jefatura de Finanzas. |

**Formato de respuesta de 6 puntos** (estado, datos con ID/fuente/hora, regla, impacto financiero, recomendación y quién autoriza, bitácora): la tarjeta «Decisión de facturación» tiene estado, datos, fuentes, motivo, recomendación y responsable. Faltan dos cosas: **hora** (solo muestra fecha de negocio) y una línea de **impacto financiero** (importe a facturar, cuenta por cobrar que nacería, efecto en caja).

**Qué debe y no debe hacer el agente.** Consulta, compara, detecta y propone; no emite facturas ni paga por sí solo: la factura exige «autorizar», el pago pasa por la Jefatura de Finanzas, y un caso escalado no lo puede decidir un agente (`validarQuienDecide`). Cumple.

## 3. Hallazgos de Finanzas

- **F1 (principal) Falta la conciliación bancaria.** En `cxp-reglas.js` existen los parámetros `banco_tolerancia_dias` y `ajuste_bancario_max` (flujo FIN-07), pero una búsqueda en todo el código no encuentra dónde se usan. Lo que se llama «Conciliación» en la app es pedido–guía–factura, y en la pestaña de contabilidad, libro de caja contra caja de Finanzas. No es «comparar con el extracto bancario» de S13. Es la única prioridad del profesor que falta.
- **F2 Parámetros sin uso.** Lo mismo ocurre con `recordatorio_dias_antes`, `prorroga_max_dias`, `nc_max_monto`, `dias_mora_suspension` y `mora_critica_dias`: están declarados y no vi su aplicación. Si el profesor pregunta por prórroga, recordatorio o notas de crédito, no hay nada que mostrar. No los menciones como funcionalidades.
- **F3 Exceso frente a lo pedido.** El profesor, según el resumen que mostraste, dejó fuera IGV, códigos de cuenta, EBITDA y estados completos. La app los tiene (cuentas contables, 4 estados financieros, EBITDA, ROE, presupuesto). Ya están plegados en «Vista gerencial», pero siguen en el menú de Finanzas. No los uses en el video; si te preguntan, la respuesta es «apoyo gerencial de S14, no parte del caso».
- **F4 Antigüedad de saldos solo por cliente** (`cuenta-cliente.js`, tramos 1–30, 31–60, más de 60). No hay un cuadro global en Finanzas. Es un indicador opcional del profesor.
- **F6 La factura se emite sola al registrar la entrega.** En el flujo guiado (`entregaTMS` en `lib/recorrido.js`) la factura sale automáticamente cuando el chofer registra la entrega aceptada. Respeta «sin POD no hay factura», pero el profesor dijo que el agente no emite facturas por sí solo. Respuesta para las preguntas: la regla y la evidencia (POD con nombre y hora) la habilitan; la vista de Finanzas del pedido conserva la autorización de una persona. No se cambió para no tocar el flujo a un día de la entrega; queda en la guía como limitación.
- **F5 Ficha de Finanzas** dice «proyección de cobros y conciliación»: es correcto para la conciliación documental, pero conviene decir «conciliación documental» para no prometer banco.

## 4. Los demás agentes frente a la rúbrica (I2: cómo resuelve y se coordina)

| Agente | Recibe → regla → entrega → decide persona | Observación |
|---|---|---|
| Orquestador / CEO | Estado del pedido → siguiente tarea al responsable → bitácora; actúa solo si la persona lo pide | Cumple. Tarjeta «Caso del examen» con la cadena Comercial → Almacén → Transporte → Finanzas. |
| Comercial | Pedido por chat → valida stock, precio y crédito; descuento agente ≤5 %, Jefatura ≤12 % → pedido confirmado con entregas | Cumple. La IA interpreta; las cifras las calcula el backend. |
| Almacén | Pedido y reservas → picking por lote, parcial solo con confirmación → guía lista | Cumple. Chat estricto a propósito (control físico). |
| Transporte | Carga y guía → valida ventana; demora actualiza ETA → salida y POD con nombre y hora | Cumple. Mapa y GPS simulados (rotulado). El mapa de Google falla por la clave de Rubén. |
| Abastecimiento / CxP | OC, recepción, factura → cotejo a tres vías → lote de pago hasta S/ 20 000, resto a Jefatura | Cumple. Es el soporte de la excepción 3. |
| Mantenimiento | Plan preventivo → informa disponibilidad e impacto, no reprograma | **El más débil para el caso**: el vínculo con el pedido es el menos claro. Para I2 hay que decir qué le entrega al resto (disponibilidad de máquina → fecha de producción posible). |

## 5. Recomendación

1. **Para el video y el informe:** centrar Finanzas en las prioridades 1, 2 y 5, más la excepción 3 de compras. Decir con claridad que la conciliación bancaria no está y que los abonos son simulados.
2. **Si se quiere cerrar F1** (lo único realmente faltante): tarjeta chica «Conciliación bancaria» con un extracto sintético de 3 líneas (abono que coincide, abono sin referencia que se escala, abono de importe distinto) cruzado contra las facturas abiertas por importe y referencia, sin tocar el resto. Es trabajo acotado, en la rama aparte y sin afectar lo demás.
3. **Dos retoques baratos** en la tarjeta de decisión de facturación: línea de impacto financiero y hora de la consulta.
4. Quitar o rotular como «no activo» los parámetros de F2 si aparecen en alguna pantalla de ajustes.

## 6. Decisión del grupo (17/12/2026)

- **No se implementa la conciliación bancaria** por tiempo: es la prioridad 4 del profesor («si el tiempo es poco, haz bien la 1 y la 2 y una excepción de la 3»). Se declara como limitación en `GUIA_EXAMEN_FINAL.md` y debe ir en el informe.
- **Aplicado:** la tarjeta «Decisión de facturación» muestra el impacto financiero (importe por facturar, cuenta por cobrar, efecto en caja) y la hora simulada de la consulta; la ficha de Finanzas dice «conciliación documental» y aclara que no hay extracto bancario.
- **Guía actualizada** al flujo actual («Siguiente acción», «Carga terminada», «Entrega terminada», pestañas por entrega).
