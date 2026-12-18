import { useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_POSITION } from 'chess.js'
import type { AnalysisRequest } from './Analysis'
import { EngineQueue } from './engineQueue'
import {
  analyseGame,
  fetchChessCom,
  fetchLichess,
  KIND_LABEL,
  loadGames,
  mistakePuzzles,
  PHASE_LABEL,
  reportGame,
  saveGames,
  type GameRecord,
  type GamesData,
  type MoveKind,
  type Phase,
  type Site,
} from './gamesStore'

type Props = {
  onAnalyze: (r: Omit<AnalysisRequest, 'seq'>) => void
  onPractice: () => void
  onChange: () => void
}

const RESULT_LABEL = { win: 'Ganada', loss: 'Perdida', draw: 'Tablas' }

export default function Games({ onAnalyze, onPractice, onChange }: Props) {
  const [data, setData] = useState<GamesData>(() => loadGames())
  const [site, setSite] = useState<Site>(data.site)
  const [username, setUsername] = useState(data.username)
  const [count, setCount] = useState(20)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ game: number; games: number; ply: number; plies: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const engineRef = useRef<EngineQueue | null>(null)
  const cancelRef = useRef(false)

  useEffect(() => {
    saveGames(data)
    onChange()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])
  useEffect(() => () => engineRef.current?.terminate(), [])

  const analysePending = async (games: GameRecord[]) => {
    const pending = games.filter((g) => !g.analysis)
    if (!pending.length) return
    engineRef.current ??= new EngineQueue()
    cancelRef.current = false
    setBusy('Analizando con Stockfish…')
    for (let k = 0; k < pending.length; k++) {
      const g = pending[k]
      const analysis = await analyseGame(
        g,
        engineRef.current,
        (ply, plies) => setProgress({ game: k + 1, games: pending.length, ply, plies }),
        () => cancelRef.current,
      )
      if (!analysis) break
      setData((d) => ({ ...d, games: d.games.map((x) => (x.id === g.id ? { ...x, analysis } : x)) }))
    }
    setBusy(null)
    setProgress(null)
  }

  const importGames = async () => {
    const name = username.trim()
    if (!name) return
    setError(null)
    setBusy(`Descargando partidas de ${site === 'lichess' ? 'Lichess' : 'Chess.com'}…`)
    try {
      const fetched = site === 'lichess' ? await fetchLichess(name, count) : await fetchChessCom(name, count)
      if (!fetched.length) throw new Error('No encontré partidas estándar terminadas para ese usuario')
      // Keep analyses we already have; a new user replaces the list.
      const same = data.username.toLowerCase() === name.toLowerCase() && data.site === site
      const old = new Map((same ? data.games : []).map((g) => [g.id, g]))
      const merged = [...fetched.map((g) => old.get(g.id) ?? g), ...(same ? data.games.filter((g) => !fetched.some((f) => f.id === g.id)) : [])]
      merged.sort((a, b) => b.date - a.date)
      const next = { site, username: name, games: merged }
      setData(next)
      await analysePending(next.games)
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  const summary = useMemo(() => {
    const analysed = data.games.filter((g) => g.analysis)
    const reports = analysed.map((g) => ({ g, r: reportGame(g)! }))
    const byPhase: Record<Phase, { moves: number; errors: number }> = { opening: { moves: 0, errors: 0 }, middlegame: { moves: 0, errors: 0 }, endgame: { moves: 0, errors: 0 } }
    const kinds: Record<MoveKind, number> = { blunder: 0, mistake: 0, inaccuracy: 0, good: 0 }
    let timeTrouble = 0
    let seriousErrors = 0
    const openings = new Map<string, { games: number; points: number; acc: number }>()
    for (const { g, r } of reports) {
      for (const m of r.moves) {
        kinds[m.kind]++
        byPhase[m.phase].moves++
        if (m.kind === 'blunder' || m.kind === 'mistake') {
          byPhase[m.phase].errors++
          seriousErrors++
          if (m.clock !== null && m.clock < 30) timeTrouble++
        }
      }
      const name = openingFamily(g.opening)
      const o = openings.get(name) ?? { games: 0, points: 0, acc: 0 }
      o.games++
      o.points += g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0
      o.acc += r.accuracy
      openings.set(name, o)
    }
    const all = data.games
    return {
      total: all.length,
      analysed: analysed.length,
      wins: all.filter((g) => g.result === 'win').length,
      draws: all.filter((g) => g.result === 'draw').length,
      losses: all.filter((g) => g.result === 'loss').length,
      accuracy: reports.length ? reports.reduce((s, x) => s + x.r.accuracy, 0) / reports.length : null,
      blundersPerGame: reports.length ? kinds.blunder / reports.length : null,
      kinds,
      byPhase,
      timeTrouble,
      seriousErrors,
      openings: [...openings.entries()].map(([name, o]) => ({ name, ...o, acc: o.acc / o.games })).sort((a, b) => b.games - a.games).slice(0, 8),
      reports: new Map(reports.map(({ g, r }) => [g.id, r])),
    }
  }, [data.games])

  const puzzleCount = useMemo(() => mistakePuzzles(data).length, [data])
  const worstPhase = (Object.entries(summary.byPhase) as [Phase, { moves: number; errors: number }][])
    .filter(([, v]) => v.moves >= 10 && v.errors > 0)
    .sort((a, b) => b[1].errors / b[1].moves - a[1].errors / a[1].moves)[0]

  return (
    <main className="games">
      <div className="card import">
        <div className="row">
          <select value={site} onChange={(e) => setSite(e.target.value as Site)} disabled={!!busy}>
            <option value="lichess">Lichess</option>
            <option value="chesscom">Chess.com</option>
          </select>
          <input placeholder="Tu usuario" value={username} onChange={(e) => setUsername(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && importGames()} disabled={!!busy} />
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} disabled={!!busy}>
            {[10, 20, 50].map((n) => (
              <option key={n} value={n}>últimas {n}</option>
            ))}
          </select>
          {busy ? (
            <button onClick={() => (cancelRef.current = true)}>Detener</button>
          ) : (
            <button className="primary" onClick={importGames} disabled={!username.trim()}>Importar y analizar</button>
          )}
        </div>
        {busy && (
          <div className="busy">
            <div className="muted small">
              {busy}
              {progress && ` partida ${progress.game} de ${progress.games}`}
            </div>
            {progress && (
              <div className="progress">
                <span className="learned" style={{ width: `${((progress.game - 1 + progress.ply / progress.plies) / progress.games) * 100}%` }} />
              </div>
            )}
          </div>
        )}
        {!busy && data.games.some((g) => !g.analysis) && (
          <button onClick={() => analysePending(data.games)}>Analizar las {data.games.filter((g) => !g.analysis).length} partidas pendientes</button>
        )}
        {error && <div className="error">{error}</div>}
        <div className="muted small">Todo se analiza en tu navegador con Stockfish (profundidad 12, unos segundos por partida). Nada sale de tu computadora salvo la descarga de las partidas.</div>
      </div>

      {summary.total > 0 && (
        <>
          <div className="kpis">
            <Kpi label="Partidas" value={String(summary.total)} sub={`${summary.wins} ganadas · ${summary.draws} tablas · ${summary.losses} perdidas`} />
            <Kpi label="Precisión media" value={summary.accuracy !== null ? `${summary.accuracy.toFixed(0)}%` : '—'} sub={`${summary.analysed} analizadas`} />
            <Kpi label="Errores graves" value={summary.blundersPerGame !== null ? summary.blundersPerGame.toFixed(1) : '—'} sub="por partida" />
            <Kpi
              label="Con poco tiempo"
              value={summary.seriousErrors ? `${Math.round((summary.timeTrouble / summary.seriousErrors) * 100)}%` : '—'}
              sub="de tus errores, con menos de 30 s"
            />
          </div>

          <div className="games-grid">
            <div className="card">
              <strong>Dónde te equivocas</strong>
              <div className="muted small section">Errores y errores graves por cada 100 jugadas tuyas</div>
              {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => {
                const v = summary.byPhase[p]
                const rate = v.moves ? (v.errors / v.moves) * 100 : 0
                return (
                  <div className="theme-bar static" key={p}>
                    <span className="label">{PHASE_LABEL[p]}</span>
                    <span className="bar"><span style={{ width: `${Math.min(100, rate * 5)}%` }} /></span>
                    <span className="pct">{rate.toFixed(1)} · {v.moves} jug.</span>
                  </div>
                )
              })}
              {worstPhase && (
                <p className="small">
                  Tu fase más débil es <strong>{PHASE_LABEL[worstPhase[0]].toLowerCase()}</strong>.
                  {worstPhase[0] === 'opening' && ' Arma un repertorio en la pestaña Aperturas.'}
                  {worstPhase[0] === 'endgame' && ' Filtra los problemas por "Final" para practicar.'}
                  {worstPhase[0] === 'middlegame' && ' Los problemas tácticos son tu mejor entrenamiento.'}
                </p>
              )}
              <div className="kind-row small">
                {(['blunder', 'mistake', 'inaccuracy'] as MoveKind[]).map((k) => (
                  <span key={k} className={`kind ${k}`}>{KIND_LABEL[k]}: {summary.kinds[k]}</span>
                ))}
              </div>
            </div>

            <div className="card">
              <strong>Tus aperturas</strong>
              <table className="table small">
                <thead>
                  <tr><th>Apertura</th><th>Partidas</th><th>Puntos</th><th>Precisión</th></tr>
                </thead>
                <tbody>
                  {summary.openings.map((o) => (
                    <tr key={o.name}>
                      <td>{o.name}</td>
                      <td>{o.games}</td>
                      <td className={o.points / o.games >= 0.5 ? 'good' : 'bad'}>{Math.round((o.points / o.games) * 100)}%</td>
                      <td>{o.acc.toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {summary.openings.length === 0 && <div className="muted small">Aparecerán cuando termine el análisis.</div>}
            </div>

            <div className="card practice">
              <strong>Aprende de tus errores</strong>
              <p className="small">
                Convertí <strong>{puzzleCount}</strong> de tus errores en problemas: la posición justo antes de equivocarte, para que encuentres la
                jugada que se te pasó.
              </p>
              <button className="primary" disabled={!puzzleCount} onClick={onPractice}>Practicar mis errores ▶</button>
            </div>
          </div>

          <div className="card">
            <strong>Partidas</strong>
            <table className="table small games-table">
              <thead>
                <tr><th>Fecha</th><th>Rival</th><th>Resultado</th><th>Apertura</th><th>Precisión</th><th>Errores</th><th></th></tr>
              </thead>
              <tbody>
                {data.games.map((g) => {
                  const r = summary.reports.get(g.id)
                  const opp = g.myColor === 'w' ? `${g.black} (${g.blackElo ?? '?'})` : `${g.white} (${g.whiteElo ?? '?'})`
                  const errs = r ? r.moves.filter((m) => m.kind === 'blunder' || m.kind === 'mistake').length : null
                  return (
                    <tr key={g.id}>
                      <td>{new Date(g.date).toLocaleDateString('es')}</td>
                      <td>
                        <span className={`swatch ${g.myColor === 'w' ? 'white' : 'black'}`} /> {opp}
                      </td>
                      <td className={g.result === 'win' ? 'good' : g.result === 'loss' ? 'bad' : ''}>{RESULT_LABEL[g.result]}</td>
                      <td className="ellipsis" title={g.opening}>{g.opening || '—'}</td>
                      <td>{r ? `${r.accuracy.toFixed(0)}%` : '…'}</td>
                      <td>{errs ?? '…'}</td>
                      <td className="actions">
                        <button
                          onClick={() =>
                            onAnalyze({ fen: DEFAULT_POSITION, uciMoves: g.uci, title: `${g.white} – ${g.black} (${RESULT_LABEL[g.result]})`, orientation: g.myColor === 'w' ? 'white' : 'black' })
                          }
                        >
                          Ver
                        </button>
                        <a href={g.url} target="_blank" rel="noreferrer">↗</a>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  )
}

/** "Sicilian Defense: Najdorf" (Lichess) or "Sicilian Defense Open Najdorf" (Chess.com) -> "Sicilian Defense". */
function openingFamily(name: string): string {
  if (!name) return 'Desconocida'
  if (name.includes(':')) return name.split(':')[0]
  const m = name.match(/^(.*?\b(Defense|Opening|Game|Gambit|Attack|System))\b/)
  return m ? m[1] : name.split(' ').slice(0, 3).join(' ')
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card kpi">
      <div className="muted small">{label}</div>
      <div className="big">{value}</div>
      <div className="muted small">{sub}</div>
    </div>
  )
}
