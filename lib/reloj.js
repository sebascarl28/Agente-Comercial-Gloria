// Reloj simulado: permite «adelantar» la fecha de hoy N días SOLO dentro de una simulación, para probar casos que
// dependen del paso del tiempo (vencimientos, mora, recordatorios, vigencia de ofertas) sin esperar días reales.
// El desfase llega por petición (cabecera X-Demo-Dias) y viaja en un AsyncLocalStorage, igual que la sesión demo:
// una petición nunca hereda el desfase de otra. No toca la base de datos ni la hora real de auditoría (creado_en).
import {AsyncLocalStorage} from 'node:async_hooks';
const contexto=new AsyncLocalStorage();
export const MAX_DIAS_SIMULADOS=365;
export function normalizarDias(v){
  const n=Number(v);
  if(!Number.isFinite(n)||n<=0)return 0;
  return Math.min(Math.floor(n),MAX_DIAS_SIMULADOS);
}
export function ejecutarConDesfase(dias,funcion){return contexto.run({dias:normalizarDias(dias)},funcion);}
export function desfaseDias(){return contexto.getStore()?.dias||0;}
export function sumarDiasISO(iso,dias){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+dias);return d.toISOString().slice(0,10);}
// Fecha (AAAA-MM-DD) con el desfase aplicado.
export function aplicarDesfase(iso){const n=desfaseDias();return n?sumarDiasISO(iso,n):iso;}
// Instante ISO con el desfase aplicado (para vigencias de 48 h, alertas de 24 h, etc.).
export function ahoraSimulado(){return new Date(Date.now()+desfaseDias()*86400000).toISOString();}
