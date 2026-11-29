# Redes: puesta en marcha (Instagram @krpos_)

Con esto apruebas todo desde el teléfono y la publicación ocurre sola en la nube. La Mac solo sirve para que el asistente cree y suba el contenido.

Los pasos marcados **[SOLO EL DUEÑO]** requieren tu cuenta de Meta, Cloudflare o Vercel. Todo se puede hacer desde el teléfono o la computadora. **Nunca pegues un token en un chat**: va solo en las variables de entorno de Vercel.

## 0. Cómo funciona
1. El asistente sube las piezas (`scripts/social-push.mjs`) y quedan **Por aprobar**.
2. Tú las revisas en `https://krsystem-corp.com/admin/redes` (instalable como app) y las apruebas.
3. Un cron externo llama cada 5 minutos a `/api/cron/social-publish`, que publica lo aprobado cuya hora ya llegó.
4. Sin credenciales de Instagram el sistema está en **modo seco**: marca las piezas como «simuladas» y no publica nada.

## 1. Aplicar la migración **[SOLO EL DUEÑO o quien tenga la base]**
La migración es solo aditiva (crea 4 tablas y 3 tipos nuevos): `prisma/migrations/20261128120000_social_redes/migration.sql`.
Con `ADMIN_DIRECT_URL` apuntando a la base del panel (Neon):
```
npx prisma migrate deploy
```
o pega el contenido del `.sql` en el editor SQL de Neon. Hazlo antes de desplegar este código.

## 2. Bucket de medios en Cloudflare R2 **[SOLO EL DUEÑO]**
1. Cloudflare → R2 → *Create bucket* (por ejemplo `kr-social`).
2. En el bucket: *Settings → Public access* → activa el dominio `r2.dev` o conecta un dominio propio (ej. `media.krsystem-corp.com`). Esa dirección es `R2_PUBLIC_BASE_URL` (sin barra final). Instagram descarga los archivos desde ahí, por eso debe ser pública. Las direcciones llevan un prefijo aleatorio no adivinable.
3. R2 → *Manage API tokens* → crear token con permiso **Object Read & Write** solo para ese bucket. Guarda `Access Key ID` y `Secret Access Key`.
4. El `Account ID` aparece en la página principal de R2.

## 3. Secretos propios **[SOLO EL DUEÑO]**
Genera dos cadenas largas distintas (mínimo 32 caracteres), por ejemplo con `openssl rand -hex 32`:
- `SOCIAL_INGEST_TOKEN`: lo usa el asistente para subir piezas.
- `CRON_SECRET`: lo usa el cron para llamar al publicador.

## 4. Instagram: app de Meta y token que no caduca **[SOLO EL DUEÑO]**
1. @krpos_ debe ser cuenta **profesional** y estar ligada a la página de Facebook (asset_id `1201642606373140`) dentro de Meta Business Suite.
2. `developers.facebook.com` → *Mis apps → Crear app* → tipo **Empresa**, vinculada a tu portafolio comercial.
3. Agrega el producto **Instagram** (API con inicio de sesión de Facebook) y **Inicio de sesión de Facebook para empresas**.
4. En Business Suite → *Configuración del negocio → Usuarios → Usuarios del sistema* → crear un usuario del sistema con rol **Administrador**.
5. Asígnale los activos: la **app** (control total), la **página** de Facebook y la **cuenta de Instagram** (control total).
6. *Generar token* para ese usuario, elige tu app, caducidad **Nunca**, y marca los permisos: `instagram_basic`, `instagram_content_publish`, `pages_show_list`, `pages_read_engagement`, `business_management`.
7. Copia el token directo a Vercel (paso 5). No lo pegues en ningún chat ni documento.
8. **IG user id**: en el Explorador de la API de Graph (con ese token) consulta `GET /{id-de-la-pagina}?fields=instagram_business_account`; el `id` que devuelve es `IG_USER_ID`.
9. Si la app está en modo desarrollo, el usuario del sistema ya puede publicar en sus propias cuentas; no hace falta la revisión de la app para publicar en tu propia cuenta.

