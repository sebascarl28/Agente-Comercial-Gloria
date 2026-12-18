# Sistema integrado de agentes Gloria — GE703 (UNI · examen final)

Prototipo académico con datos sintéticos. Parte del trabajo comercial de las PC3 y PC4 (repositorio de Sebastián) y lo extiende con almacén, transporte, mantenimiento, abastecimiento, finanzas y un Orquestador / CEO. Diseñado para **Comercial La Alameda S.A.C.** y clientes mayoristas/distribuidores.

**Para el examen final, empezar por [GUIA_EXAMEN_FINAL.md](GUIA_EXAMEN_FINAL.md)** (índice de agentes, datos y cómo revisarlo) y [CASO_EXAMEN_ALAMEDA.md](CASO_EXAMEN_ALAMEDA.md) (el caso del examen: La Alameda, 300 cajas de leche entera UHT para el 22/12 a crédito con 8 % de descuento, entregadas en dos partes: 290 el 22/12 y 10 el 28/12).

**Abrir la demostración:** [Aplicación en Vercel](https://agente-comercial-gloria-ruben.vercel.app/) · [Código en GitHub](https://github.com/RubenCM21/Agente-Comercial-Gloria). Origen de PC3/PC4: [repositorio de Sebastián](https://github.com/sebascarl28/Agente-Comercial-Gloria).

El video documenta un recorrido; para la evaluación en vivo, abrir la página y pulsar **Nueva simulación** antes de iniciar cada caso.

## Qué incluye el prototipo

- Interfaz responsive roja, blanca y gris oscuro, con menú por proceso: Orquestador / CEO, Comercial (chat, clientes, productos, cotizaciones, pedidos, Jefatura Comercial), Abastecimiento y Producción (proveedores, abastecimiento, stock y lotes, plan de producción), Agentes (Comercial, Almacén, Transporte, Mantenimiento, Finanzas, cuentas por pagar y por cobrar) y Finanzas y Control (Jefatura de Finanzas, Evidencia).
- **DeepSeek** interpreta primero el lenguaje natural cuando hay una clave configurada; después se prueban Groq y su segundo modelo como respaldo. El backend, no la IA, consulta PostgreSQL y aplica reglas de negocio. Si ninguna API responde, el chat funciona en modo guiado (mensajes más limitados; se indica en pantalla).
- **La Alameda**: línea de crédito sintética de **S/ 30 000 a 30 días** aprobada previamente.
- Stock inicial de UHT: **250 cajas liberadas + 40 en inspección que NO cuentan como disponibles**; más órdenes de producción programadas en la línea UHT (la primera, de 80 cajas, dos días después de iniciar la simulación), que quedan disponibles tras 72 h de Calidad.
- Caso normal y excepción por stock, opciones de entrega parcial voluntaria o por faltante, fechas propuestas por el cliente y sugeridas por el ERP simulado.
- Descuentos: agente máximo **5 %** sujeto al margen; Jefatura Comercial evalúa **más de 5 % y hasta 12 %** y puede autorizar menos. El cliente debe aceptar el descuento ofrecido.
- Crédito: nueva empresa inicia en **S/ 0**; solicita opcionalmente una línea; Finanzas aprueba, contraoferta o rechaza y el cliente acepta/rechaza el monto antes de activar la línea.
- Pago contado, crédito aprobado o esquema académico de **anticipo 40 % + saldo 60 %**. La tabla PAGOS registra vencimientos, **no** cobros reales.
- Resumen al existir cotización; el pedido solo se registra cuando pago/entregas están acordados, no hay aprobaciones pendientes y el backend revalida stock y crédito. Las unidades en planes PP-PI se asignan **condicionalmente**: no equivalen a stock liberado ni fecha logística garantizada.
- Historial de versiones de cotización, bandejas internas por rol y conversaciones almacenadas en la base de datos.

## 1. Crear base de datos nueva en Supabase

1. Ve a <https://supabase.com/dashboard> y crea un **proyecto nuevo** para este repositorio. No utilices el proyecto anterior si deseas mantenerlos independientes.
2. En **SQL Editor**, ejecuta en orden `sql/01_esquema.sql`, `sql/02_datos_demo.sql`, `sql/03_simulaciones_aisladas.sql`, `sql/04_cotizaciones_multiproducto.sql` y `sql/05_escenario_pc3_360.sql` (escenario heredado de la PC3; la base lo necesita aunque el examen no lo use) y `sql/06_recorrido_postpedido.sql` (recorrido del pedido hasta el cobro). Continúa con `sql/08` a `sql/16` en orden numérico (no existe un archivo `07`): ventana de recepción, calendario operativo, compras de insumos, ubicación en mapa, abono del excedente, programación y emisión de OP, almacén (WMS) y cupo de simulaciones. El `05` no cambia los datos base de la demo normal y el `06` solo crea funciones. Si el proyecto ya funciona, no vuelvas a ejecutar los scripts de instalación; aplica solo migraciones pendientes.
3. En **Project Settings → Database → Connection string**, copia el URI del **Session Pooler** (o el método de conexión disponible). Revisa si el entorno de Vercel necesita IPv4. Usa `sslmode=require` cuando corresponda.
4. Una contraseña que contenga caracteres reservados como `@`, `#`, `/` debe ir codificada en la URL (`@` se convierte en `%40`).

El esquema crea las tablas `clientes`, `contactos_cliente`, `direcciones_entrega`, `productos`, `stock_lotes`, `plan_produccion`, `cotizaciones`, `cotizacion_detalle`, `historial_cotizaciones`, `solicitudes_credito`, `solicitudes_descuento`, `pedidos`, `entregas`, `pagos`, `reservas_stock`, `asignaciones_produccion` y `conversaciones`.

> **Datos ficticios:** los RUC, celulares, contactos, correos y direcciones precargados son deliberadamente de ejemplo. Las imágenes SVG son ilustraciones creadas para esta demo, no fotografías oficiales de productos Gloria.

## 2. Código y despliegue

Repositorio del examen final: **`RubenCM21/Agente-Comercial-Gloria`** (origen PC3/PC4: `sebascarl28/Agente-Comercial-Gloria`). El código vive en `public/` (interfaz), `api/` (endpoints), `lib/` (reglas y servicios), `sql/` (instalación y escenarios PC3 y PC4) y `tests/` (pruebas). Los cambios se revisan en una rama y se unen a `main` mediante una pull request. Vercel despliega automáticamente los cambios de `main` si el proyecto conserva su integración con GitHub.

## 3. Configurar Vercel

1. Si aún no existe el proyecto en Vercel, entra a <https://vercel.com/new> y selecciona **Import Git Repository** → `sebascarl28/Agente-Comercial-Gloria`.
2. Si solicita framework, elige **Other**. El proyecto ya contiene `vercel.json` con `outputDirectory=public` y funciones en `api/`.
3. En **Project Settings → Environment Variables**, configura las claves indicadas a continuación. Para el despliegue inicial puedes añadírselas antes del primer Deploy.
4. Para la instalación inicial pulsa **Deploy**. Después, comprueba en **Deployments** que el commit unido a `main` termine en **Ready / Production**. La URL raíz `/` abre el chat.

### Variables de entorno (credenciales de servicios, SOLO Vercel)

| Variable | Contenido |
|---|---|
| `DATABASE_URL` | URI privado PostgreSQL de **tu nuevo proyecto Supabase**. |
| `GROQ_API_KEY` | Tu clave de Groq para respaldo de la conversación. |
| `GROQ_MODEL` | `openai/gpt-oss-120b` (puedes sustituir por un modelo soportado en tu cuenta). |
| `DEEPSEEK_API_KEY` | (Opcional) Clave de DeepSeek. Si existe, se usa primero. Solo en Vercel o en tu `.env` local; nunca en el repositorio. |
| `DEEPSEEK_MODEL` | (Opcional) `deepseek-flash` por defecto. |
| `GROQ_MODEL_RESPALDO` | (Opcional) Segundo modelo de Groq; por defecto `openai/gpt-oss-20b`. |
| `IA_PROVEEDOR_PRIMERO` | (Opcional) `groq` para invertir la prioridad; sin esta variable, DeepSeek va primero. |

En ningún caso compartas `DATABASE_URL` ni claves Groq en chat, capturas de pantalla o archivos GitHub. Finanzas y Jefatura no requieren contraseña en esta demostración; sus decisiones siguen validadas por las reglas comerciales del backend.

**Importante:** esta demo sin acceso por roles permite que cualquier visitante de la URL use Finanzas y Jefatura en su propia sesión de simulación y consuma cuota de Groq. No usar con datos reales. Si Vercel protege los previews, el evaluador debe usar el dominio público de producción.

## 4. Probar en el navegador

1. Selecciona **Comercial La Alameda S.A.C.** en el chat.
2. Escribe **«Necesito 300 cajas de leche entera UHT para el 22 de diciembre»**. Con la simulación iniciada el 18/12/2026 indica **290 listas para el 22/12** (250 en almacén y 40 que salen de Calidad el 20/12) y **10 para el 28/12** (orden de producción del 20/12 + 72 h de Calidad + feriados y fin de semana), y propone las alternativas A, B y C.
3. Responde **«A»** (290 el 22/12 y 10 el 28/12) y **«Quiero pagar a crédito»** (La Alameda ya tiene S/ 30 000 a 30 días).
4. Solicita **8 %**. El agente crea una solicitud pendiente.
5. Abre **Jefatura Comercial**, revisa el margen y autoriza **8 %** sin introducir PIN. Al regresar al chat, el cliente debe **Aceptar descuento**.
6. Confirma la dirección registrada para las dos entregas y la ventana **de 9:00 a 13:00** para ambas.
7. **Confirmar pedido**: el ERP revalida stock, asignaciones, crédito y aprobaciones antes de registrar (total S/ 19 540,80).
8. **Clientes → Registrar nuevo cliente**. Usa un RUC de prueba de 11 dígitos no existente, elige `MAYORISTA` o `DISTRIBUIDOR`, luego **Solicitar crédito**. En Finanzas aprueba, contraoferta o rechaza. La decisión queda pendiente de aceptación del cliente; una oferta aprobada no activa la línea por sí sola.

El recorrido completo después del pedido (Calidad, Almacén, Transporte, Finanzas y Orquestador) está en `CASO_EXAMEN_ALAMEDA.md`.

## 5. Arquitectura y límites

```text
Navegador: public/index.html + styles.css + app.js
    ↓  API HTTPS de Vercel (demo pública sin contraseñas de acceso)
api/chat.js → lib/ai.js (Groq: interpreta/intenta conversar)
api/action.js → lib/service.js (cotizaciones, clientes, pagos, entregas, confirmación)
api/gestion.js → lib/service.js (decisiones de Finanzas y Jefatura validadas por reglas)
api/bootstrap.js → lectura del catálogo, stock y estado
    ↓
lib/db.js → PostgreSQL de Supabase (DATABASE_URL, solo en servidor)
```

- El chat **no inventa** stock, precio, crédito, descuentos autorizados ni promesas de entrega: se calculan/consultan en el backend. Si Groq falla, se usa un analizador guiado limitado.
- Una cotización admite hasta tres variedades de leche. El backend valida cantidades, descuentos y entregas por producto; cambiar una cantidad obliga a revisar la entrega y cualquier descuento autorizado.
- No integra SAP real, pasarela de pago, correos ni servicios de transportes; **simula integraciones** ERP (QM/PP-PI/stock/crédito) de forma auditable.
- Límite académico de seguridad: el acceso a las áreas es libre en esta demo. No emplear para operaciones con clientes verdaderos ni para producción empresarial. No hospedar datos personales reales.
- Se sugieren fechas mediante inventario y producción; el sistema no confirma automáticamente una fecha logística ni libera un lote que sigue en inspección.

## 6. Pruebas técnicas

Con Node.js 20 o posterior:

```bash
npm install
npm test
npm run check
```

Para ejecución local de API/cliente se necesita configuración del proyecto de Vercel y las variables privadas; puedes usar `npx vercel dev` con la cuenta correspondiente.

## 7. Guía para evaluar el agente

| Aspecto solicitado | Implementación y evidencia |
|---|---|
| Propósito, entradas y salidas | Atiende pedidos B2B. Recibe texto del cliente, variedad, cajas, fechas, pago y dirección; entrega cotización versionada, propuesta por producto y, tras confirmación, pedido. |
| Fuentes y herramientas | Catálogo, lotes liberados, planes de producción, línea de crédito y direcciones sintéticos en PostgreSQL; navegador, API de Vercel y proveedor de IA. No hay SAP real. |
| Reglas, permisos y responsable | `lib/service.js` valida stock, Calidad, margen, crédito y reserva. El cliente acepta entregas y ofertas. Jefatura decide descuentos especiales y Finanzas el crédito. En esta demo las pestañas no tienen autenticación; las decisiones son académicas. |
| Escalamiento y bitácora | Descuentos superiores a 5 % pasan a Jefatura; crédito insuficiente a Finanzas; falta de cobertura a Planeamiento. Las conversaciones, versiones y aprobaciones quedan registradas por simulación. |
| Supuestos y datos | Soles, cajas, IGV 18 %, crédito de ejemplo S/ 30 000 a 30 días y productos/direcciones ficticios. Las fechas logísticas son propuestas, nunca promesas; producción prevista depende de Calidad. |
| Uso de IA y validación humana | DeepSeek/Groq proponen interpretaciones. El servicio valida antes de actuar; el cliente acepta condiciones y el humano decide excepciones comerciales. El equipo debe revisar el recorrido en vivo y las cifras del resumen. |
| Fallos | Consultar `/api/health?groq=1` y Vercel → Logs. Si falla IA, probar el proveedor siguiente o reglas guiadas; si falla base de datos, revisar `DATABASE_URL`/pooler. Más detalles en la sección 6 de `GUIA_EXAMEN_FINAL.md`. |

**Caso del examen reproducible:** pulsa **Nueva simulación** y sigue los pasos de la sección 4 o de `CASO_EXAMEN_ALAMEDA.md` (La Alameda, 300 cajas UHT para el 22/12, alternativa A en dos entregas, 8 % autorizado por Jefatura, crédito). La validación técnica se obtiene ejecutando las pruebas (`npm test`) y la demostración en vivo.

---

**Hecho para una evaluación académica en GE703 – Sistemas Integrados Empresariales.**
