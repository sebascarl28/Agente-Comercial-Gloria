-- UBICACIÓN EXACTA DE ENTREGA (mapa de Google en el chat del cliente).
-- Ejecutar una vez después de 01–10. Idempotente; no borra datos.
-- Las simulaciones ya abiertas reciben las columnas al usarse (lib/db.js).
ALTER TABLE public.direcciones_entrega
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision,
  ADD COLUMN IF NOT EXISTS place_id text;
SELECT 'Ubicación de entrega preparada' AS estado;

-- Direcciones principales de los tres clientes demo: mercados mayoristas reales de Lima Este
-- (nombre del cliente + mercado). Las rutas salen siempre del mismo almacén (Planta Huachipa, ver public/mapas.js).
UPDATE public.direcciones_entrega SET direccion='ALAMEDA – Gran Mercado Mayorista de Lima, Av. de la Cultura 808',distrito='Santa Anita',
  referencia='Mercado mayorista (dirección real; cliente ficticio)',lat=-12.0390241,lng=-76.9464877,place_id='ChIJOTgTANPHBZERXIvJ7hhS1v8' WHERE id_direccion='DIR-LA-01';
UPDATE public.direcciones_entrega SET direccion='SANTA MARÍA – Mercado Mayorista Ceres, Vitarte',distrito='Ate',
  referencia='Mercado mayorista (dirección real; cliente ficticio)',lat=-12.04228,lng=-76.91989,place_id='ChIJMfPjZgDHBZERUXg9YKoE9s4' WHERE id_direccion='DIR-SM-01';
UPDATE public.direcciones_entrega SET direccion='NORTE CENTRO – Mercado de Productores, Av. de la Cultura 701',distrito='Santa Anita',
  referencia='Mercado mayorista (dirección real; cliente ficticio)',lat=-12.0420392,lng=-76.9465293,place_id='ChIJ7VXeQ5nGBZERzFt0qzGPO1Y' WHERE id_direccion='DIR-NC-01';
