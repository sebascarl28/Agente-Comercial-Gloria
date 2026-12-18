# Caso del examen final — Comercial La Alameda: 300 cajas de leche entera UHT a crédito

Caso único que se presenta en el examen final (GE703). Recorre todos los agentes de punta a punta: Comercial, Abastecimiento y Producción, Mantenimiento, Calidad, Almacén (WMS), Transporte (TMS), Finanzas y el Orquestador / CEO. **Datos sintéticos.** Las cifras de este documento salen de una ejecución real del caso en la aplicación, iniciada el **viernes 18/12/2026** (ver la sección 9 si se inicia otro día).

## 1. El pedido

| Dato | Valor |
|---|---|
| Cliente | Comercial La Alameda S.A.C. (`CLI-LA-001`), línea de crédito S/ 30 000 a 30 días ya aprobada |
| Producto | Leche UHT Gloria Entera 1 L (`PRD-001`), caja de 12 envases |
| Cantidad y fecha pedida | 300 cajas para el **martes 22/12/2026** |
| Pago | Crédito (30 días) |
| Descuento | 8 % (lo pide el cliente; lo autoriza Jefatura Comercial) |
| Dirección | La predeterminada: ALAMEDA – Gran Mercado Mayorista de Lima, Av. de la Cultura 808, Santa Anita |
| Ventana de recepción | 09:00 a 13:00, la misma para las dos entregas |
| Alternativa elegida | **A**: 290 cajas el 22/12 y 10 cajas el 28/12 |

## 2. Cómo se reproduce (vista Cliente, chat comercial)

1. Pulsar **Nueva simulación** y elegir *Comercial La Alameda S.A.C.*
2. «Necesito 300 cajas de leche entera UHT para el 22 de diciembre» → el agente responde con las alternativas A, B y C (sección 3).
3. «A» → el agente muestra el precio (S/ 21 240,00 sin descuento) y pregunta la forma de pago.
4. «Quiero pagar a crédito» → lo carga a la línea de crédito y pregunta la dirección.
5. «Solicito 8 % de descuento» → el agente solo puede dar hasta 5 %; envía la solicitud a **Jefatura Comercial** (evaluó un tope de 8 % por volumen, margen e historial).
6. En **Personal de Gloria → Jefatura Comercial**, pulsar **Aprobar** (8 %). Volver a la vista Cliente.
7. «Acepto el descuento» → total actualizado S/ 19 540,80.
8. «Sí» (la dirección registrada) → «Para todas» (la misma dirección en las dos entregas).
9. «De 9:00 a 13:00» → «Solo para este pedido» → «Vale para las dos».
10. «Confirmo el pedido» → el ERP revalida stock, crédito y aprobaciones y registra el pedido.

## 3. Cómo se llegó a las alternativas A, B y C

El Agente Comercial no inventa fechas: las calcula el backend (`lib/planificacion.js`, función `fuentesProducto` y `escalera`) con el inventario y el plan de producción. La IA solo interpreta el mensaje del cliente.

**Paso 1 · Fuentes de abastecimiento, en orden de prioridad**

| Prioridad | Fuente | Cajas | Listas para entregar desde | Por qué |
|---|---|---:|---|---|
| 1 | Stock liberado (`LOT-UHT-01`, posición A-01-01) | 250 | 21/12 | Ya está en almacén, liberado por Calidad |
| 2 | Stock en cuarentena (`LOT-UHT-02`, A-01-05) | 40 | 21/12 | El análisis de Calidad termina el 20/12 a las 13:48; se entrega desde el día hábil siguiente |
| 3 | Orden de producción programada `OP-UHT-001` (línea LP-02, 80 cajas, lote `LOT-UHT-03`) | 10 de 80 | **28/12** | Ver el cálculo abajo |
| 4 | Orden nueva de emergencia | — | — | No hizo falta: con las tres fuentes se cubren las 300 cajas |

**Paso 2 · Cálculo de la fecha de las 10 cajas que faltan**

