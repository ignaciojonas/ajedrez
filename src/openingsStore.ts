// Opening repertoires and their spaced-repetition cards (FSRS), stored in localStorage.
import { Chess, DEFAULT_POSITION } from 'chess.js'
import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs'

export type Color = 'white' | 'black'

export type RepMove = { san: string; uci: string; to: string }

export type Repertoire = {
  id: string
  name: string
  color: Color
  /** Position key (first 4 FEN fields) -> moves in the repertoire from there. */
  moves: Record<string, RepMove[]>
  /** Position key -> full FEN. */
  fens: Record<string, string>
}

export type OpeningsData = {
  repertoires: Repertoire[]
  /** `${repId}|${positionKey}` -> FSRS card (dates as ISO strings). */
  cards: Record<string, Card>
  /** Day (YYYY-MM-DD) -> new cards introduced that day. */
  newPerDay: Record<string, number>
}

const KEY = 'ajedrez.openings.v1'
export const NEW_CARDS_PER_DAY = 10
const scheduler = fsrs({ enable_fuzz: true })

export const posKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
export const ROOT_KEY = posKey(DEFAULT_POSITION)
export const today = () => new Date().toISOString().slice(0, 10)
const turnColor = (fen: string): Color => (fen.split(' ')[1] === 'w' ? 'white' : 'black')

export function loadOpenings(): OpeningsData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as OpeningsData
      for (const c of Object.values(d.cards)) reviveCard(c)
      return d
    }
  } catch {
    /* ignore */
  }
  return { repertoires: [], cards: {}, newPerDay: {} }
}

export function saveOpenings(d: OpeningsData) {
  localStorage.setItem(KEY, JSON.stringify(d))
}

function reviveCard(c: Card) {
  c.due = new Date(c.due)
  if (c.last_review) c.last_review = new Date(c.last_review)
}

export function newRepertoire(name: string, color: Color): Repertoire {
  return { id: Math.random().toString(36).slice(2, 10), name, color, moves: {}, fens: { [ROOT_KEY]: DEFAULT_POSITION } }
}

/** Adds one move from `fen`; returns the new repertoire (immutable update) and the resulting FEN. */
export function addMove(rep: Repertoire, fen: string, uci: string): { rep: Repertoire; fen: string } | null {
  const chess = new Chess(fen)
  let m
  try {
    m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return null
  }
  const from = posKey(fen)
  const to = posKey(chess.fen())
  const list = rep.moves[from] ?? []
  const moveUci = m.from + m.to + (m.promotion ?? '')
  if (list.some((x) => x.uci === moveUci)) return { rep, fen: chess.fen() }
  return {
    rep: {
      ...rep,
      moves: { ...rep.moves, [from]: [...list, { san: m.san, uci: moveUci, to }] },
      fens: { ...rep.fens, [from]: fen, [to]: chess.fen() },
    },
    fen: chess.fen(),
  }
}

/** Removes a move and everything that is only reachable through it. */
export function removeMove(rep: Repertoire, fen: string, uci: string): Repertoire {
  const from = posKey(fen)
  const moves = { ...rep.moves, [from]: (rep.moves[from] ?? []).filter((m) => m.uci !== uci) }
  if (!moves[from].length) delete moves[from]
  // Garbage-collect unreachable positions.
  const reachable = new Set<string>([ROOT_KEY])
  const stack = [ROOT_KEY]
  while (stack.length) {
    const k = stack.pop()!
    for (const m of moves[k] ?? []) if (!reachable.has(m.to)) reachable.add(m.to), stack.push(m.to)
  }
  for (const k of Object.keys(moves)) if (!reachable.has(k)) delete moves[k]
  const fens: Record<string, string> = {}
  for (const k of reachable) if (rep.fens[k]) fens[k] = rep.fens[k]
  return { ...rep, moves, fens }
}

/** Adds every move of a SAN line (e.g. "1. e4 e5 2. Nf3") to the repertoire. */
export function addLine(rep: Repertoire, line: string): { rep: Repertoire; added: number } {
  const chess = new Chess()
  try {
    chess.loadPgn(line)
  } catch {
    return { rep, added: 0 }
  }
  let fen = DEFAULT_POSITION
  let added = 0
  for (const m of chess.history({ verbose: true })) {
    const r = addMove(rep, fen, m.from + m.to + (m.promotion ?? ''))
    if (!r) break
    if (r.rep !== rep) added++
    rep = r.rep
    fen = r.fen
  }
  return { rep, added }
}

