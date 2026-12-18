-- Cupo de simulaciones: además de borrar las inactivas por más de p_antiguedad, si se llega al tope (60) se liberan
-- las más antiguas que llevan más de 15 minutos sin uso hasta dejar 50. Nunca se toca una sesión en uso.
CREATE OR REPLACE FUNCTION public.demo_limpiar(p_antiguedad interval DEFAULT interval '24 hours')
RETURNS integer LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE r record; n integer := 0;
BEGIN
  IF p_antiguedad < interval '1 hour' THEN RAISE EXCEPTION 'Mínimo 1 hora'; END IF;
  FOR r IN SELECT id_sesion,esquema FROM public.demo_sesiones
       WHERE ultima_actividad < now()-p_antiguedad FOR UPDATE SKIP LOCKED LOOP
    IF r.esquema !~ '^demo_[a-f0-9]{32}$' THEN RAISE EXCEPTION 'Nombre de esquema inesperado'; END IF;
    EXECUTE format('DROP SCHEMA IF EXISTS %I CASCADE',r.esquema);
    DELETE FROM public.demo_sesiones WHERE id_sesion=r.id_sesion;
    n := n+1;
  END LOOP;
  IF (SELECT count(*) FROM public.demo_sesiones) >= 60 THEN
    FOR r IN SELECT id_sesion,esquema FROM public.demo_sesiones
         WHERE ultima_actividad < now()-interval '15 minutes'
         ORDER BY ultima_actividad
         LIMIT GREATEST(0,(SELECT count(*) FROM public.demo_sesiones)-50) FOR UPDATE SKIP LOCKED LOOP
      IF r.esquema !~ '^demo_[a-f0-9]{32}$' THEN RAISE EXCEPTION 'Nombre de esquema inesperado'; END IF;
      EXECUTE format('DROP SCHEMA IF EXISTS %I CASCADE',r.esquema);
      DELETE FROM public.demo_sesiones WHERE id_sesion=r.id_sesion;
      n := n+1;
    END LOOP;
  END IF;
  RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public.demo_limpiar(interval) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.demo_limpiar(interval) TO postgres;
