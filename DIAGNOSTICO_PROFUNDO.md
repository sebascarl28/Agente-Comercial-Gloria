# Diagnóstico profundo del sistema de agentes (17/12/2026)

Comparado con lo enseñado en S13/S14 (registrar vs decidir, 3 momentos, controles, R1–R7, casos de demostración,
"qué hace y qué no hace el agente") y con la auditoría previa (`AUDITORIA_AGENTES_VS_PROFESOR.md`).

## Cómo se verificó

| Fuente | Qué se hizo |
|---|---|
| Código | Rama `ajustes/simplificar-pantallas` (la de la auditoría) y `main` (la que está en producción). |
| Suite de tests | `npm test`: **455 tests, 454 pasan, 0 fallan, 1 omitido** (el de cuentas por pagar, que necesita PostgreSQL). |
| Test omitido | Se ejecutó contra un PostgreSQL local con el esquema completo (`sql/01…16`): **falla**, pero por estar desactualizado (ver H9). |
| Casos del profesor | Se ejecutaron con las funciones reales de `lib/recorrido.js` y `lib/cxp-reglas.js` (repositorio en memoria), con sus números: 200 cajas a S/ 90. |
| Producción | Errores de Vercel de los últimos 7 días del proyecto `agente-comercial-gloria-ruben`. |
| Base real | Consultas de solo lectura en Supabase `agente-comercial-gloria` sobre todas las simulaciones. |

**Dato de contexto:** producción sale de `main` (commit 7a08e05), no de `ajustes/simplificar-pantallas`. Las dos ramas
están separadas (11 commits de pantallas y documentación de un lado, 1 commit de diagnóstico del otro). La lógica de
Finanzas es idéntica en las dos.

## Resultado de los casos de demostración (ejecutados)

| Caso | Resultado obtenido | ¿Cumple? |
|---|---|---|
| Normal 200/200 | `PUEDE_FACTURARSE`. Sin autorización: bloqueado ("Falta autorización explícita"). Autorizado: factura S/ 21.240 (18.000 + IGV), CxC 21.240, vencimiento a 30 días. | Sí, **por la vía de Finanzas** |
| Excepción 1: 150/200 | `NO_PUEDE_FACTURARSE`, faltan 50; intentar autorizar también se bloquea. | Sí |
| Excepción 2: TMS sí, ERP no | Tras la POD el ERP queda `ENTREGADO` en la misma operación: la inconsistencia **no se puede producir**. | **No demostrable** |
| Excepción 3: OC 100 / recibido 90 / factura 100 | `INCIDENCIA`, diferencia 10 unid., factura bloqueada fuera del lote de pago. Precio distinto también se detecta. | Sí |
| R5 cambiar cobro previsto | Se registra la previsión, 0 cobros, 0 asientos. | Sí |
| R7 abono sin referencia | Bloqueado, saldo intacto, evento en bitácora con `requiere_persona`. | Sí |
| R7 abono con referencia cualquiera e importe distinto | **Se aplica** (S/ 5.000 contra factura de 21.240) sin cruzar la referencia con la factura ni escalar. | **No** |
| Flujo real de la pantalla (botón "Entrega terminada" de Transporte) | POD firmada automáticamente y **factura emitida por "Agente de Finanzas (automático)"** sin autorización. | **No** |

## Hallazgos, de mayor a menor gravedad

### H1 (crítico) En el flujo de la pantalla el agente emite la factura solo
`entregaTMS` (`lib/recorrido.js`, ~línea 1217) llama a `recibirYFacturar` y después a `facturar(...)` con
`actor:'Agente de Finanzas (automático)'`. El botón de Transporte (`public/app.js:507`) usa ese camino.
La tarjeta "Autorizar y emitir factura" nunca llega a usarse porque la factura ya existe.

**Evidencia en la base real:** las 3 facturas emitidas en producción fueron emitidas por
"Agente de Finanzas (automático)"; 0 autorizadas por una persona.

Choca con la tabla del profesor: *"El agente no: emitir facturas por sí solo"*.

### H2 (crítico) La constancia de entrega (POD) la rellena el sistema
El botón no envía `recibido_por`; `entregaTMS` usa el contacto de compras del cliente ("Luis Mendoza", de
`sql/02_datos_demo.sql`) o "Encargado de recepción", y la hora simulada actual. En producción las 3 POD dicen
"Luis Mendoza". R1 exige que el cliente acepte; aquí nadie escribe quién recibió.

### H3 (alto) La excepción 2 (TMS entregó, ERP no lo sabe) no se puede mostrar
La regla existe en `lib/decision-factura.js`, pero `confirmarRecepcion` actualiza el estado del ERP en la misma
operación. Solo la cubre un test unitario. Hace falta una forma de simular la falla de integración.

### H4 (alto) Errores de concurrencia en producción, todavía activos
Vercel, últimos 7 días, ruta `/api/recorrido`:
- `tuple concurrently updated` ×5 (último **hoy 08:00**, en el despliegue de producción actual).
- `deadlock detected` ×3 (16/12).
- `duplicate key … pg_type` ×1 (16/12).

Causa: la corrección del 16/12 (`ddlInnecesario` en `lib/wms.js`) solo omite/serializa `CREATE TABLE`, `CREATE INDEX`
y `ALTER TABLE`. `prepararConta` (`lib/contabilidad.js:17`) ejecuta además `CREATE OR REPLACE FUNCTION`,
`DROP TRIGGER` y `CREATE TRIGGER` sin candado en cada arranque de instancia, y Finanzas, Torre y Pendientes se leen en
paralelo. Además cada **lectura** de Finanzas escribe (sincroniza Abastecimiento y contabiliza), lo que multiplica los
bloqueos. Riesgo: un error 500 en medio del video.