- `OP-UHT-001` se fabrica el **domingo 20/12 a las 10:00**. Dura 40 min (32 min de tránsito por las 10 máquinas de la línea UHT + 80 cajas ÷ 10 cajas/min) y termina a las 10:40.
- Recepción en almacén (WMS): 12 min → 10:52.
- Cuarentena de Calidad para UHT: **72 h** → queda liberable el **miércoles 23/12 a las 10:52**.
- La entrega se ofrece desde el día hábil siguiente a quedar disponible. El 24/12 y el 25/12 son días sin entregas (Nochebuena y Navidad en el calendario de la demo) y el 26 y 27 son sábado y domingo, así que la primera fecha hábil es el **lunes 28/12**.

**Paso 3 · La «escalera» de ofertas** (`lib/service.js`, `ofertaEntrega`)

Para el 22/12 hay listas 250 + 40 = **290 de las 300 cajas**. Como no está todo, el agente arma el nivel 1 de la escalera, que minimiza viajes:

- **A) En dos entregas:** 290 cajas el 22/12 y las 10 restantes el 28/12, en un solo viaje.
- **B) Solo lo disponible:** 290 cajas el 22/12; la cotización baja a 290 cajas.
- **C) Todo junto:** las 300 cajas el 28/12 (la fecha en que llega la última parte).

Debajo de las opciones el agente explica el «Por qué» de cada parte (las tres viñetas del paso 1) sin códigos internos. El cliente elige **A**.

**Si el cliente dice que necesita el resto antes** (nivel 2), el agente adelanta `OP-UHT-001` dos días, porque no está comprometida con otros clientes: se fabricaría el 19/12, quedaría lista el 22/12 a las 10:52 y la propuesta A pasaría a 290 cajas el 22/12 y 10 el 23/12. En este caso no se usó.

Nada se reserva hasta confirmar el pedido. Al confirmarlo, el ERP vuelve a validar el stock y deja las reservas: 250 de `LOT-UHT-01`, 40 de `LOT-UHT-02` y 10 asignadas condicionalmente a `OP-UHT-001`.

## 4. Precio, descuento y crédito

| Concepto | Valor |
|---|---|
| Precio de lista UHT | S/ 60,00 por caja sin IGV |
| Costo de la demo | S/ 46,00 por caja |
| Precio con 8 % | S/ 55,20 por caja → margen 16,67 % (mínimo exigido 15 %) |
| Subtotal (300 cajas) | S/ 16 560,00 |
| IGV 18 % | S/ 2 980,80 |
| **Total del pedido** | **S/ 19 540,80** |
| Entrega 1 (290 cajas) | S/ 16 008,00 + IGV S/ 2 881,44 = **S/ 18 889,44** |
| Entrega 2 (10 cajas) | S/ 552,00 + IGV S/ 99,36 = **S/ 651,36** |

- **Descuento:** el agente decide solo hasta 5 %. Entre más de 5 % y 12 % decide **Jefatura Comercial** (una persona), siempre que el margen no baje del mínimo. La aprobación de Jefatura no basta: el cliente tiene que **aceptar** el descuento ofrecido.
- **Crédito:** el total cabe en la línea disponible de S/ 30 000. Si no alcanzara, el pedido no se confirma hasta que Finanzas decida.

## 5. Producción, Mantenimiento y Calidad

**Producción (Abastecimiento y Producción).** Programa las OP de cada línea dentro de un horizonte de 10 días. La UHT se fabrica en la línea LP-02 (10 máquinas: estandarizadora, precalentador, homogeneizador, esterilizador UHT, enfriador, tanque pulmón aséptico, llenadora aséptica, tapas y código, encajonadora y paletizadora). En este caso, sus OP de UHT son `OP-UHT-001` (20/12, 80 cajas), `OP-UHT-002` (23/12, 50 cajas), `OP-UHT-003` (26/12) y `OP-UHT-004` (28/12). El pedido toma 10 cajas de `OP-UHT-001`; las otras 70 quedan libres para otros clientes. Cada OP completada es un lote único (`LOT-UHT-03`) que entra al almacén en cuarentena.

