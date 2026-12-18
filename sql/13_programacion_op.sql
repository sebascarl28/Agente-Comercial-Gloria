-- PROGRAMACIÓN DETALLADA DE OP: hora de inicio y fin, recepción WMS, disponible estimado (tras Calidad), línea y lote.
-- Horas locales de Lima en texto 'YYYY-MM-DDTHH:MM:SS'. Idempotente; no borra datos.
-- Las simulaciones ya abiertas reciben las columnas y su programación al usarse (lib/db.js, lib/programacion-sesion.js).
ALTER TABLE public.plan_produccion
  ADD COLUMN IF NOT EXISTS inicio text,
  ADD COLUMN IF NOT EXISTS fin text,
  ADD COLUMN IF NOT EXISTS recepcion_fin text,
  ADD COLUMN IF NOT EXISTS disponible_estimado text,
  ADD COLUMN IF NOT EXISTS linea text,
  ADD COLUMN IF NOT EXISTS lote text;
SELECT 'Programación detallada de OP preparada' AS estado;
