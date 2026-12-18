// Reloj de la simulación por petición: hora simulada que envía la interfaz (X-Demo-Ahora) y «frontera»
// (la hora más lejana ya alcanzada en esa simulación). Si la hora pedida es anterior a la frontera, la sesión está
// en MODO HISTÓRICO: las lecturas ocultan lo ocurrido después y ninguna operación puede registrarse.
import {AsyncLocalStorage} from 'node:async_hooks';
const als=new AsyncLocalStorage();
export const TOLERANCIA_MIN=3;
export const ejecutarConReloj=(ctx,fn)=>als.run(ctx,fn);
export const relojActual=()=>als.getStore()||null;
export const ahoraSimulada=()=>als.getStore()?.ahora||null;
export const modoHistorico=()=>!!als.getStore()?.historico;
