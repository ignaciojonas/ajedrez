// Import your games from Lichess / Chess.com, analyse them with Stockfish and find your mistakes.
import { Chess, DEFAULT_POSITION } from 'chess.js'
import type { EngineQueue } from './engineQueue'
import type { Puzzle } from './puzzleStore'

export type Site = 'lichess' | 'chesscom'

export type GameRecord = {
  id: string
  site: Site
  url: string
  date: number
  speed: string
  white: string
  black: string
  whiteElo?: number
  blackElo?: number
  myColor: 'w' | 'b'
  result: 'win' | 'loss' | 'draw'
  opening: string
  san: string[]
  uci: string[]
  /** Seconds left on the mover's clock after each ply (when known). */
  clocks: (number | null)[]
  analysis?: { evals: number[]; best: (string | null)[]; depth: number }
}

export type GamesData = { site: Site; username: string; games: GameRecord[] }

const KEY = 'ajedrez.games.v1'
const MISTAKES_KEY = 'ajedrez.mistakes.v1'
export const ANALYSIS_DEPTH = 12

export function loadGames(): GamesData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as GamesData
  } catch {
    /* ignore */
  }
  return { site: 'lichess', username: '', games: [] }
}

export function saveGames(d: GamesData) {
  localStorage.setItem(KEY, JSON.stringify(d))
}

// ---------------------------------------------------------------- Fetching

function fromSans(sans: string[]): { san: string[]; uci: string[] } | null {
  const c = new Chess()
  const uci: string[] = []
  const san: string[] = []
  for (const s of sans) {
    try {
      const m = c.move(s)
      san.push(m.san)
      uci.push(m.from + m.to + (m.promotion ?? ''))
    } catch {
      return null
    }
  }
  return { san, uci }
}

type LichessGame = {
  id: string
  variant: string
  speed: string
  createdAt: number
  status: string
  winner?: 'white' | 'black'
  initialFen?: string
  moves?: string
  clocks?: number[]
  opening?: { eco: string; name: string }
  players: Record<'white' | 'black', { user?: { name: string }; rating?: number; aiLevel?: number }>
}

export async function fetchLichess(username: string, max: number): Promise<GameRecord[]> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${max}&moves=true&clocks=true&opening=true&finished=true`
  const res = await fetch(url, { headers: { Accept: 'application/x-ndjson' } })
  if (res.status === 404) throw new Error(`No existe el usuario "${username}" en Lichess`)
  if (res.status === 429) throw new Error('Lichess pide esperar un minuto antes de volver a importar')
  if (!res.ok) throw new Error(`Lichess respondió ${res.status}`)
  const text = await res.text()
  const out: GameRecord[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const g = JSON.parse(line) as LichessGame
    if (g.variant !== 'standard' || g.initialFen || !g.moves) continue
    const parsed = fromSans(g.moves.split(' '))
    if (!parsed || parsed.san.length < 6) continue
    const wName = g.players.white.user?.name ?? (g.players.white.aiLevel ? `Stockfish nivel ${g.players.white.aiLevel}` : '?')
    const bName = g.players.black.user?.name ?? (g.players.black.aiLevel ? `Stockfish nivel ${g.players.black.aiLevel}` : '?')
    const myColor = wName.toLowerCase() === username.toLowerCase() ? 'w' : 'b'
    const result = !g.winner ? 'draw' : (g.winner === 'white') === (myColor === 'w') ? 'win' : 'loss'
    out.push({
      id: `li-${g.id}`,
      site: 'lichess',
      url: `https://lichess.org/${g.id}${myColor === 'b' ? '/black' : ''}`,
      date: g.createdAt,
      speed: g.speed,
      white: wName,
      black: bName,
      whiteElo: g.players.white.rating,
      blackElo: g.players.black.rating,
      myColor,
      result,
      opening: g.opening?.name ?? '',
      ...parsed,
      clocks: parsed.san.map((_, i) => (g.clocks?.[i] != null ? g.clocks[i] / 100 : null)),
    })
  }
  return out
}

