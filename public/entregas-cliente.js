// Agrupa por producto y fecha. No cambia los orígenes ni la reserva persistida.
export function entregasCliente(entregas=[]){
 const grupos=new Map();
 for(const x of entregas){const fecha=String(x.fecha).slice(0,10),id=x.id_producto||'',k=id+'|'+fecha;const prev=grupos.get(k);grupos.set(k,{id_producto:id,fecha,cajas:(prev?.cajas||0)+Number(x.cajas)});}
 return [...grupos.values()].sort((a,b)=>a.fecha.localeCompare(b.fecha));
}
