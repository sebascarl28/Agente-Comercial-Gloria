# Guía del paquete de agentes — Examen final GE703

Sistema integrado de agentes para **Comercial La Alameda S.A.C.** y su cadena con Gloria (lácteos B2B): comercial, abastecimiento y producción, almacén, transporte, mantenimiento y finanzas, coordinados por un **Orquestador / CEO**.
Prototipo académico con **datos sintéticos**. Grupo: `[Gx]` · Empresa: `[completar]` · Integrantes: `[completar]`.

> Esta guía responde a la sección 9 de la plantilla del informe (índice de archivos, caso y datos, cómo revisar, requisitos, limitaciones). Si algo de esta guía no coincide con la aplicación, vale la aplicación.

## 1. Índice: agentes y dónde están

| Agente | Qué resuelve | Código principal | Dónde verlo en la app (Personal de Gloria) |
|---|---|---|---|
| **Comercial** | Atiende al cliente por chat: cotiza, negocia descuento y crédito, acuerda entregas y confirma el pedido | `lib/service.js`, `lib/ai.js`, `lib/dialogo.js`, `lib/negociacion.js`, `api/chat.js` | Vista **Cliente** (chat) · Agentes → Agente Comercial · Jefatura Comercial |
| **Abastecimiento y Producción** | Compra de insumos y leche; programa órdenes de producción (OP) y su liberación por Calidad | `lib/abastecimiento.js`, `lib/compras.js`, `lib/planificacion.js`, `lib/lotes-produccion.js` | Abastecimiento · Plan de producción · Stock y lotes |
| **Almacén** | Picking por lote, embalaje, plan de carga y guía de remisión | `lib/wms.js`, `lib/almacen-chat.js` · `public/almacen-ui.js`, `public/almacen-wms3d.js` | Agentes → Agente de Almacén |
| **Transporte** | Valida peso, volumen y ventana; salida, ETA, incidencias y constancia de entrega (POD) | `lib/transporte.js`, `lib/recorrido.js` · `public/transporte-ui.js`, `public/tms-ui.js` | Agentes → Agente de Transporte |
| **Mantenimiento** | Calendario preventivo y por condición; disponibilidad por máquina | `public/mantenimiento-ui.js`, `public/produccion-plan.js`, `sql/09_calendario_operativo.sql` | Agentes → Agente de Mantenimiento |
| **Finanzas** | Factura tras la entrega aceptada, cuentas por cobrar y por pagar, cotejo a tres vías, conciliación documental, proyección de caja | `lib/finanzas.js`, `lib/cxp.js`, `lib/contabilidad.js`, `lib/decision-factura.js` · `public/fin-ui.js`, `public/cxp-ui.js` | Agentes → Agente de Finanzas · CxP · CxC · Jefatura de Finanzas |
| **Orquestador / CEO** | Lee el estado del pedido, indica la siguiente tarea y el área responsable, responde consultas y deja la bitácora | `lib/orquestador.js`, `lib/orquestador-saber.js`, `lib/torre-control.js`, `lib/torre-chat.js` · `public/orquestador2-ui.js` | CEO / Orquestador |
| **Evidencia** | Qué pasó, quién lo aprobó y cómo cuadran los documentos | `public/recorrido-ui.js`, `lib/recorrido.js` | Evidencia |

Los agentes del menú *Agentes* (Comercial, Almacén, Transporte, Mantenimiento y Finanzas), Evidencia y el Orquestador muestran arriba un recuadro plegable **«ℹ Qué hace este agente»**: qué recibe, qué regla aplica, qué entrega y qué decide una persona.

Otros archivos útiles: `public/agente-ficha.js` (textos de esos recuadros), `sql/` (base de datos y datos de prueba), `tests/` (pruebas automáticas), `AUDITORIA_EXAMEN_FINAL.md` (revisión previa al examen).

## 2. Caso y datos de prueba

**Datos sintéticos:** clientes, RUC, direcciones, precios, conductor, vehículos y cuentas son de demostración. Productos: `PRD-001` leche UHT, `PRD-002` leche evaporada, `PRD-003` leche fresca. Cliente base: Comercial La Alameda (`CLI-LA-001`), crédito de ejemplo S/ 30 000 a 30 días. Moneda S/, IGV 18 %.
Se cargan con `sql/02_datos_demo.sql` y los escenarios `sql/05_*` y `sql/06_*`.

**Caso del examen** (único; detalle completo, cifras y explicación de cada agente en [CASO_EXAMEN_ALAMEDA.md](CASO_EXAMEN_ALAMEDA.md)): Comercial La Alameda pide **300 cajas de leche entera UHT para el 22/12/2026, a crédito**, en su dirección predeterminada (Av. de la Cultura 808, Santa Anita) con ventana de **09:00 a 13:00** y **8 % de descuento**. El agente ofrece tres alternativas y el cliente elige la **A: 290 cajas el 22/12 y 10 cajas el 28/12**, con la misma dirección y ventana para ambas entregas. Total S/ 19 540,80 con IGV (FAC-001 S/ 18 889,44 y FAC-002 S/ 651,36).

