-- AGENTE DE FINANZAS · Fase 2 (FIN-05 cartera y cobranza, FIN-07 conciliación bancaria, FIN-12 caja proyectada).
-- Ejecutar DESPUÉS de 07_finanzas.sql. Solo crea funciones en public; cada simulación crea sus tablas en SU esquema
-- la primera vez que se usa (idempotente; nunca reinicia lo registrado). Datos sintéticos.

CREATE OR REPLACE FUNCTION public.demo_fin2_configurar(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE
  v_sc text;
BEGIN
  PERFORM public.demo_fin_configurar(p_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('finanzas2-' || p_id::text, 0));
  SELECT esquema INTO v_sc FROM public.demo_sesiones WHERE id_sesion=p_id;
  IF v_sc IS NULL OR v_sc <> 'demo_' || replace(p_id::text,'-','') THEN
    RAISE EXCEPTION 'La sesión de demostración no está inicializada';
  END IF;
  IF to_regclass(format('%I.proyecciones_caja',v_sc)) IS NOT NULL THEN RETURN; END IF;

  -- FIN-05: promesa de pago (no cambia el vencimiento ni la contabilidad; solo la proyección de caja).
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.promesas_pago (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id_pedido uuid NOT NULL, id_cxc uuid NOT NULL,
    fecha_promesa date NOT NULL, monto numeric(12,2) NOT NULL CHECK (monto>0), registrada_por text NOT NULL,
    creado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);
  -- FIN-05: prórrogas de vencimiento (con el vencimiento anterior como evidencia).
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.prorrogas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id_pedido uuid NOT NULL, id_cxc uuid NOT NULL,
    dias integer NOT NULL CHECK (dias>0), vencimiento_anterior date NOT NULL, vencimiento_nuevo date NOT NULL,
    autorizado_por text NOT NULL, creado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);
  -- FIN-07: extractos bancarios cargados y su resultado (conteo por clase, puente, control).
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.extractos_bancarios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), referencia text NOT NULL, fecha_desde date NOT NULL, fecha_hasta date NOT NULL,
    saldo_inicial numeric(14,2), saldo_final numeric(14,2), lineas jsonb NOT NULL, resultado jsonb NOT NULL,
    cargado_por text NOT NULL, creado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);
  -- FIN-12: cada proyección guarda sus movimientos para explicar qué evento movió qué importe.
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.proyecciones_caja (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fecha date NOT NULL, saldo_inicial numeric(14,2) NOT NULL,
    movimientos jsonb NOT NULL, resultado jsonb NOT NULL, creado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);
  EXECUTE format('CREATE INDEX IF NOT EXISTS ix_promesas_cxc ON %I.promesas_pago (id_cxc)',v_sc);
  EXECUTE format('CREATE INDEX IF NOT EXISTS ix_prorrogas_cxc ON %I.prorrogas (id_cxc)',v_sc);
END;
$$;
REVOKE ALL ON FUNCTION public.demo_fin2_configurar(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.demo_fin2_configurar(uuid) TO postgres;

SELECT 'Agente de Finanzas fase 2 instalado: public.demo_fin2_configurar(uuid)' AS estado;