type ChessComGame = {
  url: string
  pgn?: string
  time_class: string
  rules: string
  end_time: number
  initial_setup?: string
  eco?: string
  white: { username: string; rating: number; result: string }
  black: { username: string; rating: number; result: string }
}

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

export async function fetchChessCom(username: string, max: number): Promise<GameRecord[]> {
  const u = username.toLowerCase()
  const res = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u)}/games/archives`)
  if (res.status === 404) throw new Error(`No existe el usuario "${username}" en Chess.com`)
  if (!res.ok) throw new Error(`Chess.com respondió ${res.status}`)
  const { archives } = (await res.json()) as { archives: string[] }
  const out: GameRecord[] = []
  for (const month of [...archives].reverse()) {
    if (out.length >= max) break
    const r = await fetch(month)
    if (!r.ok) continue
    const { games } = (await r.json()) as { games: ChessComGame[] }
    for (const g of [...games].reverse()) {
      if (out.length >= max) break
      if (g.rules !== 'chess' || !g.pgn || (g.initial_setup && g.initial_setup !== DEFAULT_POSITION)) continue
      const c = new Chess()
      try {
        c.loadPgn(g.pgn)
      } catch {
        continue
      }
      const hist = c.history({ verbose: true })
      if (hist.length < 6) continue
      const clocks = [...g.pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]))
      const myColor = g.white.username.toLowerCase() === u ? 'w' : 'b'
      const mine = myColor === 'w' ? g.white.result : g.black.result
      const result = mine === 'win' ? 'win' : DRAWS.has(mine) ? 'draw' : 'loss'
      const opening = g.eco ? decodeURIComponent(g.eco.split('/').pop() ?? '').replace(/-/g, ' ').replace(/\.{3}.*$/, '').replace(/\s+\d+\..*$/, '').trim() : ''
      out.push({
        id: `cc-${g.url.split('/').pop()}`,
        site: 'chesscom',
        url: g.url,
        date: g.end_time * 1000,
        speed: g.time_class,
        white: g.white.username,
        black: g.black.username,
        whiteElo: g.white.rating,
        blackElo: g.black.rating,
        myColor,
        result,
        opening,
        san: hist.map((m) => m.san),
        uci: hist.map((m) => m.from + m.to + (m.promotion ?? '')),
        clocks: hist.map((_, i) => clocks[i] ?? null),
      })
    }
  }
  return out
}

// ---------------------------------------------------------------- Analysis

export async function analyseGame(g: GameRecord, engine: EngineQueue, onProgress: (done: number, total: number) => void, cancelled: () => boolean) {
  const c = new Chess()
  const fens = [c.fen()]
  for (const u of g.uci) {
    c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
    fens.push(c.fen())
  }
  const evals: number[] = []
  const best: (string | null)[] = []
  for (let i = 0; i < fens.length; i++) {
    if (cancelled()) return null
    const e = await engine.evaluate(fens[i], ANALYSIS_DEPTH)
    evals.push(e.cp)
    best.push(e.best)
    onProgress(i + 1, fens.length)
  }
  return { evals, best, depth: ANALYSIS_DEPTH }
}

/** Lichess' win-probability curve (0-100, White's point of view). */
export const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1)

export type MoveKind = 'blunder' | 'mistake' | 'inaccuracy' | 'good'
export type Phase = 'opening' | 'middlegame' | 'endgame'

export type MoveReport = {
  ply: number
  san: string
  uci: string
  fenBefore: string
  loss: number
  kind: MoveKind
  phase: Phase
  clock: number | null
  best: string | null
  bestSan: string | null
  wpBefore: number
}

const VALUES: Record<string, number> = { q: 9, r: 5, b: 3, n: 3 }

function phaseOf(fen: string, ply: number): Phase {
  if (ply < 20) return 'opening'
  let material = 0
  for (const ch of fen.split(' ')[0]) material += VALUES[ch.toLowerCase()] ?? 0
  return material <= 26 ? 'endgame' : 'middlegame'
}

export function reportGame(g: GameRecord): { moves: MoveReport[]; accuracy: number } | null {
  if (!g.analysis) return null
  const { evals, best } = g.analysis
  const c = new Chess()
  const moves: MoveReport[] = []
  const sign = g.myColor === 'w' ? 1 : -1
  let accSum = 0
  for (let ply = 0; ply < g.uci.length; ply++) {
    const fenBefore = c.fen()
    const mine = (ply % 2 === 0) === (g.myColor === 'w')
    c.move({ from: g.uci[ply].slice(0, 2), to: g.uci[ply].slice(2, 4), promotion: g.uci[ply][4] })
    if (!mine) continue
    const wpBefore = winPct(sign * evals[ply])
    const wpAfter = winPct(sign * evals[ply + 1])
    const loss = Math.max(0, wpBefore - wpAfter)
    const kind: MoveKind = loss >= 30 ? 'blunder' : loss >= 20 ? 'mistake' : loss >= 10 ? 'inaccuracy' : 'good'
    accSum += Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))
    let bestSan: string | null = null
    if (best[ply]) {
      try {
        bestSan = new Chess(fenBefore).move({ from: best[ply]!.slice(0, 2), to: best[ply]!.slice(2, 4), promotion: best[ply]![4] }).san
      } catch {
        /* ignore */
      }
    }
    moves.push({ ply, san: g.san[ply], uci: g.uci[ply], fenBefore, loss, kind, phase: phaseOf(fenBefore, ply), clock: g.clocks[ply] ?? null, best: best[ply], bestSan, wpBefore })
  }
  return { moves, accuracy: moves.length ? accSum / moves.length : 0 }
}

// ---------------------------------------------------------------- Puzzles from your mistakes

export type MistakeProgress = Record<string, { solved: boolean; tries: number }>

export function loadMistakeProgress(): MistakeProgress {
  try {
    return JSON.parse(localStorage.getItem(MISTAKES_KEY) ?? '{}') as MistakeProgress
  } catch {
    return {}
  }
}

export function saveMistakeProgress(p: MistakeProgress) {
  localStorage.setItem(MISTAKES_KEY, JSON.stringify(p))
}

/** Every blunder/mistake becomes a puzzle: opponent's previous move, then find the best reply. */
export function mistakePuzzles(data: GamesData): (Puzzle & { gameId: string; played: string })[] {
  const out: (Puzzle & { gameId: string; played: string })[] = []
  for (const g of data.games) {
    const rep = reportGame(g)
    if (!rep) continue
    const c = new Chess()
    const fens = [c.fen()]
    for (const u of g.uci) {
      c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })
      fens.push(c.fen())
    }
    for (const m of rep.moves) {
      if ((m.kind !== 'blunder' && m.kind !== 'mistake') || m.ply < 1 || !m.best || m.best === m.uci) continue
      if (m.wpBefore < 8 || m.wpBefore > 95) continue // already lost or already winning
      const themes: string[] = [m.kind, m.phase]
      if (m.clock !== null && m.clock < 30) themes.push('timeTrouble')
      out.push({
        id: `m-${g.id}-${m.ply}`,
        gameId: g.id,
        fen: fens[m.ply - 1],
        moves: [g.uci[m.ply - 1], m.best],
        rating: 0,
        themes,
        played: m.san,
      })
    }
  }
  return out
}

export const KIND_LABEL: Record<MoveKind, string> = { blunder: 'Error grave', mistake: 'Error', inaccuracy: 'Imprecisión', good: 'Buena' }
export const PHASE_LABEL: Record<Phase, string> = { opening: 'Apertura', middlegame: 'Medio juego', endgame: 'Final' }
