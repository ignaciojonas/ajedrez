import type { Theme } from './uiStore'

export type TabId = 'puzzles' | 'openings' | 'games' | 'analysis'

/** Short tips shown above each tab (one at a time). */
export const TIPS: Record<TabId, string[]> = {
  puzzles: [
    'Antes de mover, busca jaques, capturas y amenazas: en ese orden. Casi todos los problemas empiezan con una de las tres.',
    'Pista y Ver solución cuentan como fallo. Úsalas solo cuando de verdad te trabes: aprender del fallo vale más que el punto.',
    'Abajo ves tus temas más débiles. Haz clic en uno para practicar solo ese tema hasta que suba.',
    'Si fallas, pulsa "Analizar con Stockfish" y busca por qué tu jugada no funcionaba, no solo cuál era la buena.',
    'Mejor 15 minutos todos los días que 2 horas un domingo: el patrón táctico se fija con la repetición.',
    'Cuando termines un problema, Enter o la tecla N pasa al siguiente.',
    'En "Mis errores" practicas posiciones de tus propias partidas: no cambian tu puntaje, así que tómate tu tiempo.',
  ],
  openings: [
    'Empieza con un repertorio de ejemplo y edítalo; es más fácil que armar uno desde cero.',
    'Aprende pocas líneas y bien. 10 jugadas nuevas por día es suficiente; el repaso hace el resto.',
    'Haz el repaso cuando la app te lo pida: el repaso espaciado funciona porque llega justo antes de que olvides.',
    'Si "💡 Mostrar jugada" te ayudó, esa jugada volverá antes. Es normal: así se aprende.',
    'No memorices sin entender: en el editor, mira las sugerencias de Stockfish y pregúntate qué plan tiene cada jugada.',
    'Puedes pegar un PGN o líneas como "1. e4 e5 2. Nf3 Nc6" en el editor para agregarlas de una vez.',
  ],
  games: [
    'Importa tus partidas una vez por semana y mira en qué fase te equivocas más: ahí tienes tu tarea de la semana.',
    'Si muchos errores ocurren con menos de 30 segundos, el problema es el reloj, no el ajedrez: juega partidas más largas.',
    'Mira la tabla de aperturas: si una te da pocos puntos, revísala en Aperturas o cámbiala.',
    '"Practicar mis errores" convierte tus fallos en problemas. Es la forma más directa de no repetirlos.',
    'Solo necesitas tu nombre de usuario; no hace falta contraseña. El análisis se hace en tu navegador.',
  ],
  analysis: [
    'Usa ← y → para moverte por la partida, Inicio y Fin para ir al principio o al final, y F para girar el tablero.',
    'Piensa tu jugada antes de mirar a Stockfish. Si la miras primero, no entrenas nada.',
    'La barra junto al tablero muestra quién va mejor: cuanto más blanca, mejor para las blancas.',
    'Puedes mover piezas libremente para probar ideas; el motor analiza la posición nueva.',
    'Pega un PGN para revisar cualquier partida, o un FEN para estudiar una posición concreta.',
  ],
}

type Props = {
  theme: Theme
  onTheme: (t: Theme) => void
  tipsHidden: boolean
  onShowTips: () => void
  onGo: (tab: TabId) => void
}

