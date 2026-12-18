-- Ejecutar después de 01–08; no borra ni cambia sesiones existentes.
CREATE OR REPLACE FUNCTION public.demo_iniciar_calendario(p_id uuid,p_hoy date,p_uht_prod date,p_uht_disp date,p_eva_prod date,p_eva_disp date,p_fre_prod date,p_fre_disp date)
RETURNS text LANGUAGE plpgsql SET search_path=public,pg_temp AS $f$
DECLARE sc text; nueva boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  nueva := NOT EXISTS(SELECT 1 FROM public.demo_sesiones WHERE id_sesion=p_id);
  sc := public.demo_iniciar(p_id);
  IF nueva THEN
    EXECUTE format('UPDATE %I.plan_produccion SET fecha_produccion=CASE id_plan WHEN ''PPPI-UHT-01'' THEN $1 WHEN ''PPPI-EVA-01'' THEN $3 WHEN ''PPPI-FRE-01'' THEN $5 END, fecha_disponibilidad=CASE id_plan WHEN ''PPPI-UHT-01'' THEN $2 WHEN ''PPPI-EVA-01'' THEN $4 WHEN ''PPPI-FRE-01'' THEN $6 END WHERE id_plan IN (''PPPI-UHT-01'',''PPPI-EVA-01'',''PPPI-FRE-01'')',sc)
      USING p_uht_prod,p_uht_disp,p_eva_prod,p_eva_disp,p_fre_prod,p_fre_disp;
    EXECUTE format('UPDATE %I.stock_lotes SET fecha_vencimiento=$1+CASE WHEN id_lote=''LOT-FRE-01'' THEN 20 WHEN id_lote=''LOT-EVA-01'' THEN 270 ELSE 180 END',sc) USING p_hoy;
  END IF;
  RETURN sc;
END $f$;
REVOKE ALL ON FUNCTION public.demo_iniciar_calendario(uuid,date,date,date,date,date,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.demo_iniciar_calendario(uuid,date,date,date,date,date,date,date) TO postgres;
SELECT 'Calendario operativo preparado' AS estado;
