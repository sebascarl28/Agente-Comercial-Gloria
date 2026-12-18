-- ABONO DEL EXCEDENTE DE CRÉDITO: si el total supera el crédito disponible, el cliente abona la diferencia
-- antes de confirmar (como el bloqueo por crédito del ERP). Idempotente; no borra datos.
-- Las simulaciones ya abiertas reciben las columnas al usarse (lib/db.js).
ALTER TABLE public.cotizaciones
  ADD COLUMN IF NOT EXISTS abono_requerido numeric(12,2),
  ADD COLUMN IF NOT EXISTS abono_referencia text,
  ADD COLUMN IF NOT EXISTS abono_fecha date;
SELECT 'Abono de excedente preparado' AS estado;