/** Splits a PGN file with several games into one movetext per game. */
export function splitPgn(text: string): string[] {
  return text
    .split(/\n(?=\[Event )/)
    .map((g) => g.trim())
    .filter(Boolean)
}

/** Shortest SAN path from the start to every position (for showing "how we got here"). */
export function paths(rep: Repertoire): Record<string, string[]> {
  const out: Record<string, string[]> = { [ROOT_KEY]: [] }
  const queue = [ROOT_KEY]
  while (queue.length) {
    const k = queue.shift()!
    for (const m of rep.moves[k] ?? []) {
      if (out[m.to]) continue
      out[m.to] = [...out[k], m.san]
      queue.push(m.to)
    }
  }
  return out
}

export type Drill = {
  key: string
  rep: Repertoire
  pos: string
  fen: string
  expected: RepMove[]
  line: string[]
  card: Card
  isNew: boolean
}

/** Positions where it's our turn and the repertoire has an answer. */
export function drillPositions(rep: Repertoire): string[] {
  return Object.keys(rep.moves).filter((k) => rep.fens[k] && turnColor(rep.fens[k]) === rep.color && rep.moves[k].length)
}

export function dueDrills(data: OpeningsData, repIds: string[] | null, now = new Date()): { due: Drill[]; fresh: Drill[] } {
  const due: Drill[] = []
  const fresh: Drill[] = []
  for (const rep of data.repertoires) {
    if (repIds && !repIds.includes(rep.id)) continue
    const p = paths(rep)
    for (const pos of drillPositions(rep)) {
      if (!p[pos]) continue
      const key = `${rep.id}|${pos}`
      const card = data.cards[key]
      const d: Drill = { key, rep, pos, fen: rep.fens[pos], expected: rep.moves[pos], line: p[pos], card: card ?? createEmptyCard(now), isNew: !card }
      if (!card) fresh.push(d)
      else if (card.due.getTime() <= now.getTime()) due.push(d)
    }
  }
  due.sort((a, b) => a.card.due.getTime() - b.card.due.getTime())
  // New cards in the order you'd meet them: shorter lines first.
  fresh.sort((a, b) => a.line.length - b.line.length)
  return { due, fresh }
}

export function newLeftToday(data: OpeningsData) {
  return Math.max(0, NEW_CARDS_PER_DAY - (data.newPerDay[today()] ?? 0))
}

export function grade(data: OpeningsData, d: Drill, g: Grade, now = new Date()): OpeningsData {
  const { card } = scheduler.next(d.card, now, g)
  const day = today()
  return {
    ...data,
    cards: { ...data.cards, [d.key]: card },
    newPerDay: d.isNew ? { ...data.newPerDay, [day]: (data.newPerDay[day] ?? 0) + 1 } : data.newPerDay,
  }
}

export function stats(data: OpeningsData, rep: Repertoire, now = new Date()) {
  const positions = drillPositions(rep)
  let learned = 0
  let due = 0
  let mature = 0
  for (const pos of positions) {
    const c = data.cards[`${rep.id}|${pos}`]
    if (!c) continue
    learned++
    if (c.due.getTime() <= now.getTime()) due++
    if (c.state === State.Review && c.scheduled_days >= 21) mature++
  }
  return { total: positions.length, learned, due, mature }
}

export function nextDueDate(data: OpeningsData): Date | null {
  let min: Date | null = null
  for (const c of Object.values(data.cards)) if (!min || c.due < min) min = c.due
  return min
}

export { Rating }

// ---------- Ready-made starter repertoires ----------
export const PRESETS: { name: string; color: Color; lines: string[] }[] = [
  {
    name: 'Italiana (blancas, 1.e4)',
    color: 'white',
    lines: [
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2',
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5 5. c3 d6 6. O-O',
      '1. e4 e5 2. Nf3 d6 3. d4 exd4 4. Nxd4 Nf6 5. Nc3',
      '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3',
      '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4',
      '1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. e5',
      '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4',
      '1. e4 d5 2. exd5 Qxd5 3. Nc3',
    ],
  },
  {
    name: 'Caro-Kann y Gambito de Dama (negras)',
    color: 'black',
    lines: [
      '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7',
      '1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5',
      '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. Bd3 Nc6 5. c3 Nf6',
      '1. e4 c6 2. Nf3 d5 3. Nc3 Bg4',
      '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7',
      '1. d4 d5 2. c4 e6 3. Nf3 Nf6 4. Nc3 Be7',
      '1. d4 d5 2. Bf4 Nf6 3. e3 c5 4. c3 Nc6',
      '1. c4 c6 2. e4 d5',
      '1. Nf3 d5 2. d4 Nf6',
    ],
  },
]

export function presetRepertoire(i: number): Repertoire {
  const p = PRESETS[i]
  let rep = newRepertoire(p.name, p.color)
  for (const l of p.lines) rep = addLine(rep, l).rep
  return rep
}
