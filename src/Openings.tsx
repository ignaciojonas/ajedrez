import { useEffect, useMemo, useState } from 'react'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import { Board } from './Board'
import { formatScore, useStockfish } from './useStockfish'
import {
  addLine,
  addMove,
  dueDrills,
  grade,
  loadOpenings,
  newLeftToday,
  newRepertoire,
  nextDueDate,
  posKey,
  PRESETS,
  presetRepertoire,
  Rating,
  removeMove,
  saveOpenings,
  splitPgn,
  stats,
  type Color,
  type Drill,
  type OpeningsData,
  type Repertoire,
} from './openingsStore'

type Mode = { kind: 'home' } | { kind: 'edit'; repId: string } | { kind: 'train'; repIds: string[] | null }

export default function Openings({ active }: { active: boolean }) {
  const [data, setData] = useState<OpeningsData>(() => loadOpenings())
  const [mode, setMode] = useState<Mode>({ kind: 'home' })
  useEffect(() => saveOpenings(data), [data])

  const updateRep = (rep: Repertoire) => setData((d) => ({ ...d, repertoires: d.repertoires.map((r) => (r.id === rep.id ? rep : r)) }))

  if (mode.kind === 'edit') {
    const rep = data.repertoires.find((r) => r.id === mode.repId)
    if (rep) return <Editor rep={rep} onChange={updateRep} onClose={() => setMode({ kind: 'home' })} active={active} />
  }
  if (mode.kind === 'train') {
    return <Trainer data={data} setData={setData} repIds={mode.repIds} onClose={() => setMode({ kind: 'home' })} />
  }
  return <Home data={data} setData={setData} setMode={setMode} />
}

// ---------------------------------------------------------------- Home

