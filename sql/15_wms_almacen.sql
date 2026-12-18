-- 15 · Almacén (WMS): lote físico desde Producción (TRP), estado WMS, posición, avance de Calidad y documentos.
-- Solo agrega columnas/CHECK en public (las simulaciones nuevas los heredan con LIKE ... INCLUDING ALL).
-- Las simulaciones ya abiertas se actualizan desde lib/wms.js (prepararWMS), que también registra los SKU «Otros productos».
ALTER TABLE public.stock_lotes
  ADD COLUMN IF NOT EXISTS referencia_op text,
  ADD COLUMN IF NOT EXISTS estado_wms text,
  ADD COLUMN IF NOT EXISTS posicion text,
  ADD COLUMN IF NOT EXISTS pct_calidad numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS documentos jsonb NOT NULL DEFAULT '[]'::jsonb;
DO $$BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.stock_lotes'::regclass AND conname='stock_lotes_estado_wms_check') THEN
    ALTER TABLE public.stock_lotes ADD CONSTRAINT stock_lotes_estado_wms_check CHECK (estado_wms IS NULL OR estado_wms IN ('EN_RECEPCION','EN_INSPECCION','LIBERADO','BLOQUEADO','RESERVADO','DESPACHADO'));
  END IF;
END$$;
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS almacen text;
UPDATE public.productos SET almacen=CASE WHEN id_producto='PRD-003' THEN 'ALM-FRIO' ELSE 'ALM-ATE' END WHERE almacen IS NULL;
DO $$DECLARE c record;BEGIN
  FOR c IN SELECT conname,pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid='public.productos'::regclass AND contype='c' LOOP
    IF c.def ~ '\mtipo\M' AND position('OTROS' IN c.def)=0 THEN EXECUTE format('ALTER TABLE public.productos DROP CONSTRAINT %I',c.conname); END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.productos'::regclass AND contype='c' AND position('OTROS' IN pg_get_constraintdef(oid))>0) THEN
    ALTER TABLE public.productos ADD CONSTRAINT productos_tipo_check CHECK (tipo IN ('UHT','EVAPORADA','FRESCA','OTROS'));
  END IF;
END$$;
