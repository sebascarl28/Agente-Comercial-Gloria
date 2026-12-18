// Arma el ZIP de entrega del examen final: GE703_EF_Agentes_<grupo>_<empresa>.zip
//
// Uso:   node scripts/empaquetar-zip.mjs --grupo G3 --empresa Gloria [--salida carpeta]
//        npm run empaquetar -- --grupo G3 --empresa Gloria
//
// Qué hace:
//  1. Comprueba que no haya cambios sin guardar (commit) en archivos del repositorio.
//  2. Busca claves o contraseñas en los archivos que van a entrar y se detiene si encuentra alguna.
//  3. Crea el ZIP con «git archive»: solo archivos del repositorio; no entra node_modules ni ningún .env.
// No sube nada a ninguna parte. El video y el informe PDF se entregan aparte.
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync,existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';

const arg=n=>{const i=process.argv.indexOf('--'+n);return i>=0?process.argv[i+1]:undefined;};
const limpio=s=>String(s||'').trim().replace(/\s+/g,'_').replace(/[^A-Za-z0-9_-]/g,'');
const grupo=limpio(arg('grupo')),empresa=limpio(arg('empresa'));
if(!grupo||!empresa){
  console.error('Faltan datos. Ejemplo: node scripts/empaquetar-zip.mjs --grupo G3 --empresa Gloria');
  process.exit(1);
}
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64*1024*1024});
const raiz=git('rev-parse','--show-toplevel').trim();
process.chdir(raiz);

// 1) cambios sin guardar en archivos del repositorio
const sucios=git('status','--porcelain','--untracked-files=no').split('\n').filter(Boolean);
if(sucios.length){
  console.error('Hay cambios sin guardar (el ZIP solo incluye lo que está en el último commit):\n'+sucios.map(x=>'  '+x).join('\n'));
  console.error('Haz commit de esos cambios y vuelve a ejecutar.');
  process.exit(1);
}

// 2) búsqueda de claves y contraseñas (no se imprime el valor, solo archivo y línea)
const PATRONES=[
  ['URI de base de datos con contraseña',/postgres(?:ql)?:\/\/[^:\s'"]+:[^@\s'"]{3,}@/i],
  ['clave de Groq',/\bgsk_[A-Za-z0-9]{20,}/],
  ['clave tipo sk-',/\bsk-[A-Za-z0-9]{20,}/],
  ['clave de Google',/\bAIza[0-9A-Za-z_-]{35}/],
  ['clave privada',/-----BEGIN [A-Z ]*PRIVATE KEY-----/]
];
// Una base de datos en la propia máquina (p. ej. la de prueba del CI) no es una credencial.
const LOCAL=/@(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\//;
const archivos=git('ls-files').split('\n').filter(Boolean);
const hallazgos=[];
for(const f of archivos){
  if(/(^|\/)\.env(\.|$)/.test(f)&&!/\.example$/.test(f))hallazgos.push(`${f}: archivo de entorno en el repositorio`);
  if(/\.(png|jpe?g|gif|webp|ico|woff2?|zip|pdf)$/i.test(f))continue;
  let texto;try{texto=readFileSync(f,'utf8');}catch{continue;}
  texto.split('\n').forEach((linea,i)=>{for(const [n,r] of PATRONES)if(r.test(linea)&&!LOCAL.test(linea))hallazgos.push(`${f}:${i+1}: ${n}`);});
}
if(hallazgos.length){
  console.error('Se detuvo: posibles credenciales en el repositorio. Quítalas y vuelve a intentar:\n'+hallazgos.map(x=>'  '+x).join('\n'));
  process.exit(1);
}

// 3) ZIP
const nombre=`GE703_EF_Agentes_${grupo}_${empresa}`;
const carpeta=path.resolve(arg('salida')||path.join(raiz,'..'));
mkdirSync(carpeta,{recursive:true});
const destino=path.join(carpeta,nombre+'.zip');
git('archive','--format=zip','--prefix='+nombre+'/','-o',destino,'HEAD');
const kb=Math.round(statSync(destino).size/1024);
const commit=git('rev-parse','--short','HEAD').trim();

const esperados=['GUIA_EXAMEN_FINAL.md','README.md','public/agente-ficha.js','public/orquestador2-ui.js','lib/orquestador.js','sql/01_esquema.sql','tests/transporte_ef.test.js'];
const faltan=esperados.filter(f=>!archivos.includes(f));
console.log(`ZIP creado: ${destino}\n  ${archivos.length} archivos · ${kb} KB · commit ${commit}`);
console.log('  Sin node_modules ni archivos .env. Revisión de claves: sin hallazgos.');
if(faltan.length)console.log('  ATENCIÓN: faltan archivos esperados: '+faltan.join(', '));
if(!existsSync(destino))process.exit(1);
console.log('\nRecuerda completar en GUIA_EXAMEN_FINAL.md el grupo, la empresa y los integrantes antes de entregar,\ny subir a Uni Virtual también el video (.mp4) y el informe (.pdf).');
