// Ilustraciones planas de equipos (referenciales, no fotos reales), con la paleta de la interfaz.
const C={fondo:'#f1f4f6',acero:'#c9d2db',linea:'#7d8b9b',oscuro:'#263648',rojo:'#b91c2b',claro:'#ffffff',agua:'#c3d5e3'};
const piso='<ellipse cx="60" cy="72" rx="48" ry="4" fill="#d4dbe2"/>';
const D={
  tanque:`${piso}<rect x="38" y="14" width="44" height="54" rx="10" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><rect x="38" y="30" width="44" height="6" fill="${C.rojo}"/><rect x="44" y="40" width="10" height="20" rx="3" fill="${C.claro}" opacity=".7"/><path d="M45 68v4M75 68v4" stroke="${C.oscuro}" stroke-width="3"/>`,
  placas:`${piso}<rect x="22" y="22" width="76" height="44" rx="4" fill="${C.claro}" stroke="${C.linea}" stroke-width="2"/>${[30,38,46,54,62,70,78,86].map(x=>`<rect x="${x}" y="26" width="5" height="36" fill="${C.acero}"/>`).join('')}<rect x="18" y="18" width="8" height="50" rx="2" fill="${C.oscuro}"/><rect x="94" y="18" width="8" height="50" rx="2" fill="${C.oscuro}"/><circle cx="60" cy="16" r="5" fill="${C.rojo}"/>`,
  homogeneizador:`${piso}<rect x="20" y="34" width="80" height="32" rx="5" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><rect x="30" y="18" width="40" height="18" rx="3" fill="${C.oscuro}"/>${[36,46,56].map(x=>`<rect x="${x}" y="10" width="6" height="10" fill="${C.linea}"/>`).join('')}<circle cx="84" cy="26" r="9" fill="${C.claro}" stroke="${C.linea}" stroke-width="2"/><path d="M84 26l5-4" stroke="${C.rojo}" stroke-width="2"/><rect x="26" y="46" width="30" height="6" fill="${C.rojo}"/>`,
  centrifuga:`${piso}<path d="M40 26h40l-8 24H48z" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><rect x="44" y="50" width="32" height="16" rx="3" fill="${C.oscuro}"/><ellipse cx="60" cy="26" rx="20" ry="6" fill="${C.claro}" stroke="${C.linea}" stroke-width="2"/><path d="M60 12v8" stroke="${C.rojo}" stroke-width="4"/>`,
  llenadora:`${piso}<rect x="18" y="20" width="84" height="18" rx="4" fill="${C.oscuro}"/>${[30,44,58,72,86].map(x=>`<path d="M${x} 38v8" stroke="${C.linea}" stroke-width="3"/><rect x="${x-5}" y="50" width="10" height="16" rx="2" fill="${C.claro}" stroke="${C.linea}"/>`).join('')}<rect x="14" y="64" width="92" height="5" fill="${C.acero}"/><rect x="22" y="24" width="20" height="6" fill="${C.rojo}"/>`,
  cabezal:`${piso}<rect x="44" y="12" width="32" height="26" rx="4" fill="${C.oscuro}"/><path d="M60 38v8" stroke="${C.linea}" stroke-width="4"/><rect x="50" y="46" width="20" height="18" rx="3" fill="${C.claro}" stroke="${C.linea}" stroke-width="2"/><rect x="50" y="46" width="20" height="5" fill="${C.rojo}"/><rect x="12" y="64" width="96" height="5" fill="${C.acero}"/><circle cx="28" cy="58" r="5" fill="${C.acero}"/><circle cx="92" cy="58" r="5" fill="${C.acero}"/>`,
  cajas:`${piso}<rect x="10" y="56" width="100" height="8" rx="2" fill="${C.oscuro}"/>${[18,46,74].map(x=>`<rect x="${x}" y="34" width="24" height="22" fill="#d9b98c" stroke="#a7865a" stroke-width="2"/><rect x="${x}" y="40" width="24" height="4" fill="${C.rojo}"/>`).join('')}<rect x="40" y="12" width="40" height="14" rx="3" fill="${C.acero}" stroke="${C.linea}"/>`,
  paletizadora:`${piso}<rect x="16" y="10" width="8" height="58" fill="${C.oscuro}"/><rect x="96" y="10" width="8" height="58" fill="${C.oscuro}"/><rect x="16" y="10" width="88" height="8" fill="${C.oscuro}"/><rect x="34" y="60" width="52" height="6" fill="#a7865a"/>${[[36,44],[60,44],[36,28],[60,28]].map(([x,y])=>`<rect x="${x}" y="${y}" width="24" height="16" fill="#d9b98c" stroke="#a7865a" stroke-width="2"/>`).join('')}<rect x="52" y="18" width="16" height="6" fill="${C.rojo}"/>`,
  evaporador:`${piso}<rect x="30" y="6" width="22" height="62" rx="8" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><rect x="66" y="22" width="22" height="46" rx="8" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><path d="M52 18h14M52 50h14" stroke="${C.linea}" stroke-width="3"/><rect x="30" y="30" width="22" height="5" fill="${C.rojo}"/><circle cx="77" cy="16" r="5" fill="${C.oscuro}"/>`,
  autoclave:`${piso}<rect x="14" y="24" width="92" height="38" rx="19" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><circle cx="33" cy="43" r="12" fill="${C.claro}" stroke="${C.linea}" stroke-width="2"/><rect x="58" y="36" width="36" height="5" fill="${C.rojo}"/><path d="M58 48h36" stroke="${C.linea}" stroke-width="2"/><path d="M30 62v8M90 62v8" stroke="${C.oscuro}" stroke-width="3"/>`,
  bomba:`${piso}<rect x="20" y="40" width="80" height="8" fill="${C.oscuro}"/><circle cx="46" cy="40" r="16" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><rect x="62" y="30" width="30" height="20" rx="4" fill="${C.rojo}"/><path d="M46 24V12h22" stroke="${C.linea}" stroke-width="4" fill="none"/><path d="M30 40H10" stroke="${C.linea}" stroke-width="4"/>`,
  cip:`${piso}${[22,48,74].map((x,i)=>`<rect x="${x}" y="22" width="22" height="44" rx="6" fill="${i===1?C.claro:C.acero}" stroke="${C.linea}" stroke-width="2"/>`).join('')}<path d="M33 16h52" stroke="${C.linea}" stroke-width="3"/><rect x="48" y="40" width="22" height="5" fill="${C.rojo}"/>`,
  montacargas:`${piso}<rect x="30" y="34" width="44" height="26" rx="4" fill="${C.rojo}"/><rect x="40" y="18" width="24" height="18" fill="none" stroke="${C.oscuro}" stroke-width="3"/><rect x="80" y="10" width="5" height="56" fill="${C.oscuro}"/><rect x="85" y="58" width="22" height="4" fill="${C.oscuro}"/><circle cx="40" cy="64" r="7" fill="${C.oscuro}"/><circle cx="68" cy="64" r="7" fill="${C.oscuro}"/>`,
  transpaleta:`${piso}<path d="M30 20l10 34" stroke="${C.oscuro}" stroke-width="4"/><rect x="34" y="48" width="18" height="14" rx="3" fill="${C.rojo}"/><rect x="50" y="58" width="56" height="5" fill="${C.oscuro}"/><circle cx="42" cy="66" r="5" fill="${C.oscuro}"/><circle cx="100" cy="66" r="3" fill="${C.oscuro}"/>`,
  camara:`${piso}<rect x="16" y="10" width="88" height="58" rx="4" fill="${C.claro}" stroke="${C.linea}" stroke-width="2"/><rect x="30" y="20" width="34" height="46" fill="${C.agua}" stroke="${C.linea}"/><rect x="58" y="40" width="3" height="10" fill="${C.oscuro}"/><path d="M82 24v14M75 31h14M77 26l10 10M87 26L77 36" stroke="${C.rojo}" stroke-width="2"/>`,
  balanza:`${piso}<rect x="18" y="54" width="84" height="10" rx="2" fill="${C.oscuro}"/><rect x="22" y="48" width="76" height="6" fill="${C.acero}"/><rect x="84" y="20" width="18" height="28" fill="${C.oscuro}"/><rect x="87" y="24" width="12" height="8" fill="${C.rojo}"/>`,
  racks:`${piso}${[16,48,80].map(x=>`<rect x="${x}" y="10" width="4" height="58" fill="${C.oscuro}"/>`).join('')}<rect x="100" y="10" width="4" height="58" fill="${C.oscuro}"/>${[26,46,64].map(y=>`<rect x="16" y="${y}" width="88" height="3" fill="${C.rojo}"/>`).join('')}${[[22,14],[54,14],[84,32],[22,32],[54,50]].map(([x,y])=>`<rect x="${x}" y="${y}" width="20" height="12" fill="#d9b98c"/>`).join('')}`,
  puertas:`${piso}<rect x="20" y="10" width="80" height="58" fill="${C.acero}" stroke="${C.linea}" stroke-width="2"/><rect x="26" y="16" width="32" height="52" fill="${C.claro}" stroke="${C.linea}"/><rect x="62" y="16" width="32" height="52" fill="${C.claro}" stroke="${C.linea}"/><rect x="52" y="38" width="4" height="10" fill="${C.oscuro}"/><rect x="64" y="38" width="4" height="10" fill="${C.oscuro}"/><rect x="20" y="10" width="80" height="5" fill="${C.rojo}"/>`
};
export function tipoMaquina(nombre=''){
  const n=String(nombre).toLowerCase();
  if(/tanque|silo/.test(n)&&!/refrigeraci[oó]n de silos/.test(n))return 'tanque';
  if(/refrigeraci/.test(n))return 'camara';
  if(/precalentador|pasteurizador|enfriador|esterilizador|intercambiador|secador/.test(n))return 'placas';
  if(/homogeneizador/.test(n))return 'homogeneizador';
  if(/estandarizadora|clarificadora/.test(n))return 'centrifuga';
  if(/llenadora/.test(n))return 'llenadora';
  if(/selladora|cerradora|aplicadora|etiquetadora|codificadora/.test(n))return 'cabezal';
  if(/encajonadora/.test(n))return 'cajas';
  if(/paletizadora/.test(n))return 'paletizadora';
  if(/evaporador/.test(n))return 'evaporador';
  if(/autoclave/.test(n))return 'autoclave';
  if(/cip/.test(n))return 'cip';
  if(/bomba/.test(n))return 'bomba';
  if(/montacargas/.test(n))return 'montacargas';
  if(/transpaleta/.test(n))return 'transpaleta';
  if(/c[aá]mara/.test(n))return 'camara';
  if(/balanza/.test(n))return 'balanza';
  if(/rack/.test(n))return 'racks';
  if(/puerta/.test(n))return 'puertas';
  return 'bomba';
}
export function svgMaquina(nombre,tam='md'){
  return `<svg class="maq-svg ${tam}" viewBox="0 0 120 80" role="img" aria-label="Ilustración referencial: ${String(nombre).replace(/"/g,'')}"><rect width="120" height="80" rx="8" fill="${C.fondo}"/>${D[tipoMaquina(nombre)]}</svg>`;
}
