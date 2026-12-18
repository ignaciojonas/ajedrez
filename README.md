# ♞ Mi Entrenador de Ajedrez

App web para entrenar ajedrez: problemas tácticos, repertorio de aperturas con repaso espaciado y análisis de tus propias partidas con Stockfish. **Gratis, sin cuenta y sin suscripción**: todo corre en tu navegador.

**Úsala aquí:** https://ajedrez-three.vercel.app

> La idea es de **Leandro Casella**. Esta app es una prueba de concepto que surgió de una charla que tuvimos.

## Qué tiene

| Pestaña | Para qué sirve |
| --- | --- |
| **Problemas** | 36.564 problemas tácticos de Lichess elegidos según tu puntaje. Filtro por tema, racha, gráfico de progreso y tus temas fuertes y débiles. |
| **Aperturas** | Tus repertorios con blancas y negras, entrenados con repaso espaciado (el método de Anki). |
| **Mis partidas** | Importa tus partidas de Lichess o Chess.com, las analiza con Stockfish y te muestra dónde te equivocas. Tus errores se vuelven problemas para practicar. |
| **Análisis** | Tablero libre con Stockfish 19: 3 mejores líneas, barra de evaluación, PGN y FEN. |
| **Ayuda** | Cómo usar cada sección, un plan de entrenamiento y las preferencias (tema claro u oscuro). |

Además:

- **Modo nocturno:** botón 🌙/☀️ arriba a la derecha. En **Ayuda → Preferencias** puedes elegir Automático para que siga el modo de tu dispositivo.
- **Consejos:** cada pestaña muestra un consejo de entrenamiento. Puedes pedir otro u ocultarlos (se vuelven a activar desde Ayuda).
- **Respaldo:** el menú **Progreso** exporta todo a un archivo `.json` y lo vuelve a importar.

## Cómo entrenar con la app

Plan sugerido de 20–30 minutos al día:

1. **10–15 min de problemas.** Es lo que más rápido sube tu nivel. Antes de mover, busca jaques, capturas y amenazas.
2. **5–10 min de aperturas.** Haz el repaso del día hasta ver "¡Listo por hoy!".
3. **Una vez por semana:** importa tus partidas, mira en qué fase te equivocas más y usa **Practicar mis errores**.

### Problemas

- El rival hace la primera jugada; después te toca encontrar la mejor.
- Mueve arrastrando la pieza o con dos clics (la pieza y luego la casilla). Los puntos marcan las jugadas legales.
- Tu puntaje empieza en 1200 y sube o baja con cada problema (sistema Elo). Los problemas se eligen cerca de tu nivel y no se repiten.
- **Pista** y **Ver solución** cuentan como fallo. Si fallas, puedes seguir intentándolo sin que sume.
- **Analizar con Stockfish** abre el problema en la pestaña Análisis.
- **Mis errores**: problemas sacados de tus partidas. No cambian tu puntaje.
- Teclado: <kbd>Enter</kbd> o <kbd>N</kbd> pasa al siguiente problema.

### Aperturas

- Crea un repertorio con blancas o negras, o carga uno de ejemplo: Italiana (blancas) o Caro-Kann + Gambito de Dama (negras).
- En **Editar** agregas jugadas en el tablero, con las sugerencias de Stockfish, o pegando líneas o un PGN (por ejemplo `1. e4 e5 2. Nf3 Nc6`).
- En **Entrenar**, cada posición en la que te toca jugar es una tarjeta (algoritmo FSRS). La jugada nueva se muestra con una flecha verde; después te la pregunta cada vez más espaciada. Si fallas, la app te muestra la correcta, la juegas y vuelve pronto.
- Máximo 10 jugadas nuevas por día.

### Mis partidas

- Elige Lichess o Chess.com, escribe tu usuario (sin contraseña) y cuántas partidas importar: 10, 20 o 50.
- Stockfish analiza cada jugada en tu navegador (profundidad 12, alrededor de 1 segundo por partida).
- Resumen: precisión media, errores graves por partida, en qué fase te equivocas (apertura, medio juego o final), qué parte de tus errores ocurre con menos de 30 segundos en el reloj y cómo te va con cada apertura.
- Cada error grave se convierte en un problema con la posición justo antes de equivocarte. Solo acepta la mejor jugada de Stockfish (o un mate).
- **Ver** abre la partida en Análisis, con el tablero desde tu lado.

### Análisis