**Mantenimiento.** Publica el calendario preventivo y por condición de cada máquina (`MTTO_SEMANAL` y `MTTO_MENSUAL` en `public/produccion-plan.js`). El programador de OP no puede usar una máquina mientras está en mantenimiento ni durante su tiempo de liberación. Ejemplo visible en este caso: la llenadora aséptica `UHT-07` tiene mantenimiento preventivo todos los miércoles a las 06:00 (90 min más 180 min de liberación, hasta las 10:30). Por eso `OP-UHT-002` del miércoles 23/12 no arranca a las 10:00 (la primera hora candidata) y se programa a las **13:00**. Mantenimiento no reprograma pedidos: informa la disponibilidad de las máquinas, y esa disponibilidad define cuándo puede producirse cada OP y, con ella, la fecha que el Agente Comercial puede ofrecer.

**Calidad (dentro de Almacén).** Ningún lote se despacha sin liberación. La Dra. Elena Ríos (analista QM) pulsa **Liberar lote** en el inventario cuando termina la cuarentena; se emite el certificado (COA).

| Lote | Liberado | Certificado | Para |
|---|---|---|---|
| `LOT-UHT-02` (40 cajas) | 20/12 a las 13:48 | COA-LOT-UHT-02 | Entrega 1 |
| `LOT-UHT-03` (10 de 80 cajas) | 23/12 a las 10:52 | COA-LOT-UHT-03 | Entrega 2 |

## 6. Almacén (WMS)

El agente de Almacén trabaja por **entrega** (pestañas «Entrega 1 · 22/12 · 290 cajas» y «Entrega 2 · 28/12 · 10 cajas»). Los tiempos se calculan hacia atrás desde la ventana del cliente (`public/almacen-guia.js`): llegada 09:00 ← viaje ← carga ← planificación TMS y documentos ← packing ← picking.

| Paso | Entrega 1 (22/12) | Entrega 2 (28/12) |
|---|---|---|
| Picking | Empieza 05:34. Sebastián va a A-01-01 (`LOT-UHT-01`) y confirma «Encontré 250 cajas»; luego a A-01-05 (`LOT-UHT-02`): «Encontré 40 cajas» | Empieza 06:35. `LOT-UHT-03`: «Encontré 10 cajas» |
| Packing y embalaje (zona de staging) | Verificación con escáner, consolidación, stretch film, esquineros, zunchos y etiqueta de despacho: «Packing y embalaje terminados» | Igual, 10 cajas |
| Plan de carga y guía | PC-8C44F3BB y guía de remisión **GR-001**: «Confirmo el PC y la guía» | PC-8C44F3BB-2 y **GR-002** |
| Carga al camión | 22 min; termina 08:39: «Carga terminada» | 15 min; termina 08:39 |

**Reglas que aplica:** no se recoge más de lo reservado ni de un lote no liberado; si el operario encuentra menos cajas, el picking parcial exige confirmación y se reporta a Comercial; la guía no descuenta stock hasta la salida física; «Carga terminada» no se acepta antes de que termine la carga programada, para que el camión salga a su hora.

**Simulación 3D** (Agentes → Almacén): durante el picking la cámara sigue al operario con su transpaleta, viaje por viaje (una sola escena con los centros de acopio, la planta y el almacén). En packing enfoca la estación de staging mientras otras estaciones atienden otros pedidos, y en el despacho muestra el muelle con la flota y el camión asignado.

## 7. Transporte (TMS)

| Paso | Entrega 1 | Entrega 2 |
|---|---|---|
| Camión | VEH-02 · Furgón seco mediano (8 t) · placa C7M-409; recomendado por ocupación: 85 % con 2 paradas (3 480 kg, 11,6 m³) | VEH-02, ocupación 32 % (120 kg, 0,4 m³) |
| Tripulación | Luis Cárdenas, apto (5,7 h de jornada; pausa obligatoria a mitad de ruta), sin ayudante | Luis Cárdenas, apto (3,5 h), sin ayudante |
| Ruta | R1 (la óptima de 4 calculadas) · 14,2 km · S/ 61,53 | R1 · 10,4 km · S/ 45,10 |
| Salida → llegada | 08:39 → **09:00** (dentro de la ventana 09:00–13:00) | 08:39 → 09:00 |
| Constancia de entrega (POD) | Recibió Rosa Quispe a las 09:00, 290 cajas | Recibió Rosa Quispe a las 09:00, 10 cajas |

