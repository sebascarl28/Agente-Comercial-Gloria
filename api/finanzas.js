// Panel de la Jefatura de Finanzas (actor humano externo, no un agente): recibe los casos que exceden la facultad del
// Agente de Finanzas con el expediente armado, decide, fija los topes, ve el reporte de decisiones y excepciones y puede
// revertir una decisión del agente. También expone tareas periódicas del agente (abonos sin identificar).
import {enSimulacion,consulta} from '../lib/db.js';
import {respuesta,errorJson,metodo,falla} from '../lib/http.js';
import {conRepo} from '../lib/recorrido-db.js';
import {recibirAbono} from '../lib/recorrido.js';
import {revisarCartera,registrarPromesaPago,solicitarProrroga,conciliarExtracto,proyectarFlujoCaja} from '../lib/finanzas-fase2.js';
import {panelJefatura,decidirEscalamiento,fijarParametro,revertirDecision,revisarAbonosPorIdentificar,decidirLineaEscalada} from '../lib/finanzas.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const id=(v,nombre)=>{if(typeof v!=='string'||!UUID.test(v))falla(`${nombre} inválido.`);return v;};
// El actor lo fija el servidor (no el navegador): en la demo es la Jefatura de Finanzas.
const JEFA='Jefatura de Finanzas (demo)';
const texto=(v,max=500)=>String(v??'').slice(0,max);
const acciones={
  decidir_caso:x=>decidirEscalamiento,
  decidir_linea:x=>decidirLineaEscalada,
  fijar_parametro:x=>fijarParametro,
  revertir:x=>revertirDecision,
  revisar_abonos:x=>revisarAbonosPorIdentificar,
  abono_banco:x=>recibirAbono,
  // Fase 2
  revisar_cartera:x=>revisarCartera,
  promesa_pago:x=>registrarPromesaPago,
  prorroga:x=>solicitarProrroga,
  conciliar_extracto:x=>conciliarExtracto,
  proyectar_caja:x=>proyectarFlujoCaja
};
const argumentos={
  decidir_caso:x=>({id_caso:id(x.id_caso,'Caso'),decision:x.decision,comentario:texto(x.comentario),id_pedido:x.id_pedido?id(x.id_pedido,'Pedido'):undefined}),
  decidir_linea:x=>({id_solicitud:id(x.id_solicitud,'Solicitud'),decision:x.decision,monto:Number(x.monto),plazo:Number(x.plazo_dias),motivo:texto(x.motivo)}),
  fijar_parametro:x=>({clave:texto(x.clave,60),valor:x.valor}),
  revertir:x=>({tipo:x.tipo,id_documento:id(x.id_documento,'Documento'),id_pedido:x.id_pedido?id(x.id_pedido,'Pedido'):undefined,motivo:texto(x.motivo)}),
  revisar_abonos:()=>({}),
  // ABONO_RECIBIDO del extracto sin pedido: queda por identificar (no se aplica).
  abono_banco:x=>({monto:Number(x.monto),fecha:x.fecha,referencia:texto(x.referencia,120),titular:texto(x.titular,120)}),
  revisar_cartera:()=>({}),
  promesa_pago:x=>({id_cxc:id(x.id_cxc,'Cuenta por cobrar'),fecha:texto(x.fecha,10),monto:x.monto==null||x.monto===''?undefined:Number(x.monto)}),
  prorroga:x=>({id_cxc:id(x.id_cxc,'Cuenta por cobrar'),dias:Number(x.dias),motivo:texto(x.motivo)}),
  conciliar_extracto:x=>({lineas:x.lineas,referencia:texto(x.referencia,60),saldo_inicial:x.saldo_inicial==null?null:Number(x.saldo_inicial),saldo_final:x.saldo_final==null?null:Number(x.saldo_final)}),
  proyectar_caja:x=>({saldo_inicial:x.saldo_inicial==null||x.saldo_inicial===''?undefined:Number(x.saldo_inicial)})
};
// Acciones que hace el agente (o Comercial) y no la Jefatura: el actor no es la persona del panel.
const DEL_AGENTE={promesa_pago:'Agente Comercial',prorroga:'Agente Comercial',conciliar_extracto:'Extracto bancario'};

async function atender(req,res){
  try{
    metodo(req,['GET','POST']);
    await consulta('SELECT public.demo_fin2_configurar($1::uuid)',[req.headers['x-demo-session']]);
    if(req.method==='GET')return respuesta(res,200,{ok:true,panel:await conRepo(repo=>panelJefatura(repo),{lectura:true})});
    const accion=req.body?.accion;
    if(!Object.hasOwn(acciones,accion))falla('Acción no reconocida.');
    const args={...argumentos[accion](req.body||{}),actor:DEL_AGENTE[accion]||JEFA};
    const resultado=await conRepo(repo=>acciones[accion]()(repo,args));
    respuesta(res,200,{ok:true,resultado,panel:await conRepo(repo=>panelJefatura(repo),{lectura:true})});
  }catch(err){errorJson(res,err);}
}

export default async function handler(req,res){
  try{await enSimulacion(req,()=>atender(req,res));}catch(err){errorJson(res,err);}
}
