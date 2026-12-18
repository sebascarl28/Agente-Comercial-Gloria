-- FECHA Y HORA DE EMISIÓN DE CADA OP (momento en que Planeamiento la programa). Hora local de Lima en texto.
-- Los documentos de Producción (SEM, RFC, ICO, TRP) se derivan del horario guardado y del reloj operativo.
ALTER TABLE public.plan_produccion ADD COLUMN IF NOT EXISTS emitida text;
SELECT 'Emisión de OP preparada' AS estado;
