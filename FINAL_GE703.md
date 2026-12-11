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
