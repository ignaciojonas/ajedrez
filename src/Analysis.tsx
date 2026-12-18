import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chess, DEFAULT_POSITION, type Move } from 'chess.js'
import { Board } from './Board'
import { formatScore, useStockfish, type EngineLine } from './useStockfish'

/** A position to open in the analysis board, e.g. from a puzzle. */
export type AnalysisRequest = { fen: string; uciMoves?: string[]; title?: string; orientation?: 'white' | 'black'; seq: number }

type Game = {
  startFen: string
  moves: Move[]
  headers: Record<string, string>
}

const emptyGame = (fen = DEFAULT_POSITION): Game => ({ startFen: fen, moves: [], headers: {} })

function uciToSan(fen: string, pv: string[], max = 8): string[] {
  const chess = new Chess(fen)
  const out: string[] = []
  for (const uci of pv.slice(0, max)) {
    try {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      out.push(m.san)
    } catch {
      break
    }
  }
  return out
}

function moveNumberPrefix(fen: string): { number: number; black: boolean } {
  const parts = fen.split(' ')
  return { number: Number(parts[5] ?? 1), black: parts[1] === 'b' }
}

function evalPercent(line?: EngineLine): number {
  if (!line) return 50
  if (line.mate !== null) return line.mate > 0 ? 100 : line.mate < 0 ? 0 : 50
  const cp = Math.max(-1000, Math.min(1000, line.cp ?? 0))
  // Logistic curve: +-4 pawns is roughly 90/10.
  return 100 / (1 + Math.exp(-cp / 180))
}