function Home({ data, setData, setMode }: { data: OpeningsData; setData: (f: (d: OpeningsData) => OpeningsData) => void; setMode: (m: Mode) => void }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState<Color>('white')
  const { due, fresh } = dueDrills(data, null)
  const newToday = Math.min(fresh.length, newLeftToday(data))
  const next = nextDueDate(data)

  const create = () => {
    const rep = newRepertoire(name.trim() || (color === 'white' ? 'Mi repertorio con blancas' : 'Mi repertorio con negras'), color)
    setData((d) => ({ ...d, repertoires: [...d.repertoires, rep] }))
    setName('')
    setMode({ kind: 'edit', repId: rep.id })
  }

  const remove = (rep: Repertoire) => {
    if (!confirm(`¿Borrar "${rep.name}" y su progreso? No se puede deshacer.`)) return
    setData((d) => {
      const cards = { ...d.cards }
      for (const k of Object.keys(cards)) if (k.startsWith(rep.id + '|')) delete cards[k]
      return { ...d, repertoires: d.repertoires.filter((r) => r.id !== rep.id), cards }
    })
  }

  return (
    <main className="openings-home">
      <div className="card train-card">
        <div>
          <div className="big">{due.length + newToday}</div>
          <div className="muted">
            para hoy: {due.length} repasos y {newToday} jugadas nuevas
          </div>
          {due.length + newToday === 0 && next && (
            <div className="muted small">Próximo repaso: {next.toLocaleString('es', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}</div>
          )}
        </div>
        <button className="primary" disabled={due.length + newToday === 0} onClick={() => setMode({ kind: 'train', repIds: null })}>
          Entrenar ahora ▶
        </button>
      </div>

      <div className="rep-grid">
        {data.repertoires.map((rep) => {
          const s = stats(data, rep)
          return (
            <div className="card rep" key={rep.id}>
              <div className="rep-head">
                <span className={`swatch ${rep.color}`} />
                <strong>{rep.name}</strong>
              </div>
              <div className="muted small">
                {s.total} posiciones · {s.learned} aprendidas · {s.mature} dominadas · {s.due} pendientes
              </div>
              <div className="progress">
                <span className="learned" style={{ width: `${s.total ? (s.learned / s.total) * 100 : 0}%` }} />
                <span className="mature" style={{ width: `${s.total ? (s.mature / s.total) * 100 : 0}%` }} />
              </div>
              <div className="row">
                <button onClick={() => setMode({ kind: 'train', repIds: [rep.id] })} disabled={!s.total}>Entrenar</button>
                <button onClick={() => setMode({ kind: 'edit', repId: rep.id })}>Editar</button>
                <button className="link" onClick={() => remove(rep)}>Borrar</button>
              </div>
            </div>
          )
        })}

        <div className="card rep">
          <strong>Nuevo repertorio</strong>
          <input placeholder="Nombre (opcional)" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="row">
            <label><input type="radio" checked={color === 'white'} onChange={() => setColor('white')} /> Blancas</label>
            <label><input type="radio" checked={color === 'black'} onChange={() => setColor('black')} /> Negras</label>
            <button className="primary" onClick={create}>Crear</button>
          </div>
          <div className="muted small section">O empieza con un ejemplo:</div>
          {PRESETS.map((p, i) => (
            <button
              key={p.name}
              disabled={data.repertoires.some((r) => r.name === p.name)}
              onClick={() => setData((d) => ({ ...d, repertoires: [...d.repertoires, presetRepertoire(i)] }))}
            >
              + {p.name}
            </button>
          ))}
        </div>
      </div>

      <div className="card muted small">
        Cómo funciona: cada posición en la que te toca jugar es una tarjeta. Las jugadas nuevas se te muestran primero; después la app te las pregunta
        cada vez más espaciadas (algoritmo FSRS, el mismo de Anki). Si fallas, vuelven pronto. Máximo {10} jugadas nuevas por día.
      </div>
    </main>
  )
}

// ---------------------------------------------------------------- Trainer

type TPhase = 'ask' | 'wrong' | 'done-card'

function Trainer({ data, setData, repIds, onClose }: { data: OpeningsData; setData: (f: (d: OpeningsData) => OpeningsData) => void; repIds: string[] | null; onClose: () => void }) {
  // Build the session once.
  const [queue] = useState<Drill[]>(() => {
    const { due, fresh } = dueDrills(data, repIds)
    return [...due, ...fresh.slice(0, newLeftToday(data))]
  })
  const [i, setI] = useState(0)
  const [phase, setPhase] = useState<TPhase>('ask')
  const [fen, setFen] = useState(queue[0]?.fen ?? DEFAULT_POSITION)
  const [hinted, setHinted] = useState(false)
  const [graded, setGraded] = useState(false)
  const [msg, setMsg] = useState<{ kind: string; text: string } | null>(null)
  const [results, setResults] = useState({ ok: 0, bad: 0 })

  const drill = queue[i]

  // Last opponent move, to highlight how we got here.
  const lastMove = useMemo(() => {
    if (!drill || !drill.line.length) return null
    const c = new Chess()
    let last = null
    for (const san of drill.line) last = c.move(san)
    return last ? { from: last.from, to: last.to } : null
  }, [drill])

  useEffect(() => {
    if (!drill) return
    setFen(drill.fen)
    setPhase('ask')
    setHinted(drill.isNew)
    setGraded(false)
    setMsg(drill.isNew ? { kind: 'info', text: `Jugada nueva: juega ${drill.expected.map((m) => m.san).join(' o ')}` } : { kind: 'info', text: '¿Qué juegas en esta posición?' })
  }, [drill])

  const apply = (g: typeof Rating.Again | typeof Rating.Hard | typeof Rating.Good) => {
    if (graded || !drill) return
    setGraded(true)
    setData((d) => grade(d, drill, g))
  }

  const nextCard = () => setI((x) => x + 1)

  const onMove = (from: string, to: string) => {
    if (!drill || phase === 'done-card') return false
    const chess = new Chess(fen)
    let m
    try {
      m = chess.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }
    const uci = m.from + m.to + (m.promotion ?? '')
    const ok = drill.expected.some((e) => e.uci === uci)
    if (ok) {
      setFen(chess.fen())
      if (phase === 'ask') {
        apply(drill.isNew ? Rating.Good : hinted ? Rating.Hard : Rating.Good)
        setResults((r) => ({ ...r, ok: r.ok + (hinted && !drill.isNew ? 0 : 1), bad: r.bad + (hinted && !drill.isNew ? 1 : 0) }))
        setMsg({ kind: 'ok', text: `✓ ${m.san}` })
      } else {
        setMsg({ kind: 'info', text: `${m.san}. Lo volverás a ver pronto.` })
      }
      setPhase('done-card')
      setTimeout(nextCard, 700)
      return true
    }
    // Wrong: show the move briefly, take it back, reveal the answer.
    if (phase === 'ask') {
      apply(Rating.Again)
      setResults((r) => ({ ...r, bad: r.bad + 1 }))
    }
    setPhase('wrong')
    setFen(chess.fen())
    setMsg({ kind: 'bad', text: `${m.san} no está en tu repertorio. Tu jugada es ${drill.expected.map((e) => e.san).join(' o ')}: juégala.` })
    setTimeout(() => setFen(drill.fen), 600)
    return true
  }

  if (!drill) {
    return (
      <main className="openings-home">
        <div className="card">
          <div className="big">¡Listo por hoy!</div>
          <p>
            {results.ok} correctas · {results.bad} falladas de {queue.length} tarjetas.
          </p>
          <button className="primary" onClick={onClose}>Volver</button>
        </div>
      </main>
    )
  }

  const showArrow = drill.isNew || phase === 'wrong' || hinted
  const arrows = showArrow
    ? drill.expected.map((e) => ({ startSquare: e.uci.slice(0, 2), endSquare: e.uci.slice(2, 4), color: 'rgba(46, 160, 67, 0.85)' }))
    : []

  return (
    <main className="layout">
      <section className="board-area">
        <Board id="opening-train" fen={fen} orientation={drill.rep.color} onMove={onMove} lastMove={lastMove} arrows={arrows} interactive={phase !== 'done-card'} />
      </section>
      <aside className="panel">
        <div className="card">
          <div className="stats-head">
            <strong>{drill.rep.name}</strong>
            <span className="muted small">
              {i + 1} / {queue.length}
            </span>
          </div>
          <div className="progress">
            <span className="learned" style={{ width: `${(i / queue.length) * 100}%` }} />
          </div>
          <div className="line">
            {drill.line.length ? drill.line.map((s, k) => <span key={k}>{k % 2 === 0 ? `${k / 2 + 1}. ` : ''}{s} </span>) : 'Posición inicial'}
            {drill.isNew && <span className="tag new">nueva</span>}
          </div>
        </div>
        <div className="card">
          <div className={`feedback ${msg?.kind ?? ''}`}>{msg?.text}</div>
          <div className="row">
            <button disabled={hinted || phase !== 'ask'} onClick={() => setHinted(true)}>💡 Mostrar jugada</button>
            <button className="link" onClick={onClose}>Terminar sesión</button>
          </div>
          <div className="muted small">
            {results.ok} correctas · {results.bad} falladas
          </div>
        </div>
      </aside>
    </main>
  )
}

// ---------------------------------------------------------------- Editor

function Editor({ rep, onChange, onClose, active }: { rep: Repertoire; onChange: (r: Repertoire) => void; onClose: () => void; active: boolean }) {
  const [path, setPath] = useState<string[]>([DEFAULT_POSITION]) // FENs from the start to the current position
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [engineOn, setEngineOn] = useState(true)
  const fen = path[path.length - 1]
  const here = rep.moves[posKey(fen)] ?? []
  const myTurn = (fen.split(' ')[1] === 'w') === (rep.color === 'white')
  const engine = useStockfish(fen, engineOn && active, 16, 3)
  const lines = engine.fen === fen ? engine.lines : []

  const sanPath = useMemo(() => {
    const out: string[] = []
    for (let k = 1; k < path.length; k++) {
      const c = new Chess(path[k - 1])
      const target = posKey(path[k])
      const m = c.moves({ verbose: true }).find((mv) => posKey(mv.after) === target)
      out.push(m?.san ?? '?')
    }
    return out
  }, [path])

  const play = (uci: string) => {
    const r = addMove(rep, fen, uci)
    if (!r) return false
    if (r.rep !== rep) onChange(r.rep)
    setPath((p) => [...p, r.fen])
    return true
  }

  const go = (uci: string) => {
    const c = new Chess(fen)
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    setPath((p) => [...p, c.fen()])
  }

  const importText = () => {
    const games = text.includes('[Event ') ? splitPgn(text) : text.split('\n').map((l) => l.trim()).filter(Boolean)
    let r = rep
    let added = 0
    for (const g of games) {
      const res = addLine(r, g)
      r = res.rep
      added += res.added
    }
    onChange(r)
    setNote(`Se agregaron ${added} jugadas de ${games.length} línea(s).`)
    setText('')
  }

  const lastMove = useMemo(() => {
    if (path.length < 2) return null
    const c = new Chess(path[path.length - 2])
    const m = c.moves({ verbose: true }).find((mv) => posKey(mv.after) === posKey(fen))
    return m ? { from: m.from, to: m.to } : null
  }, [path, fen])

  return (
    <main className="layout">
      <section className="board-area">
        <Board id="opening-edit" fen={fen} orientation={rep.color} onMove={(f, t) => play(f + t + (isPromotion(fen, f, t) ? 'q' : ''))} lastMove={lastMove} arrows={here.map((m) => ({ startSquare: m.uci.slice(0, 2), endSquare: m.uci.slice(2, 4), color: 'rgba(46, 160, 67, 0.7)' }))} />
      </section>
      <aside className="panel">
        <div className="card">
          <div className="stats-head">
            <strong>Editando: {rep.name}</strong>
            <button onClick={onClose}>Listo</button>
          </div>
          <div className="line">{sanPath.length ? sanPath.map((s, k) => <span key={k}>{k % 2 === 0 ? `${k / 2 + 1}. ` : ''}{s} </span>) : 'Posición inicial'}</div>
          <div className="nav">
            <button onClick={() => setPath([DEFAULT_POSITION])} title="Inicio">⏮</button>
            <button onClick={() => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p))} title="Atrás">◀</button>
          </div>
          <div className="muted small section">
            {myTurn ? 'Te toca: ¿qué juegas aquí? (lo ideal es una sola jugada)' : 'Juega el rival: agrega las respuestas que quieras preparar'}
          </div>
          {here.length === 0 && <div className="muted small">Todavía no hay jugadas desde aquí. Mueve una pieza para agregarla.</div>}
          {here.map((m) => (
            <div className="rep-move" key={m.uci}>
              <button className="mv" onClick={() => go(m.uci)}>{m.san}</button>
              <button className="link" title="Quitar esta jugada y lo que sigue" onClick={() => onChange(removeMove(rep, fen, m.uci))}>quitar</button>
            </div>
          ))}
        </div>

        <div className="card engine">
          <div className="engine-head">
            <label className="toggle">
              <input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} />
              Sugerencias de Stockfish
            </label>
          </div>
          {engineOn && (
            <ol className="lines">
              {lines.map((l) => {
                const c = new Chess(fen)
                let san = l.pv[0]
                try {
                  san = c.move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] }).san
                } catch {
                  /* keep uci */
                }
                return (
                  <li key={l.multipv}>
                    <span className={`score ${(l.mate ?? l.cp ?? 0) >= 0 ? 'pos' : 'neg'}`}>{formatScore(l)}</span>
                    <button className="pv" onClick={() => play(l.pv[0])} title="Agregar al repertorio">+ {san}</button>
                  </li>
                )
              })}
            </ol>
          )}
        </div>

        <div className="card io">
          <textarea rows={4} placeholder={'Pega líneas o un PGN, una por renglón:\n1. e4 e5 2. Nf3 Nc6 3. Bb5'} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row">
            <button onClick={importText} disabled={!text.trim()}>Agregar líneas</button>
          </div>
          {note && <div className="muted small">{note}</div>}
        </div>
      </aside>
    </main>
  )
}

function isPromotion(fen: string, from: string, to: string) {
  const piece = new Chess(fen).get(from as never)
  return piece?.type === 'p' && (to[1] === '8' || to[1] === '1')
}