export default function Help({ theme, onTheme, tipsHidden, onShowTips, onGo }: Props) {
  return (
    <main className="help">
      <section className="card help-intro">
        <h2>Cómo usar tu entrenador</h2>
        <p>
          Todo funciona en tu navegador: gratis, sin cuenta y sin suscripción. Tu progreso se guarda en este
          dispositivo; usa el menú <b>Progreso</b> para respaldarlo o pasarlo a otro.
        </p>
        <h3>Plan sugerido (20–30 minutos al día)</h3>
        <ol>
          <li>
            <b>10–15 min de problemas.</b> Es lo que más rápido sube tu nivel.
          </li>
          <li>
            <b>5–10 min de aperturas.</b> Haz el repaso del día; para cuando aparezca "¡Listo por hoy!".
          </li>
          <li>
            <b>Una vez por semana:</b> importa tus partidas, mira dónde te equivocas y practica tus errores.
          </li>
        </ol>
      </section>

      <div className="help-grid">
        <section className="card">
          <h3>🧩 Problemas</h3>
          <ul>
            <li>El rival hace la primera jugada; después te toca encontrar la mejor.</li>
            <li>Mueve arrastrando la pieza o con dos clics: la pieza y luego la casilla. Los puntos marcan las jugadas legales.</li>
            <li>Los problemas se eligen según tu puntaje, que empieza en 1200 y sube o baja con cada intento.</li>
            <li><b>Pista</b> y <b>Ver solución</b> cuentan como fallo.</li>
            <li>Filtra por tema para practicar lo que peor te sale.</li>
            <li><b>Mis errores</b>: problemas sacados de tus partidas. No afectan tu puntaje.</li>
          </ul>
          <button onClick={() => onGo('puzzles')}>Ir a Problemas</button>
        </section>

        <section className="card">
          <h3>📖 Aperturas</h3>
          <ul>
            <li>Crea un repertorio (blancas o negras) o carga uno de ejemplo.</li>
            <li>En <b>Editar</b>, juega las jugadas en el tablero, usa las sugerencias de Stockfish o pega un PGN.</li>
            <li>En <b>Entrenar</b>, una flecha verde te enseña cada jugada nueva. Después te la pregunta cada vez más espaciado.</li>
            <li>Si fallas, la app te muestra la correcta, la juegas y vuelve pronto. Hay hasta 10 jugadas nuevas por día.</li>
          </ul>
          <button onClick={() => onGo('openings')}>Ir a Aperturas</button>
        </section>

        <section className="card">
          <h3>📊 Mis partidas</h3>
          <ul>
            <li>Elige Lichess o Chess.com, escribe tu usuario y cuántas partidas importar.</li>
            <li>Stockfish analiza cada jugada en tu navegador (alrededor de 1 segundo por partida).</li>
            <li>Ves tu precisión, en qué fase te equivocas, cuántos errores cometes con poco tiempo y cómo te va con cada apertura.</li>
            <li><b>Ver</b> abre la partida en Análisis; <b>Practicar mis errores</b> te lleva a resolverlos.</li>
          </ul>
          <button onClick={() => onGo('games')}>Ir a Mis partidas</button>
        </section>

        <section className="card">
          <h3>🔍 Análisis</h3>
          <ul>
            <li>Mueve piezas libremente; Stockfish muestra sus 3 mejores líneas y la barra de evaluación.</li>
            <li>Carga una partida con <b>Cargar PGN</b> o una posición con <b>Cargar FEN</b>. <b>Exportar</b> copia el PGN.</li>
            <li>
              Teclado: <kbd>←</kbd> <kbd>→</kbd> moverse, <kbd>Inicio</kbd> <kbd>Fin</kbd> ir al principio o final,{' '}
              <kbd>F</kbd> girar el tablero.
            </li>
          </ul>
          <button onClick={() => onGo('analysis')}>Ir a Análisis</button>
        </section>

        <section className="card">
          <h3>💾 Progreso y respaldo</h3>
          <ul>
            <li>Todo se guarda en este navegador. Si borras los datos del navegador, se pierde.</li>
            <li><b>Progreso → Exportar a archivo</b> descarga un respaldo.</li>
            <li><b>Progreso → Importar desde archivo</b> reemplaza el progreso actual por el del archivo.</li>
          </ul>
        </section>

        <section className="card">
          <h3>⚙️ Preferencias</h3>
          <div className="muted small">Tema</div>
          <div className="segmented">
            {(
              [
                ['auto', 'Automático'],
                ['light', '☀️ Claro'],
                ['dark', '🌙 Nocturno'],
              ] as [Theme, string][]
            ).map(([t, label]) => (
              <button key={t} className={theme === t ? 'active' : ''} onClick={() => onTheme(t)}>
                {label}
              </button>
            ))}
          </div>
          <p className="muted small">Automático sigue el modo claro u oscuro de tu dispositivo.</p>
          {tipsHidden && <button onClick={onShowTips}>Volver a mostrar los consejos</button>}
        </section>

        <section className="card">
          <h3>🙌 Créditos</h3>
          <ul>
            <li>
              <b>Idea:</b> Leandro Casella. Esta app es una prueba de concepto que surgió de una charla que tuvimos.
            </li>
            <li>
              <b>Problemas:</b> base de problemas de Lichess (dominio público).
            </li>
            <li>
              <b>Motor:</b> Stockfish, vía Stockfish.js (licencia GPL-3).
            </li>
            <li>
              <b>Código:</b>{' '}
              <a href="https://github.com/ignaciojonas/ajedrez" target="_blank" rel="noreferrer">
                github.com/ignaciojonas/ajedrez
              </a>
            </li>
          </ul>
        </section>
      </div>
    </main>
  )
}
