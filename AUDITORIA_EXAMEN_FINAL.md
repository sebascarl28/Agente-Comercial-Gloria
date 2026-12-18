# Auditoría para el examen final GE703 (rama `ajustes/simplificar-pantallas`)

Base revisada: `main` de Rubén, commit `5059f4d` (16/12/2026), app en `agente-comercial-gloria-ruben.vercel.app`.
Criterio: instrucciones y rúbrica del examen final (I1 proceso y caso, I2 agentes y orquestador, I3 resultado y decisión humana, G1 evidencia común).

## Qué se revisó y qué no
- Revisado en pantalla (solo lectura): menú, Orquestador sin pedido, Mantenimiento, Finanzas (pestaña A), medición de densidad de cada vista.
- Revisado en código: vista del Orquestador con pedido (`public/orquestador2-ui.js`), `index.html`, README y documentos de la raíz.
- NO revisado: Almacén y Transporte con un pedido en curso, Cuentas por pagar con datos, Abastecimiento a fondo, ni `npm test`. Para verlas hay que crear un pedido, y eso escribe en la base compartida de Rubén; se hará en una instancia local o previa coordinación.

## Hallazgos por prioridad

### P1 — Afectan directamente la nota
1. **El caso no es seguible en 5 minutos.** El examen pide un solo caso coherente con recorrido entre todos los agentes y el orquestador. Hoy hay 22 entradas de menú y cada agente se abre por separado; no hay un guion "caso del examen" que lleve de agente en agente. *Propuesta:* una tarjeta fija en el Orquestador con el caso del examen (pedido, producto, evento inicial, resultado esperado) y los pasos en orden con botón "Ir al agente".
2. **Orquestador con pedido muestra 5 paneles a la vez** (proceso por entregas, pendientes, documentos, bitácora con filtros, chat). Es lo que más cuesta explicar en un turno de 75 segundos. *Propuesta:* dejar visibles "Ahora estás aquí" + "Siguiente acción" + recorrido en una línea; documentos, bitácora y chat en pestañas plegadas.
3. **Falta explicar por pantalla qué recibe, qué regla aplica y qué entrega cada agente** (criterio I2). *Propuesta:* un recuadro fijo de 3 líneas arriba de cada agente: Recibe / Regla / Entrega / Lo decide una persona.
4. **El CEO y el orquestador están fusionados** en "CEO / Orquestador". La rúbrica los nombra aparte. *Propuesta:* rotular claramente qué hace cada uno (el orquestador enlaza el pedido; el CEO consulta indicadores y decide).
5. **Evidencia real / sintética / simulada no está rotulada en pantalla** (criterio I3). Solo hay un pie de página genérico. *Propuesta:* etiquetas "Sintético" y "Simulado" en datos clave (ubicación del vehículo, cuenta bancaria, mapa, conductor) y una sección en Evidencia que las liste.

### P2 — Saturación visual
6. **Mantenimiento: 8.169 px de alto, ~10.800 caracteres, 64 botones.** Calendario semanal + una tarjeta por máquina con 4 métricas. *Propuesta:* mostrar solo la máquina que afecta al caso y su impacto en la fecha prometida; el resto en "Ver todas las máquinas".
7. **Plan de producción: 73 botones** en una tabla. *Propuesta:* agrupar por producto y colapsar acciones.
8. **Finanzas (pestaña A) abre con 6 indicadores gerenciales** (caja, CxC, CxP, EBITDA, utilidad neta, ejecución presupuestal, más liquidez, capital de trabajo, ROE) más estado de resultados y control presupuestario. El examen dice que no se requieren cálculos complejos y que el foco es el efecto operativo y financiero del caso. *Propuesta:* abrir con lo del caso (factura, saldo por cobrar, fecha de cobro, pago a proveedor) y mover EBITDA/ROE/presupuesto a "Vista gerencial".
9. **Navegación duplicada y confusa:** barra superior (Agentes, Jefatura de Finanzas, Jefatura Comercial, Evidencia) repite el menú lateral; "Portal de proveedores" y "Portal del proveedor" casi iguales; "Finanzas · Cuentas por pagar/cobrar", "Agente de Finanzas" y "Jefatura de Finanzas" se solapan; el reloj de simulación (x1…x600) ocupa una barra fija. *Propuesta:* un solo menú agrupado por proceso (Comercial → Abastecimiento/Producción → Almacén → Transporte → Mantenimiento → Finanzas → Evidencia) y renombrar los portales.

### P3 — Documentación y entregable
10. **README desactualizado:** título "PC3 y PC4", dice "interfaz blanca y azul" (ahora es roja), enlaza al repo y Vercel de Sebastián, y no describe SQL posteriores al 06.
11. **17 archivos `.md` en la raíz** sin un índice; varios son de PC3/PC4/pruebas internas. Para el examen conviene un solo `GUIA_EXAMEN_FINAL.md`.
12. **Falta la guía breve del ZIP** (índice de agentes/orquestador/datos/evidencias, cómo revisar el caso, requisitos, limitaciones) que pide la sección 9 de la plantilla del informe.
13. **Aviso de que no hay inicio de sesión real** existe en código pero no es visible en la vista de proveedor; debe estar a la vista.
14. **Pendiente del lado de Mónica** (según el resumen compartido): fechas/lenguaje ("frecsa", domingos, feriados), integración de la vista 3D con cantidades actualizadas. Verificar que Rubén los cubra.

## Orden sugerido de trabajo
1. Caso del examen + recorrido en el Orquestador (1, 2, 3, 4).
2. Etiquetas real/sintético/simulado (5, 13).
3. Menú único y simplificado (9).
4. Mantenimiento, Producción y Finanzas con vista del caso primero (6, 7, 8).
5. README, índice de documentos y guía del ZIP (10, 11, 12).

## Estado de aplicación (16/12/2026)
| Hallazgo | Estado |
|---|---|
| 1, 2 Caso del examen y Orquestador con paneles plegados | Aplicado |
| 3 Recibe / Regla / Entrega / Decide una persona en cada agente | Aplicado (recuadro plegable) |
| 4 CEO y Orquestador | Rotulado como «Orquestador / CEO»; su recuadro explica qué hace |
| 5, 13 Etiquetas sintético / simulado y aviso de sin inicio de sesión | Parcial: etiquetas en recuadros y guía; falta un aviso fijo en la vista del proveedor |
| 6 Mantenimiento | Aplicado: máquinas en panel plegado |
| 7 Plan de producción | Aplicado: la columna Documentos muestra un resumen |
| 8 Finanzas | Aplicado: Vista gerencial plegada |
| 9 Menú | Aplicado: menú único por proceso, sin barra superior repetida |
| 10, 11, 12 README, índice de documentos y guía del ZIP | Aplicado: README corregido y GUIA_EXAMEN_FINAL.md |
| 14 Fechas, lenguaje y vista 3D de Mónica | Pendiente de verificar con el equipo |

Chat del chofer: aplicado (acepta «sí» / «ok» como confirmación de salida y explica el bloqueo por reloj).

Pendiente aparte: mapa de Google (clave de Rubén) y armar el ZIP final cuando se conozcan grupo y empresa.
