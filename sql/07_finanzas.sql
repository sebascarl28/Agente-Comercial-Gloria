-- AGENTE DE FINANZAS · Fase 1 (FIN-01, 02, 03, 04, 06, 08, 09 y bitácora).
-- Ejecutar DESPUÉS de 01 a 06. Solo crea funciones en public; cada simulación crea sus tablas en SU esquema demo_<uuid>
-- la primera vez que el Agente de Finanzas actúa (idempotente; nunca reinicia lo registrado). Datos sintéticos.

CREATE OR REPLACE FUNCTION public.demo_fin_configurar(p_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE
  v_sc text;
BEGIN
  -- Las tablas del recorrido (facturas, CxC, cobros, bitácora...) son la base del agente.
  PERFORM public.demo_pc4_configurar(p_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('finanzas-' || p_id::text, 0));
  SELECT esquema INTO v_sc FROM public.demo_sesiones WHERE id_sesion=p_id;
  IF v_sc IS NULL OR v_sc <> 'demo_' || replace(p_id::text,'-','') THEN
    RAISE EXCEPTION 'La sesión de demostración no está inicializada';
  END IF;
  -- Marcador de instalación completa: la última tabla agregada.
  IF to_regclass(format('%I.condiciones_facturacion',v_sc)) IS NOT NULL THEN RETURN; END IF;

  -- Bitácora: los eventos de Finanzas llevan el nombre del evento y el ID del documento; un abono sin identificar
  -- o una solicitud de crédito aún no tienen pedido. ALTER no dispara el trigger de solo altas.
  EXECUTE format('ALTER TABLE %I.bitacora_eventos ALTER COLUMN id_pedido DROP NOT NULL',v_sc);
  EXECUTE format('ALTER TABLE %I.bitacora_eventos ADD COLUMN IF NOT EXISTS evento text',v_sc);
  EXECUTE format('ALTER TABLE %I.bitacora_eventos ADD COLUMN IF NOT EXISTS id_documento text',v_sc);
  EXECUTE format('CREATE INDEX IF NOT EXISTS ix_bitacora_evento ON %I.bitacora_eventos (evento,creado_en)',v_sc);

  -- Topes y decisiones abiertas que la Jefatura de Finanzas ajusta (los valores por defecto viven en lib/finanzas-parametros.js).
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.parametros_finanzas (
    clave text PRIMARY KEY, valor jsonb NOT NULL, actualizado_por text NOT NULL,
    actualizado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);

  -- Crédito: estado SUSPENDIDO previsto (FIN-05) y expediente/regla de la decisión del agente (FIN-02).
  EXECUTE format('ALTER TABLE %I.clientes ADD COLUMN IF NOT EXISTS credito_suspendido boolean NOT NULL DEFAULT false',v_sc);
  EXECUTE format('ALTER TABLE %I.clientes ADD COLUMN IF NOT EXISTS motivo_suspension text',v_sc);
  EXECUTE format('ALTER TABLE %I.solicitudes_credito ADD COLUMN IF NOT EXISTS expediente jsonb',v_sc);
  EXECUTE format('ALTER TABLE %I.solicitudes_credito ADD COLUMN IF NOT EXISTS regla text',v_sc);
  EXECUTE format('ALTER TABLE %I.solicitudes_credito ADD COLUMN IF NOT EXISTS nivel text',v_sc);

  -- FIN-06: abonos del banco. Sin pedido = por identificar (no se aplica).
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.abonos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id_pedido uuid, id_cxc uuid,
    monto numeric(12,2) NOT NULL CHECK (monto>0), fecha date NOT NULL, referencia text, titular text,
    estado text NOT NULL CHECK (estado IN ('APLICADO','POR_IDENTIFICAR','ESCALADO','IDENTIFICADO')),
    creado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);

  -- FIN-09: notas de crédito (nunca se borran; se anulan).
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.notas_credito (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id_pedido uuid NOT NULL, id_factura uuid NOT NULL,
    numero text NOT NULL, fecha date NOT NULL, motivo text NOT NULL, lineas jsonb NOT NULL DEFAULT '[]'::jsonb,
    monto numeric(12,2) NOT NULL CHECK (monto>0), reduce_cxc numeric(12,2) NOT NULL DEFAULT 0, saldo_a_favor numeric(12,2) NOT NULL DEFAULT 0,
    estado text NOT NULL DEFAULT 'EMITIDA' CHECK (estado IN ('EMITIDA','ANULADA')), autorizado_por text NOT NULL,
    creado_en timestamptz NOT NULL DEFAULT now(), UNIQUE (id_pedido,numero))$q$,v_sc);

  -- FIN-08 y escalamientos: un caso con estado, responsable, evidencia y expediente.
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.casos_finanzas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id_pedido uuid, id_documento text,
    tipo text NOT NULL, motivo text NOT NULL,
    estado text NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA','EN_REVISION','RESUELTA')),
    responsable text NOT NULL, nivel text, ruta jsonb, evidencia jsonb NOT NULL DEFAULT '{}'::jsonb, expediente jsonb, decision jsonb,
    escalado_por text, decidido_por text, creado_en timestamptz NOT NULL DEFAULT now(), resuelto_en timestamptz)$q$,v_sc);
  EXECUTE format('CREATE INDEX IF NOT EXISTS ix_casos_responsable ON %I.casos_finanzas (responsable,estado)',v_sc);

  -- FIN-04: condición de facturación autorizada UNA sola vez por Jefatura Comercial.
  EXECUTE format($q$CREATE TABLE IF NOT EXISTS %I.condiciones_facturacion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), id_pedido uuid NOT NULL UNIQUE,
    modo text NOT NULL CHECK (modo IN ('POR_ENTREGA','ENTREGA_COMPLETA')), autorizado_por text NOT NULL,
    creado_en timestamptz NOT NULL DEFAULT now())$q$,v_sc);
END;
$$;
REVOKE ALL ON FUNCTION public.demo_fin_configurar(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.demo_fin_configurar(uuid) TO postgres;

SELECT 'Agente de Finanzas instalado: public.demo_fin_configurar(uuid)' AS estado;