export default function Analysis({ request, active }: { request: AnalysisRequest | null; active: boolean }) {
  const [game, setGame] = useState<Game>(() => emptyGame())
  const [index, setIndex] = useState(0)
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const [engineOn, setEngineOn] = useState(true)
  const [depth, setDepth] = useState(18)
  const [pgnText, setPgnText] = useState('')
  const [fenText, setFenText] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Open a position sent from another tab (e.g. "Analizar" on a puzzle).
  useEffect(() => {
    if (!request) return
    const chess = new Chess(request.fen)
    const moves: Move[] = []
    for (const uci of request.uciMoves ?? []) {
      try {
        moves.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }))
      } catch {
        break
      }
    }
    setGame({ startFen: request.fen, moves, headers: request.title ? { Event: request.title } : {} })
    setIndex(0)
    if (request.orientation) setOrientation(request.orientation)
    setError(null)
  }, [request])

  const fen = index === 0 ? game.startFen : game.moves[index - 1].after
  const lastMove = index > 0 ? game.moves[index - 1] : null
  const engine = useStockfish(fen, engineOn && active, depth, 3)
  const lines = engine.fen === fen ? engine.lines : []
  const best = lines[0]

  const status = useMemo(() => {
    const c = new Chess(fen)
    if (c.isCheckmate()) return `Jaque mate: ganan las ${c.turn() === 'w' ? 'negras' : 'blancas'}`
    if (c.isStalemate()) return 'Tablas por ahogado'
    if (c.isDraw()) return 'Tablas'
    return `Juegan las ${c.turn() === 'w' ? 'blancas' : 'negras'}${c.inCheck() ? ' (jaque)' : ''}`
  }, [fen])

  const playMove = useCallback(
    (from: string, to: string, promotion = 'q') => {
      const chess = new Chess(fen)
      let move: Move
      try {
        move = chess.move({ from, to, promotion })
      } catch {
        return false
      }
      // Same move as the one already played next in the game: just step forward.
      if (game.moves[index]?.san === move.san) {
        setIndex(index + 1)
        return true
      }
      setGame((g) => ({ ...g, moves: [...g.moves.slice(0, index), move] }))
      setIndex(index + 1)
      return true
    },
    [fen, game.moves, index],
  )

  const go = useCallback(
    (to: number) => setIndex(Math.max(0, Math.min(game.moves.length, to))),
    [game.moves.length],
  )

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft') go(index - 1)
      else if (e.key === 'ArrowRight') go(index + 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(game.moves.length)
      else if (e.key === 'f') setOrientation((o) => (o === 'white' ? 'black' : 'white'))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, index, game.moves.length, active])

  const loadPgn = (text: string) => {
    const chess = new Chess()
    try {
      chess.loadPgn(text.trim())
    } catch (e) {
      setError(`No pude leer el PGN: ${(e as Error).message}`)
      return
    }
    const moves = chess.history({ verbose: true })
    const headers = chess.getHeaders() as Record<string, string>
    const startFen = moves[0]?.before ?? headers.FEN ?? DEFAULT_POSITION
    setGame({ startFen, moves, headers })
    setIndex(0)
    setError(null)
  }

  const loadFen = () => {
    try {
      new Chess(fenText.trim())
    } catch (e) {
      setError(`FEN inválido: ${(e as Error).message}`)
      return
    }
    setGame(emptyGame(fenText.trim()))
    setIndex(0)
    setError(null)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    const text = await file.text()
    setPgnText(text)
    loadPgn(text)
  }

  const exportPgn = () => {
    const chess = new Chess(game.startFen)
    for (const [k, v] of Object.entries(game.headers)) chess.setHeader(k, v)
    for (const m of game.moves) chess.move(m.san)
    const text = chess.pgn()
    setPgnText(text)
    navigator.clipboard?.writeText(text).catch(() => {})
  }

  const arrows = best?.pv[0]
    ? [{ startSquare: best.pv[0].slice(0, 2), endSquare: best.pv[0].slice(2, 4), color: 'rgba(30, 120, 220, 0.8)' }]
    : []

  const startNum = moveNumberPrefix(game.startFen)
  const rows: { num: number; white?: { san: string; i: number }; black?: { san: string; i: number } }[] = []
  game.moves.forEach((m, i) => {
    const ply = i + (startNum.black ? 1 : 0)
    const num = startNum.number + Math.floor(ply / 2)
    const isWhite = m.color === 'w'
    if (isWhite || rows.length === 0) rows.push({ num })
    const row = rows[rows.length - 1]
    if (isWhite) row.white = { san: m.san, i: i + 1 }
    else row.black = { san: m.san, i: i + 1 }
  })

  const pct = evalPercent(best)
  const title = game.headers.White
    ? `${game.headers.White} – ${game.headers.Black ?? '?'}${game.headers.Result ? `  (${game.headers.Result})` : ''}`
    : game.headers.Event ?? 'Análisis libre'

  return (
      <main className="layout">
        <section className="board-area">
          <div className="eval-bar" title={best ? formatScore(best) : ''}>
            <div
              className="eval-white"
              style={{ height: `${orientation === 'white' ? pct : 100 - pct}%`, [orientation === 'white' ? 'bottom' : 'top']: 0 }}
            />
            <span className={`eval-label ${pct >= 50 === (orientation === 'white') ? 'bottom' : 'top'}`}>
              {best ? formatScore(best).replace('+', '') : ''}
            </span>
          </div>
          <Board
            id="analysis"
            fen={fen}
            orientation={orientation}
            onMove={(from, to) => playMove(from, to)}
            lastMove={lastMove}
            arrows={arrows}
          />
        </section>

        <aside className="panel">
          <div className="card">
            <div className="game-title">{title}</div>
            <div className="status">{status}</div>
            <div className="nav">
              <button onClick={() => go(0)} title="Inicio (Home)">⏮</button>
              <button onClick={() => go(index - 1)} title="Atrás (←)">◀</button>
              <button onClick={() => go(index + 1)} title="Adelante (→)">▶</button>
              <button onClick={() => go(game.moves.length)} title="Final (End)">⏭</button>
              <button onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Girar (F)">⇅</button>
              <button onClick={() => { setGame(emptyGame()); setIndex(0) }} title="Nueva partida">＋</button>
            </div>
          </div>

          <div className="card engine">
            <div className="engine-head">
              <label className="toggle">
                <input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} />
                Stockfish 19
              </label>
              <label className="depth">
                Profundidad
                <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                  {[12, 15, 18, 20, 22, 25].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>
            {engineOn && (
              <>
                <div className="engine-meta">
                  {!engine.ready ? 'Cargando motor…' : best ? `prof. ${best.depth}${engine.thinking ? ' · pensando…' : ''}` : engine.thinking ? 'pensando…' : ''}
                </div>
                <ol className="lines">
                  {lines.map((l) => {
                    const san = uciToSan(fen, l.pv)
                    const p = moveNumberPrefix(fen)
                    return (
                      <li key={l.multipv}>
                        <span className={`score ${(l.mate ?? l.cp ?? 0) >= 0 ? 'pos' : 'neg'}`}>{formatScore(l)}</span>
                        <button
                          className="pv"
                          onClick={() => l.pv[0] && playMove(l.pv[0].slice(0, 2), l.pv[0].slice(2, 4), l.pv[0][4])}
                          title="Jugar la primera jugada"
                        >
                          {san.map((s, i) => {
                            const ply = i + (p.black ? 1 : 0)
                            const n = p.number + Math.floor(ply / 2)
                            const label = ply % 2 === 0 ? `${n}. ` : i === 0 ? `${n}… ` : ''
                            return <span key={i}>{label}{s} </span>
                          })}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              </>
            )}
          </div>

          <div className="card moves">
            {rows.length === 0 ? (
              <div className="muted">Mueve una pieza o carga una partida.</div>
            ) : (
              <table>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.num}>
                      <td className="num">{r.num}.</td>
                      <td>
                        {r.white ? (
                          <button className={index === r.white.i ? 'mv active' : 'mv'} onClick={() => go(r.white!.i)}>{r.white.san}</button>
                        ) : '…'}
                      </td>
                      <td>
                        {r.black && (
                          <button className={index === r.black.i ? 'mv active' : 'mv'} onClick={() => go(r.black!.i)}>{r.black.san}</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card io">
            <textarea
              placeholder="Pega aquí un PGN…"
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
              rows={4}
            />
            <div className="row">
              <button onClick={() => loadPgn(pgnText)}>Cargar PGN</button>
              <label className="file">
                Abrir archivo .pgn
                <input type="file" accept=".pgn,text/plain" onChange={(e) => onFile(e.target.files?.[0])} />
              </label>
              <button onClick={exportPgn} title="Copia el PGN al portapapeles">Exportar</button>
            </div>
            <div className="row">
              <input placeholder="FEN" value={fenText} onChange={(e) => setFenText(e.target.value)} />
              <button onClick={loadFen}>Cargar FEN</button>
            </div>
            <div className="fen" title="FEN de la posición actual" onClick={() => navigator.clipboard?.writeText(fen)}>{fen}</div>
            {error && <div className="error">{error}</div>}
          </div>
        </aside>
      </main>
  )
}
