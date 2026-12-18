// Ficha de 4 líneas que se muestra arriba de cada agente: qué recibe, qué regla aplica, qué entrega y qué decide una persona.
// Responde al criterio «cómo actúan los agentes» del examen final. Los textos resumen reglas que ya aplica la app
// (README, GUIA_EXAMEN_FINAL.md, CASO_EXAMEN_ALAMEDA.md); si cambia una regla, se actualiza aquí.
const FICHAS={
  ag_orquestador:{
    nombre:'Orquestador / CEO',
    recibe:'El estado guardado del pedido: entregas, guías, facturas y bitácora de todos los agentes.',
    regla:'Deriva la siguiente tarea a partir de los datos y la envía al agente responsable. Solo ejecuta una acción cuando la persona lo pide en el chat.',
    entrega:'La siguiente acción, el área responsable y la bitácora ordenada del pedido.',
    persona:'Las aprobaciones y confirmaciones físicas siguen siendo de cada área.',
    sim:'El chat interpreta mensajes con IA (DeepSeek, con Groq de respaldo); los datos y personas son sintéticos.'},
  ag_comercial:{
    nombre:'Agente Comercial',
    recibe:'El pedido del cliente por el chat: productos, cantidades, fecha y forma de pago.',
    regla:'El pedido solo se confirma con pago y entregas acordados, sin aprobaciones pendientes, y revalida stock y crédito. Descuento: agente hasta 5 %, Jefatura hasta 12 %.',
    entrega:'Pedido confirmado con sus entregas pactadas y reservas de stock.',
    persona:'Jefatura Comercial aprueba descuentos; Finanzas aprueba crédito; el cliente acepta la oferta.',
    sim:'Clientes, RUC y precios son sintéticos.'},
  ag_almacen:{
    nombre:'Agente de Almacén',
    recibe:'El pedido confirmado y las reservas de stock por lote.',
    regla:'Se prepara por lote; los lotes en calidad no cuentan como disponibles. Si faltan cajas se exige «Confirmar picking parcial». La guía emitida no descuenta stock; la salida confirmada sí.',
    entrega:'Picking cerrado, embalaje y guía de remisión lista para transporte.',
    persona:'El operario confirma lo preparado físicamente; Calidad libera los lotes.',
    sim:'Plano y vista 3D esquemáticos; operario y cantidades físicas simuladas.'},
  ag_transporte:{
    nombre:'Agente de Transporte',
    recibe:'La carga preparada, la guía y la ventana de entrega prometida.',
    regla:'Valida peso, volumen, fecha y ventana contra la promesa vigente. Una demora actualiza la hora estimada y genera alerta.',
    entrega:'Salida confirmada, hora estimada y constancia de entrega (POD) con nombre y hora.',
    persona:'El conductor confirma salida y entrega; Logística aprueba una reprogramación.',
    sim:'La ubicación del vehículo y el mapa son simulados: no hay GPS ni flota real.'},
  ag_mantenimiento:{
    nombre:'Agente de Mantenimiento',
    recibe:'El plan de mantenimiento preventivo y por condición de cada máquina.',
    regla:'Las órdenes de producción no se cruzan con mantenimiento ni con la liberación posterior de la máquina.',
    entrega:'Disponibilidad y ventanas de parada por máquina; informa el impacto, no reprograma.',
    persona:'La Jefatura de Planta decide reprogramaciones (fuera del alcance de la demo).',
    sim:'Calendario, horas de parada y disponibilidad son sintéticos.'},
  ag_finanzas:{
    nombre:'Agente de Finanzas',
    recibe:'La entrega aceptada (constancia de entrega), la factura, los abonos y los pagos.',
    regla:'La factura sale tras la entrega aceptada (regla del caso académico, no una regla tributaria). Facturar no asume el pago: el cobro se registra aparte. Un abono sin identificar se escala antes de aplicarlo.',
    entrega:'Factura, cuenta por cobrar, proyección de cobros y conciliación documental (pedido – guía – factura). Concilia contra un extracto bancario simulado (referencia, importe y fecha) y deja los abonos sin identificar para una persona.',
    persona:'Finanzas registra el cobro y Tesorería autoriza los pagos.',
    sim:'Cuentas bancarias y abonos son simulados; no hay conexión con un banco real.'},
  evidencia:{
    nombre:'Evidencia del pedido',
    recibe:'Los registros que dejan todos los agentes en la bitácora.',
    regla:'Solo se muestran eventos que existen; nada se completa por inferencia.',
    entrega:'Quién aprobó qué, cuándo, y cómo cuadran los documentos.',
    persona:'Quien revisa decide si la evidencia alcanza.',
    sim:'Toda la evidencia es sintética.'}
};

export const fichaDe=v=>FICHAS[v]||null;

export function htmlFicha(v,h){
  const f=FICHAS[v];if(!f)return '';
  const e=h.esc;
  // Plegada por defecto: se ve una sola línea y se abre al explicar el agente.
  return `<details class="card ef-ficha"><summary><b>ℹ Qué hace este agente</b><span>Recibe · regla · entrega · lo decide una persona</span></summary><dl>
    <div><dt>Recibe</dt><dd>${e(f.recibe)}</dd></div>
    <div><dt>Regla que aplica</dt><dd>${e(f.regla)}</dd></div>
    <div><dt>Entrega</dt><dd>${e(f.entrega)}</dd></div>
    <div><dt>Lo decide una persona</dt><dd>${e(f.persona)}</dd></div></dl>
    <p class="ef-ficha-sim"><span class="ef-tag">Sintético / simulado</span> ${e(f.sim)}</p></details>`;
}

// Inserta la ficha justo debajo del título de la vista (el bloque .page-heading); si no hay título, la pone al inicio.
export function conFicha(v,html,h){
  const ficha=htmlFicha(v,h);
  if(!ficha||typeof html!=='string')return html;
  const m=/<div class="page-heading">[\s\S]*?<\/h1><p>[\s\S]*?<\/p><\/div><\/div>/.exec(html);
  if(!m)return ficha+html;
  const i=m.index+m[0].length;
  return html.slice(0,i)+ficha+html.slice(i);
}