En cualquier pantalla, el botón **⏭ Siguiente acción** (arriba) adelanta el reloj simulado hasta el próximo paso del pedido y abre la pantalla del agente que lo atiende. Cada pantalla muestra arriba «👉 lo que toca ahora» y, si hay que esperar, hasta qué hora. Con dos entregas, Almacén, Transporte y Finanzas muestran una pestaña por entrega.
1. **Cliente / Comercial:** *Nueva simulación*, elegir La Alameda y escribir «Necesito 300 cajas de leche entera UHT para el 22 de diciembre». El agente explica por qué hay 290 listas (250 en almacén + 40 en Calidad hasta el 20/12) y por qué las 10 restantes llegan el 28/12 (orden de producción del 20/12 + 72 h de Calidad + feriados y fin de semana), y propone A, B y C. Responder «A», «Quiero pagar a crédito», «Solicito 8 % de descuento».
2. **Jefatura Comercial:** aprobar el 8 % (el agente solo llega a 5 %). En el chat: «Acepto el descuento», «Sí» (dirección registrada), «Para todas», «De 9:00 a 13:00», «Solo para este pedido», «Vale para las dos» y «Confirmo el pedido».
3. **Orquestador / CEO:** elegir el pedido; la tarjeta *Caso del examen* muestra en qué agente va y cuál es la siguiente tarea.
4. **Calidad (Almacén) / Producción / Mantenimiento:** Calidad libera `LOT-UHT-02` (40 cajas) el 20/12 y `LOT-UHT-03` el 23/12 con el botón «Liberar» del inventario. El plan de producción respeta las paradas de Mantenimiento (por ejemplo, la llenadora aséptica UHT-07 los miércoles).
5. **Almacén:** picking lote por lote («Encontré 250 cajas», «Encontré 40 cajas»), packing y embalaje en staging («Packing y embalaje terminados»).
6. **Transporte:** elegir el camión (VEH-02), la tripulación y la ruta (R1).
7. **Almacén:** «Confirmo el PC y la guía» y, al terminar la carga (08:39), «Carga terminada». El camión sale.
8. **Transporte:** llega a las 09:00; escribir el nombre de quien recibe en *Constancia de entrega (POD)* y pulsar «Entrega terminada».
9. **Finanzas:** la tarjeta «Decisión de facturación» indica PUEDE_FACTURARSE (tramo pactado); una persona pulsa *Autorizar y emitir factura* (FAC-001). Nace la cuenta por cobrar a 30 días.
10. **Repetir 4 a 9 para la entrega 2** (28/12, 10 cajas, FAC-002). Después, *Siguiente acción* simula los abonos del cliente hasta saldar el pedido.
11. **Evidencia:** bitácora y documentos del pedido (pedido, plan de carga, guías, constancias de entrega, facturas y cobros).

**Para no pasar de 5 minutos:** preparar el pedido antes de grabar, mostrar en vivo solo la entrega 1 con *Siguiente acción* y explicar la entrega 2 desde el Orquestador (proceso por entregas, documentos y bitácora).

**Fechas:** las cifras del caso se obtienen iniciando la simulación el 18/12/2026. Si se inicia otro día, el inventario y el plan de producción de la demo se desplazan con esa fecha y cambian las fechas ofrecidas; la lógica es la misma (ver la sección 11 de `CASO_EXAMEN_ALAMEDA.md`).

## 3. Cómo revisar el caso

1. Abrir la aplicación (sección 4) y elegir **Personal de Gloria**.
2. En **CEO / Orquestador** elegir el pedido: ver la tarjeta del caso, el proceso por entregas y los pendientes. Documentos y Bitácora están en paneles plegables.
3. Con *⏭ Siguiente acción* recorrer el pedido paso a paso, o abrir cada agente del menú y revisar su recuadro «ℹ Qué hace este agente» y su pantalla.
4. Verificar que las cifras coinciden entre agentes (cajas, importes, fechas) y en **Evidencia**.
5. Reproducir: *Nueva simulación* y repetir los pasos de la sección 2. Las pruebas automáticas se ejecutan con `npm test` (476 pruebas al 18/12/2026, todas pasan) y `npm run check`.

## 4. Requisitos y acceso