- Mueve piezas libremente: Stockfish analiza cada posición y muestra la mejor jugada con una flecha. Haz clic en una línea para jugarla.
- **Cargar PGN** (pegando el texto o abriendo un archivo `.pgn`), **Cargar FEN** y **Exportar** (copia el PGN al portapapeles).
- Teclado: <kbd>←</kbd> <kbd>→</kbd> para moverte, <kbd>Inicio</kbd> <kbd>Fin</kbd> para ir al principio o al final, <kbd>F</kbd> para girar el tablero.
- Si juegas una jugada distinta en medio de una partida, la partida sigue desde ahí y se descarta el resto.

## Dónde se guarda tu progreso

Todo se guarda en el `localStorage` de tu navegador, con claves que empiezan por `ajedrez.`. No hay servidor ni cuenta: nada sale de tu dispositivo, salvo las consultas a las APIs públicas de Lichess y Chess.com cuando importas partidas.

Por eso el progreso es **por navegador y por dispositivo**. Para respaldarlo o pasarlo a otro dispositivo:

- **Progreso → Exportar a archivo** descarga `ajedrez-progreso-AAAA-MM-DD.json`.
- **Progreso → Importar desde archivo** **reemplaza** todo el progreso actual por el del archivo (pide confirmación).

## Desarrollo

Necesitas Node.js 20.19 o 22.12 (o más nuevo).

```bash
npm install
npm run dev      # servidor local en http://localhost:5173
npm run build    # revisa los tipos y genera dist/
npm run preview  # sirve dist/ localmente
npm run lint
```

### Regenerar los problemas

`public/puzzles.json` ya viene incluido. Para volver a generarlo desde la base completa de Lichess (descarga unos 311 MB a `data-raw/`, que no se sube al repo; necesita `zstd` instalado):

```bash
node scripts/build-puzzles.mjs
```

El script se queda con los problemas de nivel 400–3000 mejor valorados (popularidad ≥ 85, al menos 300 jugadas, desviación ≤ 90) y guarda hasta 1500 por cada tramo de 100 puntos.

### Publicar

Está publicada en Vercel como sitio estático (configuración en `vercel.json`), conectada a este repo:

- Cada push a `main` publica automáticamente la versión de producción.
- Cada push a otra rama (o pull request) genera una versión de prueba con su propia URL.

Para publicar a mano sin pasar por GitHub:

```bash
npx vercel deploy --prod
```

## Estructura

```
src/
  App.tsx            pestañas, consejos, bienvenida y modo nocturno
  Help.tsx           pestaña Ayuda y lista de consejos
  Board.tsx          tablero (arrastrar o mover con clics)
  Analysis.tsx       pestaña Análisis
  useStockfish.ts    motor para el análisis en vivo
  engineQueue.ts     segundo motor para analizar partidas en serie
  Puzzles.tsx        pestaña Problemas
  puzzleStore.ts     selección de problemas, puntaje y temas
  Openings.tsx       pestaña Aperturas (inicio, entrenador y editor)
  openingsStore.ts   repertorios, repertorios de ejemplo y repaso FSRS
  Games.tsx          pestaña Mis partidas
  gamesStore.ts      importación de Lichess/Chess.com, análisis y errores
  BackupMenu.tsx     menú Progreso
  backup.ts          exportar e importar el progreso
  uiStore.ts         preferencias (tema, consejos)
public/
  puzzles.json       problemas: [id, fen, jugadas, nivel, temas, aperturas]
  stockfish/         Stockfish 19 lite (WebAssembly, un hilo)
scripts/
  build-puzzles.mjs  genera puzzles.json desde la base de Lichess
```

## Tecnología

React 19 + TypeScript + Vite, [chess.js](https://github.com/jhlywa/chess.js) para las reglas, [react-chessboard](https://github.com/Clariity/react-chessboard) para el tablero, [Stockfish.js](https://github.com/nmrugg/stockfish.js) en un Web Worker y [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) para el repaso espaciado.

## Créditos y licencias

- **Idea:** Leandro Casella. Este proyecto es una prueba de concepto de una charla que tuvimos.
- **Problemas:** [base de problemas de Lichess](https://database.lichess.org/#puzzles), dominio público (CC0).
- **Motor:** [Stockfish](https://stockfishchess.org) vía [Stockfish.js](https://github.com/nmrugg/stockfish.js), licencia GPL-3. El texto de la licencia está en `public/stockfish/Copying.txt` y el código fuente en esos repositorios.
- **Partidas:** se leen de las APIs públicas de [Lichess](https://lichess.org/api) y [Chess.com](https://www.chess.com/news/view/published-data-api).
