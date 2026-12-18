// Identificador determinista, local a la sesión. La vida útil y posición son datos académicos.
export function loteDeProduccion(p){
 const cod={'PRD-001':'UHT','PRD-002':'EVA','PRD-003':'FRE'}[p.id_producto];
 if(!cod)throw Error('Producto sin política académica de lote.');
 return {id_lote:'LOT-PP-'+cod+'-'+p.id_asignacion,id_producto:p.id_producto,almacen:cod==='FRE'?'ALM-FRIO':'ALM-ATE',vida_dias:cod==='FRE'?20:cod==='EVA'?270:180};
}