- **Aplicación desplegada (Rubén):** https://agente-comercial-gloria-ruben.vercel.app/ — no pide contraseña. Las vistas previas por rama de Vercel están protegidas por inicio de sesión de Vercel; usar el dominio principal.
- **Repositorio:** https://github.com/RubenCM21/Agente-Comercial-Gloria (rama `main`).
- **Para una instalación propia:** Node.js 20 o posterior, un proyecto Supabase (PostgreSQL) y uno de Vercel. Base **nueva**: ejecutar en orden numérico los archivos de `sql/` (`01` a `06` y `08` a `16`; no existe un archivo `07`). Base ya en uso: aplicar solo los que falten.
- **Variables de entorno** (solo en Vercel o en un `.env` local, nunca en el repositorio): `DATABASE_URL`; `DEEPSEEK_API_KEY` o `GROQ_API_KEY` (IA del chat; opcionales `DEEPSEEK_MODEL`, `GROQ_MODEL`, `GROQ_MODEL_RESPALDO`, `IA_PROVEEDOR_PRIMERO`, `GROQ_TIMEOUT_MS`); `GOOGLE_MAPS_API_KEY` (mapa de ubicación de entrega).
- **Este paquete no incluye contraseñas, URI de base de datos ni claves.** `node_modules` no se distribuye (`npm install`).
- Diagnóstico: `/api/health?groq=1`.
- **Armar el ZIP de entrega:** `npm run empaquetar -- --grupo Gx --empresa Nombre` crea `GE703_EF_Agentes_Gx_Nombre.zip` con los archivos del último commit (sin `node_modules` ni `.env`) y se detiene si encuentra claves o contraseñas (`scripts/empaquetar-zip.mjs`).

## 5. Real, sintético y simulado

| Elemento | Tipo | Nota |
|---|---|---|
| Clientes, productos, precios, stock, direcciones | Sintético | Cargados desde `sql/` |
| Reloj de la aplicación | Simulado | Velocidades x1 a x600; las fechas del caso dependen de él |
| Ubicación del vehículo, mapa de ruta, conductor | Simulado | No hay GPS ni flota real |
| Cuenta bancaria, abonos, conciliación | Simulado | El extracto bancario es sintético (derivado del ERP con fallas sembradas); no hay conexión con un banco real |
| Factura electrónica, guía de remisión, POD | Simulado | Documentos de demostración; no hay SUNAT ni SAP |
| Regla «factura tras la entrega aceptada» | Regla del caso académico | No es una regla tributaria universal |
| Interpretación del chat | IA | DeepSeek / Groq proponen la interpretación; el backend valida stock, precio, crédito y aprobaciones |
| Aprobaciones (descuento, crédito, liberación de lote, pagos) | Decisión humana | Sin inicio de sesión real: la persona se elige en la demo |

## 6. Limitaciones de revisión

- **Sin inicio de sesión real:** cualquiera con la URL usa todas las áreas; elegir una vista (Cliente, Personal, Proveedor) solo cambia los datos que se muestran. No usar datos reales.
- El **mapa de Google** requiere una clave válida y autorizada para el dominio; si falla, la demo continúa sin abrir esa ventana.
- La **IA** puede no estar disponible; el chat pasa al siguiente proveedor y, si todos fallan, a reglas guiadas.
- Los **chats de Almacén y del chofer** reconocen frases concretas; debajo de cada chat aparecen como botones las que corresponden al paso actual («Carga terminada», «Entrega terminada», etc.). La entrega solo se registra cuando el reloj simulado alcanza la hora de llegada: usar *⏭ Siguiente acción*.
- **La conciliación bancaria usa un extracto simulado.** Se cruza contra cobros y pagos del ERP por referencia, importe y fecha (estados: conciliado, solo ERP, solo banco, duplicado, importe distinto, fecha fuera de plazo) con un puente de saldos que debe dar control 0. Un abono sin identificar no se aplica a ninguna factura hasta que una persona lo identifique o lo escale a la Jefatura. Límites: el extracto no viene de un banco real y solo cubre cobros y pagos a proveedores; las comisiones no generan asiento automático.
- En el flujo guiado, la **factura se emite al registrar la entrega aceptada** (regla del caso: sin POD no hay factura). La tarjeta «Decisión de facturación» de Finanzas (en «+ Más detalle») muestra por qué se puede o no facturar; en la vista de Finanzas del pedido la emisión la autoriza una persona.
- El **cobro a crédito** se simula con *Siguiente acción* (el cliente paga 10 días después); no hay pasarela ni banco.
- La **contabilidad** (`CONTABILIDAD.md`) calcula asientos y estados con las operaciones de la demo; es un modelo de demostración, no un cierre contable real.

## 7. Documentos del repositorio

**Para el examen:** `README.md`, esta guía, `CASO_EXAMEN_ALAMEDA.md` (el caso completo y el papel de cada agente), `CASUISTICAS_PAGO_FACTURACION.md` (reglas de pago y facturación), `CUENTAS_POR_PAGAR.md` (proveedores y cotejo a tres vías) y `CONTABILIDAD.md` (módulo contable de Finanzas).
**Revisiones internas del grupo** (no son parte del caso): `AUDITORIA_EXAMEN_FINAL.md`, `AUDITORIA_AGENTES_VS_PROFESOR.md`, `DIAGNOSTICO_PROFUNDO.md`.
