# Contabilidad (módulo de Finanzas)

La contabilidad es un **módulo dentro de Finanzas**, no un agente. Cada movimiento económico deja un asiento de partida doble con cuentas PCGE a **2 dígitos**, la hora simulada del hecho y el documento de origen (en la glosa y en `doc`).

## Reglas
- **Partida doble:** `debe = haber`, cuentas del plan (`public/conta-modelo.js`), importes en céntimos enteros.
- **Idempotente:** cada evento tiene clave única (`VENTA:<id>`, `COBRO:<id>`, `COMPRA:<OC>`, `LECHE:<cisterna>`, `PAGO:<referencia>`, `ABONO-EXC:<id>`, `APERTURA`). Contabilizar dos veces no duplica.
- **Solo altas:** triggers impiden `UPDATE`/`DELETE` en `conta_asiento` y `conta_linea`; un error se corrige con un contra-asiento.
- **Reloj simulado:** `leerConta` filtra por `fecha_sim`; el modo histórico oculta lo posterior sin borrar nada.
- **Cuándo se contabiliza:** `contabilizar(q,ahora)` corre al sincronizar Abastecimiento, tras cada acción de pedido (`api/recorrido.js`) y en cada lectura de Finanzas. Las facturas, cobros y pagos ya existen en sus tablas; el asiento se genera a partir de ellas, no en la misma transacción de cada módulo. Si falla, la siguiente lectura lo reintenta.

### Fase 1 (hecha): eventos y cuentas
| Evento | Debe / Haber |
|---|---|
| Apertura (saldos base de la demo) | 10, 12, 21, 33 / 42, 45, 50 |
| Factura de venta | 12 / 70 + 40 |
| Cobro | 10 / 12 |
| Abono excedente del cliente | 10 / 12 (su aplicación posterior no mueve caja) |
| Compra (cotejo aprobado del proveedor) | 25 (o 24) + 40 / 42 |
| Liquidación de leche (CAL) | 24 / 42 |
| Pago a proveedor (incluye adelantos) | 42 / 10 |

La pestaña **C · Contabilidad** de Finanzas muestra el balance de comprobación y el libro diario.

## Fase 2 (hecha): Almacén, Producción, Transporte y Mantenimiento
| Evento | Fuente | Debe / Haber |
|---|---|---|
| Producción terminada (OP con lote, a costo estándar) | `plan_produccion` (`fin` ≤ reloj) | 21 + 62 + 63 / 24, 25, 41, 42 y 79 |
| Costo de ventas | entregas/facturas del pedido × costo estándar | 69 / 21 |
| Merma de producto rechazado | pedido | 65 / 21 |
| Almacén (WMS) | operación del pedido | 63 / 42 |
| Transporte (TMS) | costo de ruta y sobrecostos de las guías | 63 / 42 |
| Mantenimiento | cada OT preventiva ejecutada | 69 / 42 |

- **Producción:** el producto terminado entra con MD + MOD + CIF. Los materiales salen de 24/25; MOD y CIF se devengan (41/42) y se absorben con la **79**, que neutraliza ese gasto en resultados para que el costo vaya al inventario y llegue a 69 al vender.
- **Por pedido (costo de ventas, merma, WMS, TMS):** los importes salen de `economiaPedido`, la misma fuente del P&L. Se contabilizan **por diferencia** con lo ya registrado: si el devengado sube se agrega un asiento; si baja, un contra-asiento. Es idempotente y nunca edita asientos anteriores. Se ejecuta tras cada acción del pedido y en cada lectura de Finanzas; la hora del asiento es la del registro.
- **Mantenimiento:** la suma de OT ejecutadas coincide con el costo de mantenimiento del P&L de Finanzas.
- **Devengado y pagado:** MOD, CIF, almacén, transporte y mantenimiento se devengan en 41/42 y se liquidan al devengarse (`LIQ41`/`LIQ42`, tipo PAGO_DEVENGADO, Dr 41/42 / Cr 10), igual que la planilla; la caja de Finanzas también los descuenta. Las deudas con proveedores (compras y leche) no entran: salen por Cuentas por Pagar.
- **Baja de lotes:** un lote producido en la simulación que Calidad bloquea (NC) se da de baja a costo estándar (`BAJA:<lote>`, Dr 65 / Cr 21), una sola vez. Si el mismo producto además tuviera merma por pedido, podrían sumarse ambas pérdidas.

## Fase 3 · Devengos mensuales, estados financieros y proyección de caja
**Devengos del periodo** (`contabilizarPeriodo`, eventos `PER:<AAAA-MM>:<componente>`): se prorratean con el reloj simulado igual que el P&L gerencial (fracción del mes transcurrida) y se ajustan por diferencia, así que son idempotentes. Al pasar de mes, el mes anterior se cierra al 100 %.

| Componente | Asiento | Tipo |
|---|---|---|
| Resto del portafolio (`BASE.ventas_mes`) | 10, 69, 63 / 70, 42 (leche del portafolio por liquidar, para no dejar la 24 en negativo) | PORTAFOLIO |
| Planilla, ventas y servicios generales (`FIJOS`) | 62 o 63 / 10 | GASTO_FIJO |
| Depreciación | 68 / 39 | DEPRECIACION |
| Intereses de capital de trabajo | 67 / 10 | FINANCIERO |
| Impuesto a la renta (29,5 % de la utilidad antes de impuestos del libro; 0 si hay pérdida) | 88 / 40 | IMPUESTO |

**Estados financieros** (`public/conta-modelo.js`, puros; se muestran en Finanzas → «C · Contabilidad»): estado de resultados, balance general, flujo de efectivo (método directo, clasificado por tipo de asiento) y cambios en el patrimonio. Se derivan solo de los asientos y cada uno trae su verificación (`cuadra`): activo = pasivo + patrimonio, el flujo concilia con la cuenta 10 y el patrimonio concilia con el balance.

**Proyección de caja** (`proyectarCaja`): parte del efectivo del libro y proyecta `caja_horizonte_dias` (30 por defecto; editable por la Jefatura de Finanzas junto con `caja_minima`) con cobros según vencimiento, pagos de CxP según vencimiento (lo vencido, el primer día), planilla, intereses y flujo neto del portafolio. Lo vencido por cobrar no se proyecta. Alerta si el saldo baja de la caja mínima.

Límites conocidos: el estado de resultados del libro puede diferir levemente del P&L gerencial (redondeos y el costo devengado en 41/42); si se salta un mes completo sin consultar, sus devengos se cierran al volver a consultar; la caja del libro y la de Finanzas se concilian en pantalla (hoy coinciden al centavo; la caja gerencial ahora descuenta también los adelantos a proveedores que aún no tienen cuenta por pagar).

## Pendiente
- Pago diferido (con plazo) de los costos devengados y la baja parcial de un lote cuando solo parte de sus cajas se bloquea.
- Los saldos de apertura son supuestos de la demo (`BASE` en `public/fin-modelo.js`); el activo fijo neto es la cifra que cuadra el asiento.

## Pruebas
`tests/conta_modelo.test.js` (modelo puro) y `tests/cxp_integracion.test.js` (PostgreSQL real, con `PG_TEST_URL`): balance cuadrado, idempotencia, solo altas, ventas/cobros/abono excedente, compras y pagos, y modo histórico.
