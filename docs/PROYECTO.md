# La Pizarra — documento del proyecto

Leer esto primero en cualquier conversación nueva sobre el proyecto.

## Qué es

Página de estadísticas de béisbol en español para ligas venezolanas (menores, Master, Super Master, profesionales). Los anotadores llevan los juegos **lanzamiento por lanzamiento** desde el teléfono, la tablet o la computadora, y el público ve resultados, posiciones, estadísticas, box score y juego en vivo al instante.

Dueño del proyecto: anotador venezolano. Identidad: blanco de base, azul marino `#0b1d42` y rojo `#c50a2b` (sacados del logo), tipografías Barlow Condensed y Barlow, modo claro y oscuro.

## Estructura

```
public/                 la página (lo que publica Cloudflare Pages)
  index.html            esqueleto; carga config.js, engine.js y boot.js
  js/config.js          datos públicos de Supabase. Vacío = modo demostración
  js/boot.js            carga el resto en orden según el modo
  js/engine.js          MOTOR DE REGLAS (puro, sin DOM, también corre en Node)
  js/store.js           capa de datos de la DEMOSTRACIÓN (localStorage)
  js/store-online.js    capa de datos EN LÍNEA (Supabase + cola sin señal)
  js/demo-data.js       datos de ejemplo generados (tools/gen-demo.js)
  js/app.js             parte pública y enrutador (#/...)
  js/scorer.js          sección del anotador
  js/admin.js           administración
  js/tv.js              gráficos para transmisión (#/tv/<juego>)
  css/app.css           estilos (tokens de color con modo oscuro)
  sw.js                 copia para abrir sin señal
supabase/schema.sql     tablas, seguridad por filas y tiempo real
tools/gen-demo.js       genera demo-data.js simulando juegos con el motor
docs/                   esta guía y la de puesta en línea
```