El TMS valida peso y volumen contra el vehículo y que la ruta llegue dentro de la ventana; si ninguna ruta llega a tiempo, pide coordinar otro horario y no deja salir. La entrega solo se registra cuando el reloj simulado alcanza la hora de llegada, y la POD exige el nombre de quien recibe (no se rellena con el contacto del cliente). El conductor reporta la entrega con «Entrega terminada» y el nombre en el campo *Constancia de entrega (POD)*. Mapa, GPS y conductor son simulados.

## 8. Finanzas

**Facturación (regla del caso: sin POD no hay factura).** Al registrar la POD, el agente evalúa la «Decisión de facturación» (`lib/decision-factura.js`): estado, datos consultados, regla, impacto financiero, recomendación y quién autoriza. La factura la **autoriza una persona** de Finanzas con el botón *Autorizar y emitir factura*.

| Factura | Fecha | Cajas | Subtotal | IGV | Total | Decisión del agente | Vence |
|---|---|---:|---:|---:|---:|---|---|
| FAC-001 | 22/12/2026 | 290 | 16 008,00 | 2 881,44 | 18 889,44 | PUEDE_FACTURARSE: tramo parcial pactado y aceptado; solo se factura ese tramo | 21/01/2027 |
| FAC-002 | 28/12/2026 | 10 | 552,00 | 99,36 | 651,36 | PUEDE_FACTURARSE: pedido completo, aceptación y ERP coinciden | 27/01/2027 |
| **Total** | | **300** | **16 560,00** | **2 980,80** | **19 540,80** | | |

Antes de la primera POD no existe ninguna factura: el pedido confirmado no se factura por adelantado.

**Cuentas por cobrar y cobro.** Cada factura crea su cuenta por cobrar a 30 días. No hay banco real: cada *⏭ Siguiente acción* simula un abono del cliente con su referencia de pago (50 % del saldo 15 días después y el resto al vencimiento, sin mora):

| Fecha | Abono | Referencia | Saldo del pedido |
|---|---:|---|---:|
| 12/01/2027 | 9 444,72 | ABONO-FAC-001-1 | 10 096,08 |
| 21/01/2027 (vence FAC-001) | 9 444,72 | ABONO-FAC-001-2 | 651,36 |
| 27/01/2027 (vence FAC-002) | 651,36 | ABONO-FAC-002-1 | 0,00 |

Un abono sin referencia válida se bloquea y queda como incidencia para una persona; reintentar la misma operación no duplica el cobro.

**Además, en Finanzas:**

- **Conciliación documental:** pedido, guía, POD y factura deben coincidir.
- **Conciliación bancaria contra un extracto simulado:** estados conciliado, solo ERP, solo banco, duplicado, importe distinto o fuera de plazo, con un puente de saldos que debe dar control 0. Los abonos sin identificar van a la Jefatura de Finanzas.
- **Proyección de caja:** cambiar la fecha prevista de un cobro no registra el cobro ni genera asiento.
- **Contabilidad:** asientos de partida doble por cada operación (ver `CONTABILIDAD.md`).
- **Cuentas por pagar con cotejo a tres vías** para los proveedores (ver `CUENTAS_POR_PAGAR.md`).

## 9. Orquestador / CEO y Evidencia

El **Orquestador** lee el estado real del pedido y dice qué toca, quién lo hace y hasta qué hora hay que esperar. No ejecuta tareas por su cuenta. La tarjeta *Caso del examen* muestra la cadena Comercial → Almacén → Transporte → Finanzas y en qué paso va el pedido (Mantenimiento y Producción aparecen como lo que condiciona la capacidad). El botón **⏭ Siguiente acción** adelanta el reloj simulado hasta el próximo paso y abre la pantalla del agente responsable. Su chat responde consultas citando la fuente ([ERP], [WMS], [TMS], [FIN]…).

