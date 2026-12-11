# Examen final — fase 1

La rama conserva el motor comercial PC3/PC4 y las migraciones vigentes. La interfaz incorpora una identidad visual roja, blanca y gris oscuro y un centro de orquestación en la vista Personal de Gloria.

## Probar
1. Abrir la aplicación de la rama en Vercel (preview) con la configuración de Supabase existente, incluyendo SQL 06.
2. Confirmar un pedido por el chat o iniciar el escenario PC4.
3. Cambiar a Personal de Gloria → Orquestador. La API de recorrido deriva automáticamente la siguiente tarea de los datos persistidos. La bitácora muestra solo eventos existentes.
4. Abrir el área responsable, registrar la operación correspondiente, volver al orquestador o pulsar Actualizar estado.

## Alcance real
La coordinación de fase 1 es una decisión de solo lectura. No crea tareas persistentes ni ejecuta automáticamente despacho, factura o cobro. Conserva la operación manual existente. La sugerencia de transporte no implica reserva de vehículo. Los controles de la pantalla no sustituyen validaciones de escritura. No se han cambiado los modelos comerciales ni las claves. No requiere SQL adicional.

Siguientes fases: chat operativo de almacén con ubicaciones y picking por lote; reasignación transaccional de reservas; motor de eventos persistidos e idempotentes; asignación de transporte y guía previa a salida; POD, facturación y conciliación bancaria; mantenimiento predictivo y CEO mínimo. Mantener aprobación humana y datos sintéticos. No usar con datos reales.

## Pruebas
npm test
npm run check

## Fase 2 — Almacén conversacional
La vista de almacén ahora usa chat operativo con intérprete guiado, no IA generativa. El plano muestra cuatro posiciones sintéticas conocidas por identificador de lote. La consulta de alternativas lee stock libre vigente y liberado, excluyendo lotes ya reservados al pedido. **No reasigna reservas**, no corrige stock ni confirma cantidades por lote: el avance es acumulado por producto y se guarda en bitácora hasta un cierre explícito. El historial de mensajes de lectura se conserva solo mientras la página permanece abierta; el avance persistente se recupera al recargar. No necesita migración adicional.

Prueba: confirmar pedido normal (ej. 60 cajas evaporada). Personal → Almacén → «¿Dónde está la evaporada?» → «Solo encontré 50 cajas de las 60 solicitadas» → «¿Existe otro lote disponible?» → «Tengo 60 cajas de evaporada en total» → «Ya terminé» → «Confirmar picking». La última cantidad debe corresponder a una confirmación física real en la simulación. El orquestador deriva la tarea de transporte después del cierre, no antes. En el escenario PC4, la evaporada puede tener solo 40 cajas reservadas, por lo que 50 se rechazarán hasta que exista cobertura válida. Si falta producto, registra los totales de cada línea, cierra y revisa la propuesta comercial.

Pendiente: reasignación de lotes, trazabilidad por lote, guía automática, transporte conversacional y pruebas de ejecución independiente. El módulo PC4 anterior se conserva en código para regresión; el nuevo puesto reemplaza su pantalla principal.

## Fase 2.1 — Ajustes de experiencia a partir de la prueba del operario
El agente inicia con el pedido real, cantidades, lote y posición de la siguiente tarea (zonas secas antes de frío). Comprende las frases observadas, registra múltiples productos en una operación validada, usa el producto activo, entiende cajas restantes exactas sin duplicarlas y exige "Confirmar picking parcial" si faltan cajas. No altera automáticamente reservas ni interpreta otras cantidades adicionales ambiguas como suma. Se mantiene un intérprete guiado, no un LLM general. El portal cliente muestra hitos de preparación, despacho, entrega y facturación; se omiten textos técnicos del chat y cantidades internas de picking. Se mantienen avisos explícitos cuando hay cambios de entrega. Los mensajes antiguos y las preparaciones ya confirmadas no se reescriben; para reproducir la prueba desde cero usar una nueva sesión o un nuevo pedido.

## Fase 3 — Embalaje, guía y transporte
El cierre del picking no despacha: el operario Sebastián (perfil demo) confirma el embalaje en un panel independiente. Transporte valida peso, volumen, fecha y ventana respecto de la promesa vigente; el resultado activa la emisión de la guía por Almacén, dentro de la misma transacción. La guía EMITIDA no descuenta stock, no cuenta como despacho y no habilita POD. La salida confirmada actualiza la misma guía y descuenta existencias. La recepción acredita nombre y hora. Las demoras totales actualizan ETA y registran alertas internas cuando comprometen la ventana.
La capacidad se calcula con los supuestos anteriores de 12 kg y 0.04 m³ por caja. La estiba y el mapa son esquemáticos; no hay GPS, ni optimización física, ni flota real. El conductor se muestra mediante una ilustración, no una foto real. El chat usa reglas guiadas, no DeepSeek; se mantiene el comercial original. La recepción de mercancía de proveedores y la reasignación de reservas siguen pendientes. No se requiere SQL adicional (se aprovechan estado y JSON de la guía y bitácora existentes). En la demo la fecha de traslado puede ser posterior al reloj actual, al igual que en PC4; no representa un movimiento real.

## Fase 4 — Menos pasos e IA operativa
Se consulta DeepSeek (Groq de respaldo) desde el servidor para normalizar mensajes de almacén y consultas y demoras explícitas de transporte; la ejecución y las confirmaciones físicas permanecen en reglas. El contexto enviado al modelo se limita a cantidades, productos y estado. Los mensajes de consulta se envían al proveedor para su interpretación; los formatos de confirmación directa se resuelven localmente. Sin API disponible, el intérprete guiado continúa. Una sola confirmación de preparación/embalaje activa el plan por defecto y la guía desde Almacén si las reglas lo permiten. El conductor confirma salida y puede registrar POD con «Entregado a Juan Pérez a las 10:30»; se factura automáticamente en la misma transacción y se crea CxC, sin asumir el pago. La regla de factura tras entrega es del caso académico, no una regla tributaria universal. El cliente puede consultar la factura. La conciliación y el pago continúan como operaciones separadas. Sin migración SQL nueva. Pruebas del proveedor con HTTP simulado; verificar claves y despliegue real.