## 5. Variables en Vercel **[SOLO EL DUEÑO]**
Proyecto → *Settings → Environment Variables* (Production), luego *Redeploy*:

| Variable | Qué es |
|---|---|
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` | Almacenamiento (paso 2) |
| `SOCIAL_INGEST_TOKEN`, `CRON_SECRET` | Secretos (paso 3) |
| `IG_USER_ID`, `IG_ACCESS_TOKEN` | Instagram (paso 4). **Si faltan, modo seco** |
| `META_GRAPH_VERSION` | Opcional, por defecto `v21.0` |
| `META_APP_ID`, `META_APP_SECRET` | Opcionales: validan el token con `debug_token` de forma más completa |
| `SOCIAL_DRY_RUN=1` | Opcional: fuerza el modo seco aunque haya credenciales |

## 6. El cron cada 5 minutos **[SOLO EL DUEÑO]**
Vercel Hobby solo permite un cron diario (ya está en `vercel.json` como respaldo, 13:00 UTC), así que usa un servicio externo gratuito (cron-job.org, un VPS, etc.) con esta línea exacta:
```
*/5 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://krsystem-corp.com/api/cron/social-publish
```
En cron-job.org: URL `https://krsystem-corp.com/api/cron/social-publish`, cada 5 minutos, encabezado `Authorization: Bearer <tu CRON_SECRET>`.

## 7. Probar en modo seco, antes de conectar
1. Entra a `/admin/redes` desde el teléfono y toca *Compartir → Añadir a pantalla de inicio* para instalarla.
2. Sin `IG_*` configuradas verás «Modo seco». El asistente sube una pieza de prueba; apruébala con la hora ya vencida o usa *Publicar ahora*: quedará «Simulado» y no saldrá nada.
3. Revisa *Conexión*: todas las variables en «Lista» y el botón **Probar conexión** (solo valida el token, no publica).
4. Cuando todo esté en verde, agrega `IG_USER_ID` e `IG_ACCESS_TOKEN`, redespliega y publica primero una historia de prueba.

## 8. Subida de piezas (asistente, desde la Mac)
```
SOCIAL_INGEST_TOKEN=... node scripts/social-push.mjs <carpeta> --manifest <archivo> [--textos <carpeta>] [--solo R-001,P-004] [--dry-run]
```
- **Manifiesto propio** (CSV o JSON): `pieza, tipo, fecha_hora, titulo, texto, archivos`. `tipo`: REEL, POST, CARRUSEL, HISTORIA. `fecha_hora`: `2026-11-30 19:30` (hora de Caracas). `archivos` separados por `|`; si se omite se usan los que empiecen por el id de la pieza.
- **CALENDARIO.csv** de `marketing/instagram/control/`: se acepta tal cual; el texto se toma de los `.md` (`### id-pieza`) de la carpeta o de `--textos`, y se ignora la línea «Comentario fijado».
- Los PNG se convierten a JPG (Instagram solo acepta JPEG por la API). Video MP4/MOV ≤ 300 MB, imagen ≤ 8 MB; reels e historias 9:16, publicaciones entre 4:5 y 1.91:1. Con `ffprobe` instalado se validan duración y proporción.
- Volver a subir el mismo id reemplaza la pieza (si no está publicada) y la deja por aprobar. `GET /api/social/ingest` (mismo token) devuelve las notas de «pedir cambios» y rechazos.

## 9. Si algo falla
- **Error en una pieza**: mira el detalle en la app. Máximo 3 intentos con espera de 5 y 20 minutos; luego queda en *Error* y puedes pulsar *Reintentar*.
- **Token vencido o permisos faltantes** (código 190/10): genera uno nuevo y cámbialo en Vercel.
- Una pieza aprobada con más de 6 horas de retraso no sale sola: cambia la hora o usa *Publicar ahora*.
