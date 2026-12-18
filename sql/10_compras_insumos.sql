-- Abastecimiento de materiales de envase; datos exclusivamente académicos.
CREATE OR REPLACE FUNCTION public.demo_compras_configurar(p_id uuid,p_hoy date)
RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $f$
DECLARE sc text;
BEGIN
  SELECT esquema INTO sc FROM public.demo_sesiones WHERE id_sesion=p_id;
  IF sc IS NULL THEN RAISE EXCEPTION 'Sesión no encontrada'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  EXECUTE format('CREATE TABLE IF NOT EXISTS %I.compras_insumos (
    id_oc text PRIMARY KEY, proveedor text NOT NULL, insumo text NOT NULL,
    cantidad integer NOT NULL CHECK(cantidad>0), precio_cent integer NOT NULL CHECK(precio_cent>0),
    fecha_oc date NOT NULL, fecha_prevista date NOT NULL, plazo integer NOT NULL DEFAULT 30,
    cantidad_recibida integer, fecha_recepcion date, factura text UNIQUE, fecha_factura date,
    total_cent integer, vencimiento date, referencia_pago text UNIQUE, fecha_pago date,
    estado text NOT NULL DEFAULT ''EMITIDA'' CHECK(estado IN (''EMITIDA'',''RECIBIDA'',''PENDIENTE_PAGO'',''PAGADA'')),
    eventos jsonb NOT NULL DEFAULT ''[]''::jsonb
  )',sc);
  EXECUTE format('INSERT INTO %I.compras_insumos(id_oc,proveedor,insumo,cantidad,precio_cent,fecha_oc,fecha_prevista)
   VALUES (''OC-001'',''Envases Andinos (demo)'',''Latas para leche evaporada'',10000,40,$1,$1),
   (''OC-002'',''Cartones del Pacífico (demo)'',''Envases de cartón'',5000,65,$1,$1),
   (''OC-003'',''Tapas Industriales (demo)'',''Tapas metálicas'',10000,12,$1,$1)
   ON CONFLICT(id_oc) DO NOTHING',sc) USING p_hoy;
END $f$;
REVOKE ALL ON FUNCTION public.demo_compras_configurar(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.demo_compras_configurar(uuid,date) TO postgres;
SELECT 'Compras de insumos y cuentas por pagar preparadas' AS estado;
