import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Board } from './Board'
import type { AnalysisRequest } from './Analysis'
import {
  loadProgress,
  pickPuzzle,
  recordAttempt,
  saveProgress,
  START_RATING,
  themeLabel,
  themeStats,
  THEMES,
  toPuzzle,
  type Progress,
  type Puzzle,
  type RawPuzzle,
} from './puzzleStore'
import { loadGames, loadMistakeProgress, mistakePuzzles, saveMistakeProgress, type MistakeProgress } from './gamesStore'

type Phase = 'loading' | 'intro' | 'solving' | 'done'
type Feedback = { kind: 'ok' | 'bad' | 'info' | 'win'; text: string } | null
type Source = 'lichess' | 'mine'
type MinePuzzle = Puzzle & { gameId: string; played: string }

const OPPONENT_DELAY = 500

type Props = {
  onAnalyze: (r: Omit<AnalysisRequest, 'seq'>) => void
  active: boolean
  /** Changes when games were imported/analysed. */
  gamesVersion: number
  /** Incremented to jump straight into "my mistakes". */
  practiceMine: number
}

export default function Puzzles({ onAnalyze, active, gamesVersion, practiceMine }: Props) {
  const [source, setSource] = useState<Source>('lichess')
  const mine = useMemo<MinePuzzle[]>(() => mistakePuzzles(loadGames()), [gamesVersion])
  const [mineProgress, setMineProgress] = useState<MistakeProgress>(() => loadMistakeProgress())
  useEffect(() => saveMistakeProgress(mineProgress), [mineProgress])
  const [all, setAll] = useState<Puzzle[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [progress, setProgress] = useState<Progress>(() => loadProgress())
  const [theme, setTheme] = useState('')
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [fen, setFen] = useState(new Chess().fen())
  const [step, setStep] = useState(0)
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [counted, setCounted] = useState<null | boolean>(null) // result recorded for this puzzle
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [delta, setDelta] = useState<number | null>(null)
  const token = useRef(0)

  useEffect(() => saveProgress(progress), [progress])

  useEffect(() => {
    fetch('/puzzles.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<RawPuzzle[]>
      })
      .then((raw) => setAll(raw.map(toPuzzle)))
      .catch((e) => setLoadError(String(e.message ?? e)))
  }, [])

  const availableThemes = useMemo(() => {
    if (!all) return []
    const count = new Map<string, number>()
    for (const p of all) for (const t of p.themes) count.set(t, (count.get(t) ?? 0) + 1)
    return Object.keys(THEMES)
      .filter((t) => (count.get(t) ?? 0) >= 20)
      .map((t) => ({ t, n: count.get(t)! }))
      .sort((a, b) => themeLabel(a.t).localeCompare(themeLabel(b.t), 'es'))
  }, [all])

  const solverColor = puzzle ? (puzzle.fen.split(' ')[1] === 'w' ? 'black' : 'white') : 'white'

  const later = (ms: number, fn: () => void) => {
    const t = token.current
    setTimeout(() => {
      if (t === token.current) fn()
    }, ms)
  }

  const applyUci = (from: string, uci: string) => {
    const chess = new Chess(from)
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return { fen: chess.fen(), move: m, chess }
  }

  const start = useCallback(
    (p: Puzzle) => {
      token.current++
      setPuzzle(p)
      setFen(p.fen)
      setLastMove(null)
      setStep(0)
      setCounted(null)
      setHint(null)
      setDelta(null)
      setPhase('intro')
      const side = p.fen.split(' ')[1] === 'w' ? 'negras' : 'blancas'
      const played = (p as Partial<MinePuzzle>).played
      setFeedback({
        kind: 'info',
        text: played ? `De tu partida (juegas con ${side}). Jugaste ${played}: encuentra algo mejor` : `Juegan las ${side}: encuentra la mejor jugada`,
      })
      later(OPPONENT_DELAY + 300, () => {
        const r = applyUci(p.fen, p.moves[0])
        setFen(r.fen)
        setLastMove({ from: r.move.from, to: r.move.to })
        setStep(1)
        setPhase('solving')
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const pickMine = (src: MinePuzzle[], prog: MistakeProgress, avoid?: string): MinePuzzle | null => {
    if (!src.length) return null
    const unsolved = src.filter((p) => !prog[p.id]?.solved && p.id !== avoid)
    const pool = unsolved.length ? unsolved : src.filter((p) => p.id !== avoid)
    const list = pool.length ? pool : src
    const minTries = Math.min(...list.map((p) => prog[p.id]?.tries ?? 0))
    const fewest = list.filter((p) => (prog[p.id]?.tries ?? 0) === minTries)
    return fewest[Math.floor(Math.random() * fewest.length)]
  }

  const next = useCallback(
    (src: Source = source) => {
      if (src === 'mine') {
        const p = pickMine(mine, mineProgress, puzzle?.id)
        if (p) start(p)
        return
      }
      if (!all) return
      const tried = new Set(progress.attempts.map((a) => a.id))
      const p = pickPuzzle(all, progress.rating, theme, tried)
      if (p) start(p)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, progress.attempts, progress.rating, theme, start, source, mine, mineProgress, puzzle?.id],
  )

  // First puzzle once the data is loaded.
  useEffect(() => {
    if (all && !puzzle) next()
  }, [all, puzzle, next])

  // "Practicar mis errores" from the games tab.
  useEffect(() => {
    if (!practiceMine) return
    setSource('mine')
    next('mine')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [practiceMine])

  const switchSource = (s: Source) => {
    setSource(s)
    next(s)
  }

  const isMine = puzzle?.id.startsWith('m-') ?? false

  const record = (solved: boolean) => {
    if (!puzzle || counted !== null) return
    setCounted(solved)
    if (isMine) {
      setMineProgress((m) => ({ ...m, [puzzle.id]: { solved: solved || !!m[puzzle.id]?.solved, tries: (m[puzzle.id]?.tries ?? 0) + 1 } }))
      return
    }
    const np = recordAttempt(progress, puzzle, solved)
    setDelta(np.rating - progress.rating)
    setProgress(np)
  }

  const finish = (solvedClean: boolean) => {
    setPhase('done')
    if (solvedClean) {
      record(true)
      setFeedback({ kind: 'win', text: '¡Resuelto!' })
    } else {
      setFeedback({ kind: 'info', text: 'Resuelto (no suma puntos porque hubo error, pista o solución)' })
    }
  }

  const onMove = (from: string, to: string): boolean => {
    if (!puzzle || phase !== 'solving') return false
    const expected = puzzle.moves[step]
    const promo = expected.slice(0, 4) === from + to && expected[4] ? expected[4] : 'q'
    let r: ReturnType<typeof applyUci>
    try {
      r = applyUci(fen, from + to + (r_isPromotion(fen, from, to) ? promo : ''))
    } catch {
      return false
    }
    const uci = r.move.from + r.move.to + (r.move.promotion ?? '')
    const correct = uci === expected || r.chess.isCheckmate()
    setHint(null)

    if (!correct) {
      record(false)
      setFen(r.fen)
      setLastMove({ from: r.move.from, to: r.move.to })
      setFeedback({ kind: 'bad', text: `${r.move.san} no es la solución. Intenta de nuevo.` })
      const before = fen
      const prevLast = lastMove
      setPhase('intro') // block input while we take the move back
      later(700, () => {
        setFen(before)
        setLastMove(prevLast)
        setPhase('solving')
      })
      return true
    }

    setFen(r.fen)
    setLastMove({ from: r.move.from, to: r.move.to })
    const nextStep = step + 1
    if (nextStep >= puzzle.moves.length || r.chess.isCheckmate()) {
      finish(counted === null)
      return true
    }
    setFeedback({ kind: 'ok', text: `¡${r.move.san} es correcto! Sigue…` })
    setPhase('intro')
    later(OPPONENT_DELAY, () => {
      const o = applyUci(r.fen, puzzle.moves[nextStep])
      setFen(o.fen)
      setLastMove({ from: o.move.from, to: o.move.to })
      setStep(nextStep + 1)
      setPhase('solving')
    })
    return true
  }

  const showHint = () => {
    if (!puzzle || phase !== 'solving') return
    record(false)
    setHint(puzzle.moves[step].slice(0, 2))
    setFeedback({ kind: 'info', text: 'Pista: mueve la pieza marcada (este problema ya no suma puntos)' })
  }

  const showSolution = () => {
    if (!puzzle || phase !== 'solving') return
    record(false)
    token.current++
    setPhase('done')
    setHint(null)
    setFeedback({ kind: 'info', text: 'Solución:' })
    let cur = fen
    const rest = puzzle.moves.slice(step)
    const sans: string[] = []
    rest.forEach((uci, i) => {
      later(600 * (i + 1), () => {
        const r = applyUci(cur, uci)
        cur = r.fen
        sans.push(r.move.san)
        setFen(r.fen)
        setLastMove({ from: r.move.from, to: r.move.to })
        setFeedback({ kind: 'info', text: `Solución: ${sans.join(' ')}` })
      })
    })
  }

  // Keyboard: N / Enter for next puzzle when done.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if ((e.key === 'n' || e.key === 'Enter') && phase === 'done') next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, phase, next])

  const stats = useMemo(() => {
    const at = progress.attempts
    const solved = at.filter((a) => a.solved).length
    const ts = themeStats(at).filter((s) => s.tried >= 3)
    const byRate = [...ts].sort((a, b) => a.solved / a.tried - b.solved / b.tried)
    return {
      tried: at.length,
      solved,
      recent: at.slice(-15),
      weakest: byRate.slice(0, 4),
      strongest: byRate.slice(-4).reverse().filter((s) => !byRate.slice(0, 4).includes(s)),
      history: [START_RATING, ...at.map((a) => a.rating)].slice(-60),
    }
  }, [progress.attempts])

  const resetProgress = () => {
    if (confirm('¿Borrar todo tu progreso de problemas? No se puede deshacer.')) {
      setProgress({ rating: START_RATING, attempts: [], streak: 0, bestStreak: 0 })
      setDelta(null)
    }
  }

  if (loadError) {
    return (
      <div className="card">
        No encontré los problemas (<code>public/puzzles.json</code>): {loadError}. Créalos con <code>node scripts/build-puzzles.mjs</code>.
      </div>
    )
  }

  const extraStyles: Record<string, React.CSSProperties> = {}
  if (hint) extraStyles[hint] = { boxShadow: 'inset 0 0 0 4px rgba(46, 160, 67, 0.9)' }

  return (
    <main className="layout">
      <section className="board-area">
        <Board
          id="puzzle"
          fen={fen}
          orientation={solverColor}
          onMove={onMove}
          lastMove={lastMove}
          extraStyles={extraStyles}
          interactive={phase === 'solving'}
        />
      </section>

      <aside className="panel">
        <div className="card rating-card">
          <div>
            <div className="muted">Tu puntaje</div>
            <div className="big">
              {progress.rating}
              {delta !== null && delta !== 0 && <span className={delta > 0 ? 'delta up' : 'delta down'}>{delta > 0 ? `+${delta}` : delta}</span>}
            </div>
          </div>
          <div>
            <div className="muted">Racha</div>
            <div className="big">{progress.streak} <span className="small muted">mejor {progress.bestStreak}</span></div>
          </div>
          <Sparkline values={stats.history} />
        </div>

        <div className="segmented">
          <button className={source === 'lichess' ? 'active' : ''} onClick={() => switchSource('lichess')}>Problemas de Lichess</button>
          <button className={source === 'mine' ? 'active' : ''} onClick={() => switchSource('mine')} disabled={!mine.length} title={mine.length ? '' : 'Importa y analiza tus partidas en "Mis partidas"'}>
            Mis errores ({mine.filter((p) => !mineProgress[p.id]?.solved).length}/{mine.length})
          </button>
        </div>

        <div className="card">
          <div className={`feedback ${feedback?.kind ?? ''}`}>{phase === 'loading' || !all ? 'Cargando problemas…' : feedback?.text}</div>
          <div className="row">
            <button onClick={showHint} disabled={phase !== 'solving'}>💡 Pista</button>
            <button onClick={showSolution} disabled={phase !== 'solving'}>Ver solución</button>
            <button className="primary" onClick={() => next()} disabled={!all}>Siguiente ▶</button>
          </div>
          {puzzle && phase === 'done' && (
            <div className="puzzle-info">
              <div>
                {isMine ? (
                  <>Error de tu partida (jugada {Math.floor(Number(puzzle.id.split('-').pop()) / 2) + 1}) · no cambia tu puntaje</>
                ) : (
                  <>
                    Problema <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">#{puzzle.id}</a> · nivel {puzzle.rating}
                  </>
                )}
              </div>
              <div className="tags">
                {puzzle.themes.map((t) => (
                  <span key={t} className="tag">{themeLabel(t)}</span>
                ))}
              </div>
              <button
                onClick={() =>
                  onAnalyze({ fen: puzzle.fen, uciMoves: puzzle.moves, title: `Problema #${puzzle.id}`, orientation: solverColor })
                }
              >
                Analizar con Stockfish
              </button>
            </div>
          )}
        </div>

        <div className="card" hidden={source === 'mine'}>
          <label className="theme-select">
            Tema
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="">Todos (según tu nivel)</option>
              {availableThemes.map(({ t, n }) => (
                <option key={t} value={t}>{themeLabel(t)} ({n})</option>
              ))}
            </select>
          </label>
          <div className="muted small">El tema se aplica desde el próximo problema. Hay {all?.length.toLocaleString('es') ?? '…'} problemas.</div>
        </div>

        <div className="card">
          <div className="stats-head">
            <strong>Progreso</strong>
            <span className="muted small">
              {stats.solved}/{stats.tried} resueltos{stats.tried ? ` (${Math.round((stats.solved / stats.tried) * 100)}%)` : ''}
            </span>
          </div>
          <div className="dots">
            {stats.recent.map((a, i) => (
              <span key={i} className={a.solved ? 'dot ok' : 'dot bad'} title={`${a.puzzleRating}`} />
            ))}
          </div>
          {stats.weakest.length > 0 && (
            <>
              <div className="muted small section">Para practicar</div>
              {stats.weakest.map((s) => (
                <ThemeBar key={s.theme} s={s} onPick={() => setTheme(s.theme)} />
              ))}
            </>
          )}
          {stats.strongest.length > 0 && (
            <>
              <div className="muted small section">Tus puntos fuertes</div>
              {stats.strongest.map((s) => (
                <ThemeBar key={s.theme} s={s} onPick={() => setTheme(s.theme)} />
              ))}
            </>
          )}
          {stats.tried < 3 && <div className="muted small">Resuelve algunos problemas para ver tus temas fuertes y débiles.</div>}
          <button className="link" onClick={resetProgress}>Borrar progreso</button>
        </div>
      </aside>
    </main>
  )
}

function r_isPromotion(fen: string, from: string, to: string) {
  const piece = new Chess(fen).get(from as never)
  return piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
}

function ThemeBar({ s, onPick }: { s: { theme: string; tried: number; solved: number }; onPick: () => void }) {
  const pct = Math.round((s.solved / s.tried) * 100)
  return (
    <button className="theme-bar" onClick={onPick} title="Practicar este tema">
      <span className="label">{themeLabel(s.theme)}</span>
      <span className="bar"><span style={{ width: `${pct}%` }} /></span>
      <span className="pct">{pct}% · {s.tried}</span>
    </button>
  )
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="spark" />
  const w = 120
  const h = 36
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(1, max - min)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 4)}`).join(' ')
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Evolución del puntaje">
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}