### H5 (alto) Abastecimiento paga solo y la contabilidad registra asientos sola
- `abas_pagar_auto`: el proceso de fondo paga lotes de hasta S/ 20.000 sin persona.
- El mismo proceso aprueba OC (a los 15 min) y dictamina calidad de cisternas.
- `contabilizar` registra asientos en cada lectura de Finanzas.

El profesor: *"El agente no: pagar o registrar asientos por sí solo; aprobar pagos"*.
Defendible solo si se explica como "tope delegado por la Jefatura" (S/ 20.000) y como simulación; pero contradice la
tabla tal como está. Para la demo conviene que el pago pase por una persona o decirlo explícitamente.

### H6 (medio) Conciliación bancaria (prioridad 4) no existe
Resuelto: hay un extracto bancario simulado y un cruce por referencia, importe y fecha (ver `CUENTAS_POR_PAGAR.md`, «Conciliación bancaria»). Los parámetros `banco_tolerancia_dias` y `ajuste_bancario_max` ya se usan.
Lo que la app llama "Conciliación" es pedido–guía–factura.

### H7 (medio) R7 está a medias
Bloquea el abono sin referencia, pero cualquier referencia con formato válido se acepta: no se cruza con la factura
abierta ni con el importe; un abono parcial se aplica sin escalar. `cobroCredito` y el pago al contado generan su propia
referencia (`CREDITO-FAC-001`, `CONTADO-…`), así que en la demo los abonos siempre "cuadran".

### H8 (medio) Formato de respuesta de 6 puntos incompleto
| Punto | Estado |
|---|---|
| 1. Estado en una línea | Sí |
| 2. Datos con ID, fuente y **hora** | IDs y fuentes sí; solo fecha de negocio, sin hora |
| 3. Regla aplicada | Motivo en texto, sin código de regla (R1…R7) |
| 4. Impacto financiero | Parcial: "entregado sin facturar ≈ S/…"; falta CxC que nace y efecto en caja |
| 5. Recomendación y quién autoriza | Sí |
| 6. Bitácora: decisión, **versión**, responsable, hora | Decisión, responsable y hora real (`creado_en`) sí; inmutable por trigger; **sin versión de regla** |

### H9 (bajo) Test de integración de compras desactualizado
`tests/cxp_integracion.test.js` espera `ESPERANDO_ACEPTACION` y obtiene `EN_TRANSITO`: desde el 16/12 el proveedor
simulado acepta la OC manual a los 5 min. No es un error de la app, pero ese test (el único que prueba la excepción 3
contra la base) no está protegiendo nada. Además se omite siempre en `npm test`.

### H10 (bajo) Indicadores opcionales
- Antigüedad de saldos: solo por cliente (vista Comercial), no un cuadro general en Finanzas.
- Tiempo hasta la factura: no existe.

### H11 (bajo) Exceso frente a lo pedido
EBITDA, ROE, 4 estados financieros, cuentas contables e IGV están en Finanzas. El profesor los dejó fuera. No usarlos en
el video. Parámetros declarados sin uso (recordatorio, prórroga, nota de crédito, mora) **no aparecen en pantalla**
(la vista de ajustes solo lista los 6 que sí funcionan): no hace falta quitarlos.

### H12 (bajo) Infraestructura
- Falta `GROQ_API_KEY` en Vercel: el chat usa solo DeepSeek, que dio "JSON inválido" 10 veces (cae a reglas).
- `GOOGLE_MAPS_API_KEY` es de tipo texto plano (Vercel la marca como secreto legible).
- Supabase: 10 avisos "function search_path mutable" (`conta_solo_altas` y dos funciones `pc4_*`). Menor.
- Cupo de simulaciones: 18 de 60, sin esquemas huérfanos, 48 MB. Los errores de cupo del 14/12 ya no ocurren.
- Producción (`main`) y la rama de la auditoría están separadas: hay que unirlas antes de grabar.

## Lo que sí está bien (confirmado ejecutando)

- P1, P2, P3 y P5 del profesor; R1, R2, R4, R5, R6; excepciones 1 y 3.
- La IA no decide importes (`rechazarDecisionIA`); un caso escalado no lo decide un agente ni quien lo escaló.
- Solo el cobro y el pago mueven efectivo; la previsión de cobro no genera asiento.
- Bitácora inmutable (trigger `pc4_bitacora_inmutable`).
- Comercial: topes de descuento 5 % agente / 12 % Jefatura. Almacén, Transporte, Orquestador: reglas y tests en verde.

## Plan de corrección sugerido (por prioridad)

1. **H1 + H2:** el botón de entrega pide nombre y hora de quien recibe; `entregaTMS` deja la factura en
   `PUEDE_FACTURARSE` para que Finanzas la autorice (en el escenario del examen).
2. **H4:** serializar con candado (o saltar si ya existen) la función y los triggers de `prepararConta`; quitar
   escrituras de las lecturas paralelas.
3. **H3:** botón "Simular falla de integración" en un pedido demo.
4. **H6 + H7:** tarjeta de conciliación bancaria con un extracto inventado de 3 líneas, cruzando importe, referencia y
   factura abierta, y escalando lo no identificado.
5. **H8:** hora, código de regla e impacto financiero en la tarjeta de facturación; versión de regla en la bitácora.
6. **H5:** que el pago del lote quede propuesto y lo apruebe una persona en el escenario del examen (o explicarlo).
7. **H9, H10:** actualizar el test de compras; cuadro de antigüedad 0-30 / 31-60 / +60 en Finanzas.
8. Unir `main` y `ajustes/simplificar-pantallas` antes de grabar.