Sin herramientas de compilación: archivos planos que abren con doble clic (file://) y en cualquier hosting estático.

## Modelo de un juego

Un juego guarda su lista de **eventos**; todo (marcador, box score, estadísticas) se recalcula reproduciéndolos con `engine.replay()`.

- `{t:'p', k}` lanzamiento: B bola, S strike tirándole, C cantado, F foul, X en juego, H golpeado.
- `{t:'pa', r, bat, mv, fs, ef, dir, rbi}` resultado del turno. `r` es un código de `RESULTS` (GO rolling, FO fly, LO línea, PF foul fly, DP, DPR, TP, TPR, 1B, 2B, 3B, HR, BB, IBB, HBP, INT, K, KC, KWP, KPB, KE, KFC, FC, E, SH, SHFC, SHE, SF, SFE). `mv` = movimientos `{p, f, to, e, pc}` (f: 0 bateador o base 1-3; to: 0 out, 1-3 base, 4 anota; e: avanzó por error; pc: pisa y corre). `fs` = vía de la defensa (`6-4-3`, `F8`, `L6`). `ef` = posiciones con error. `rbi` opcional (si falta se calcula con la Regla 9.04).
- `{t:'rn', k, mv, fs, ef}` jugada de corredores: SB, CS, PO, WP, PB, BK, DI, E, OUT.
- `{t:'sub', k:'pit'|'bat'|'run'|'def', team, slot, p, pos}` cambios.
- `{t:'tie', bases}` corredores colocados en extra innings (Regla 7.01 b, configurable por categoría).
- `{t:'note', text}` comentario (inicio del juego).

Otros campos del juego: `lineups` (`{away:[{p,pos}], home:[...]}`; `DH` = bateador designado, batea por el lanzador; `BA` = bateador asignado, un bateador más con el lanzador también bateando: 10 en el orden), `pitchers`, `status` (scheduled/live/final), `meta` (hora, árbitros, anotadores), `news` (crónica), `decOverride` (ganador/perdedor/salvado manual), `audit` (registro de cambios), `endReason`.

## Reglas implementadas (Reglas Oficiales de Béisbol 2026)

- 5.08 carreras que no cuentan en el tercer out (bateador antes de primera o corredor forzado).
- 7.01 fin del juego, extra innings con corredor colocado (contado como llegado por error).
- 9.04 impulsadas; 9.05-9.06 hits; 9.07 robos; 9.08 sacrificios; 9.12 errores; 9.13 WP/PB.
- 9.16 carreras limpias: reconstrucción del inning con oportunidades de out perdidas, relevistas sin beneficio de oportunidades previas (9.16 i) y corredores heredados por número (9.16 g).
- 9.17 ganador/perdedor (abridor necesita 5 innings, o 4 en juegos de 5); 9.19 salvado.
- 9.03(c) cuadre del box score (se verifica en cada jugada; incluye corredores colocados).
- 9.21 porcentajes; 9.22 mínimos para clasificar (configurables por categoría).

Reglas de cada categoría (configurables en Administración): innings, bateador extra (`hitter`: `dh` designado / `ba` asignado / `none`; las categorías viejas con `dh: true` cuentan como `dh`), nocaut (hasta dos reglas), extra innings (desde qué inning y en qué bases), límite de lanzamientos, base de la efectividad, grupos, mínimos para clasificar. Pendiente: valores oficiales de Criollitos de Venezuela y de la Federación Venezolana de Béisbol (el dueño conseguirá los PDF).

## Capa de datos (misma interfaz en los dos modos)

`LP.store`: `champs() champ() cat() teams() team() player() games() game() users() state(g) agg() standings() teamRecord()`, mutaciones `saveGame(g, audit) addPlayers() savePlayer() createGame(s) removeGame() saveChamp() deleteChamp() saveTeam() deleteTeam() saveUser() deleteUser()`, sesión `login() logout() signUp() currentUser() onAuth()`, `exportData() importData()`, `onChange(fn(remote))`, `ready()`, `online`, `syncMode() syncInfo()`.

- **Demostración** (`store.js`): datos de `demo-data.js` + cambios en localStorage; dentro de Claude, además, en la base compartida del artifact (`lp_games`, `lp/custom`). Usuarios de prueba admin/master/menores con contraseña `pizarra`.
- **En línea** (`store-online.js`): Supabase. Tablas `champs`, `teams`, `players`, `games` (columna `data` jsonb con el objeto completo), `profiles` (rol admin/scorer/pending/disabled) y `access` (campeonato y categoría por anotador). Cada cambio se aplica en pantalla y entra a una **cola** (`lp-outbox-v1`) que sube cuando hay señal; los cambios remotos llegan por tiempo real; `updatedAt` evita que un eco viejo pise un cambio local. Copia de los datos en `lp-cache-v1` para abrir sin señal.
- La primera cuenta creada queda como administrador (trigger `handle_new_user`). Los demás se registran solos y el administrador les asigna acceso (el anotador toca «Ya me dieron acceso», `refreshMe()`).
- Restricciones `*_data_match`: `data.champ`/`data.cat`/`data.team` deben coincidir con las columnas que usa la seguridad por filas.
- Si la base rechaza un cambio (sin permiso), se muestra el aviso y la pantalla vuelve a lo que dice la base. Sin señal se mantiene la sesión conocida (`lp-me`).

## Pruebas

- `tools/pruebas/prueba-en-linea.py`: modo en línea completo contra un Supabase simulado (ver `tools/pruebas/LEEME.md`).
- Motor: `node tools/gen-demo.js` simula ~100 juegos y verifica el cuadre de todos los box scores.

## Gráficos para transmisión

`#/tv/<juego>` (completo), `#/tv/<juego>/marcador`, `#/tv/<juego>/pizarra`: fondo transparente, 1920 × 1080, para OBS/vMix.
Existe un conector aparte para las escenas de la transmisión de Caribes (`pizarra-conector.js`), que traduce el juego al objeto `S` de esas escenas. El dueño prefiere enlazarlo cuando La Pizarra esté en línea.

## Pendientes

- Probar en juegos reales y ajustar.
- Reportes en PDF (recopilación estadística) y reportes especiales (contra zurdos/derechos, con corredores en posición, dirección de batazos).
- Juegos suspendidos, forfeit, doble jornada, dos anotadores en el mismo juego.
- Días de descanso por lanzamientos en menores.
- Noticias en el inicio, fotos y logos, imágenes para redes, dominio propio.
