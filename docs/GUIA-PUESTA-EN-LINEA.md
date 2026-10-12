# Cómo poner La Pizarra en línea

Guía paso a paso. Tiempo aproximado: una hora la primera vez. Todo es gratis menos el dominio (opcional).

Vas a crear tres cuentas, en este orden: **GitHub** (guarda el código), **Supabase** (base de datos e inicio de sesión) y **Cloudflare** (publica la página). Usa el mismo correo en las tres y activa la verificación en dos pasos cuando cada servicio te la ofrezca.

> Los nombres de los botones pueden cambiar un poco con el tiempo. Si algo no coincide, busca la opción con un nombre parecido o pregúntame con una captura de pantalla.

---

## Paso 1 · GitHub: guardar el código

1. Entra a **github.com** y toca **Sign up**. Crea tu cuenta gratis.
2. Arriba a la derecha toca **+** → **New repository**.
3. Nombre: `la-pizarra`. Marca **Private** (privado). Toca **Create repository**.
4. Para subir el código, tienes dos opciones:
   - **Opción A (recomendada): lo subo yo.** En Claude, ve a Configuración → Conectores y conecta tu GitHub. Después dime el nombre de tu usuario de GitHub y yo subo todo.
   - **Opción B: lo subes tú.** Descomprime `la-pizarra-proyecto.zip`. En la página del repositorio toca **uploading an existing file**, arrastra **todo el contenido** de la carpeta (las carpetas `public`, `supabase`, `docs`, `tools` y los archivos sueltos) y toca **Commit changes**.

## Paso 2 · Supabase: la base de datos

1. Entra a **supabase.com** → **Start your project** → entra con tu cuenta de GitHub.
2. Toca **New project**:
   - **Name:** `la-pizarra`
   - **Database Password:** inventa una contraseña fuerte y **guárdala** en un lugar seguro.
   - **Region:** escoge la más cercana a Venezuela que aparezca (por ejemplo, una de **East US**).
   - Plan: **Free**.
3. Espera uno o dos minutos mientras se crea.
4. En el menú de la izquierda abre **SQL Editor** → **New query**.
5. Abre el archivo `supabase/schema.sql`, copia **todo** su contenido, pégalo y toca **Run**. Debe decir algo como *Success*.
6. En el menú, abre **Authentication** y busca la configuración del proveedor **Email** (puede estar en *Sign In / Providers*). **Desactiva "Confirm email"** y guarda. Así los anotadores pueden entrar apenas crean su cuenta, sin depender de correos de confirmación.
7. En **Authentication** → **URL Configuration**, pon en **Site URL** la dirección de tu página (por ejemplo `https://la-pizarra.pages.dev`) y agrégala también en **Redirect URLs** como `https://la-pizarra.pages.dev/**`. Así funciona el enlace de «¿Olvidaste tu contraseña?».
8. Abre **Project Settings** → **API** (o **API Keys**) y copia dos datos:
   - **Project URL** (algo como `https://abcd1234.supabase.co`)
   - La clave **pública**: se llama `anon` / `public` o `publishable`.
   - ⚠️ **Nunca copies ni compartas la clave secreta** (`service_role` o `secret`). La Pizarra no la necesita.
9. Pon esos dos datos en el archivo `public/js/config.js`:
   - Si yo subí el código, mándame los dos datos por el chat (los dos son públicos) y lo actualizo.
   - Si lo subiste tú: en GitHub abre `public/js/config.js`, toca el lápiz ✏️, pégalos entre las comillas y toca **Commit changes**.

## Paso 3 · Cloudflare: publicar la página

1. Entra a **dash.cloudflare.com** y crea tu cuenta gratis.
2. En el menú abre **Workers & Pages** → **Create** → pestaña **Pages** → **Connect to Git**.
3. Autoriza a Cloudflare a ver tu GitHub y escoge el repositorio `la-pizarra`.
4. En la configuración de la publicación:
   - **Framework preset:** None
   - **Build command:** déjalo vacío
   - **Build output directory:** `public`
5. Toca **Save and Deploy**. En uno o dos minutos te da la dirección de tu página, algo como **https://la-pizarra.pages.dev**.

Desde ahora, cada cambio que se guarde en GitHub se publica solo.

## Paso 4 · Primer ingreso

1. Abre tu página y toca **Anotadores** → **¿Eres anotador y no tienes cuenta? Créala aquí**.
2. Crea **tu** cuenta **en seguida**: la **primera** cuenta que se crea queda como **administrador**.
3. Entra y abre **Administración**. Ahí puedes:
   - Crear tus campeonatos, categorías, equipos y calendario.
   - O pasar lo que ya tienes en la versión de prueba: en la versión de prueba ve a Administración → **Respaldo** → **Descargar respaldo**, y en la versión en línea → **Respaldo** → **Restaurar**.
4. Para cada anotador: pídele que cree su cuenta en la página. Aparecerá en Administración → **Usuarios** como «Sin acceso». Toca **Dar acceso**, en «Rol» escoge **Anotador** y marca los campeonatos y categorías que va a anotar. Después el anotador toca **Ya me dieron acceso** en su teléfono (o recarga la página).

## Paso 5 · En el teléfono

1. Abre la dirección de tu página en Chrome.
2. Menú ⋮ → **Agregar a la pantalla principal**. Queda como una aplicación.
3. **Prueba el modo sin señal:** prepara un juego de prueba, pon el teléfono en modo avión y anota unas jugadas. Arriba verás «Sin señal · N por subir». Quita el modo avión: en segundos cambia a «En línea» y las jugadas aparecen en la página pública.

## Paso 6 (opcional) · Dominio propio

1. En Cloudflare abre **Domain Registration** → **Register Domains** y busca el nombre (por ejemplo `lapizarra.com`).
2. Págalo (alrededor de US$10,46 al año por un .com).
3. En **Workers & Pages** → tu proyecto → **Custom domains** → agrega el dominio. Cloudflare lo configura solo.

---

## Después de publicarla

- **Respaldos:** el plan gratis de Supabase no hace respaldos automáticos. Descarga uno en Administración → **Respaldo** después de cada jornada.
- **Pausa por inactividad:** si pasan 7 días sin ninguna visita ni juego, Supabase pausa el proyecto. Se reactiva desde su panel en un par de minutos. Con juegos cada semana normalmente no pasa.
- **Límites del plan gratis:** 500 MB de datos, 200 personas viendo en vivo a la vez, 5 GB de transferencia al mes. Supabase muestra el consumo en su panel. Cuando crezca, el plan Pro cuesta US$25 al mes.
- **Cambios y mejoras:** pídemelos en un chat. Conecto el repositorio, hago el cambio y Cloudflare publica la página nueva solo.
- **Seguridad:** no compartas tu contraseña de administrador. Si un anotador deja de trabajar contigo, quítale el acceso en Usuarios.