La **bitácora** registra cada paso con fecha y hora simulada, rol y persona; es inmutable en la base de datos. Extracto de la ejecución:

| Hora simulada | Quién | Qué |
|---|---|---|
| 20/12 | Calidad · Dra. Elena Ríos | Liberó `LOT-UHT-02` (COA); 40 cajas reservadas al pedido |
| 22/12 05:34 | Almacén · operario | Reportó 250 y luego 290 de 300 cajas; cerró el picking del tramo pactado |
| 22/12 07:04 | Transporte · Fernando Ruiz | VEH-02 C7M-409, ocupación 85 %; tripulación apta; ruta R1 de 14,2 km, salida 08:39, llegada 09:00 |
| 22/12 07:04 | Almacén · Pedro Salazar | Emitió y confirmó el plan de carga PC-8C44F3BB y la guía GR-001 |
| 22/12 08:39 | Transporte · Luis Cárdenas | Despachó 290 cajas con GR-001 |
| 22/12 09:00 | Cliente | Recibió Rosa Quispe, 290 cajas |
| 22/12 09:00 | Finanzas | PUEDE_FACTURARSE; la persona responsable emitió FAC-001 por S/ 18 889,44 |
| 23/12 | Calidad | Liberó `LOT-UHT-03` (COA); 10 cajas reservadas al pedido |
| 28/12 06:35–09:00 | Almacén / Transporte / Cliente | Picking 300 de 300 (10 de este tramo), GR-002, entrega de 10 cajas a Rosa Quispe |
| 28/12 09:00 | Reglas ERP | OTIF original **CUMPLIDO** y renegociado **CUMPLIDO** |
| 28/12 09:00 | Finanzas | FAC-002 por S/ 651,36 |
| 12/01 a 27/01/2027 | Finanzas | Cobros con referencia; saldo del pedido S/ 0,00 |

**Evidencia** reúne los documentos del pedido (cotización, pedido, plan de carga, guías, constancias de entrega, facturas y cobros) y la bitácora completa.

## 10. Quién decide qué

| Decisión | Agente (reglas) | Persona |
|---|---|---|
| Alternativas de entrega y fechas | Calcula A, B y C con stock, cuarentena y OP | El cliente elige |
| Descuento 8 % | Evalúa margen y tope; no puede pasar de 5 % | Jefatura Comercial aprueba; el cliente acepta |
| Crédito | Verifica que la línea alcanza | Finanzas, si no alcanza |
| Liberar lote | Avisa cuándo termina la cuarentena | Calidad libera (COA) |
| Picking, embalaje, carga | Valida cantidades y tiempos | Operarios confirman lo físico |
| Camión, tripulación, ruta | Recomienda la mejor opción | Fernando Ruiz (Transporte) confirma |
| Entrega | Exige hora de llegada y nombre | El conductor registra la POD |
| Factura | Decide si puede facturarse y cuánto | Responsable de Finanzas autoriza |
| Cobro | Cruza importe, referencia y factura | Finanzas valida; incidencias a Jefatura de Finanzas |

## 11. Notas para reproducirlo

- Las fechas dependen del día en que se pulsa *Nueva simulación*: el inventario y el plan de producción de la demo se cargan relativos a ese día. Con inicio el 18/12/2026 se obtienen exactamente las cifras de este documento. Si se inicia otro día, cambian las fechas (y puede cambiar el reparto), pero no la lógica: el agente explica siempre el «Por qué» de cada fecha.
- Si el chat no reconoce una frase (por ejemplo, sin IA disponible pasa a reglas guiadas), usar las del paso 2 o los botones sugeridos debajo de cada chat.
- Para no pasar de 5 minutos en el video: preparar el pedido confirmado antes de grabar, mostrar en vivo la entrega 1 con *⏭ Siguiente acción* y explicar la entrega 2 desde el Orquestador y Evidencia.
