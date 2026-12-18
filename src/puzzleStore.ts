// Puzzle data and the player's progress, kept in localStorage (no server, no account).

/** [id, fen, uciMoves, rating, themes, openingTags] as written by scripts/build-puzzles.mjs */
export type RawPuzzle = [string, string, string, number, string, string]

export type Puzzle = {
  id: string
  fen: string
  moves: string[]
  rating: number
  themes: string[]
}

export type Attempt = {
  id: string
  puzzleRating: number
  themes: string[]
  solved: boolean
  /** Player rating after this attempt. */
  rating: number
  date: number
}

export type Progress = {
  rating: number
  attempts: Attempt[]
  streak: number
  bestStreak: number
}

const KEY = 'ajedrez.puzzles.v1'
export const START_RATING = 1200

export function toPuzzle(r: RawPuzzle): Puzzle {
  return { id: r[0], fen: r[1], moves: r[2].split(' '), rating: r[3], themes: r[4] ? r[4].split(' ') : [] }
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Progress
  } catch {
    /* ignore corrupt storage */
  }
  return { rating: START_RATING, attempts: [], streak: 0, bestStreak: 0 }
}

export function saveProgress(p: Progress) {
  localStorage.setItem(KEY, JSON.stringify(p))
}

/** Elo update. K starts high so the rating settles quickly, then calms down. */
export function nextRating(player: number, puzzle: number, solved: boolean, games: number): number {
  const expected = 1 / (1 + 10 ** ((puzzle - player) / 400))
  const k = games < 20 ? 48 : games < 100 ? 32 : 20
  return Math.round(Math.max(400, player + k * ((solved ? 1 : 0) - expected)))
}

export function recordAttempt(p: Progress, puzzle: Puzzle, solved: boolean): Progress {
  const rating = nextRating(p.rating, puzzle.rating, solved, p.attempts.length)
  const streak = solved ? p.streak + 1 : 0
  return {
    rating,
    streak,
    bestStreak: Math.max(p.bestStreak, streak),
    attempts: [
      ...p.attempts,
      { id: puzzle.id, puzzleRating: puzzle.rating, themes: puzzle.themes, solved, rating, date: Date.now() },
    ],
  }
}

/**
 * Picks a puzzle near the target rating that hasn't been tried yet.
 * The list is sorted by rating, so we binary-search and widen the window.
 */
export function pickPuzzle(all: Puzzle[], target: number, theme: string, tried: Set<string>): Puzzle | null {
  const pool = theme ? all.filter((p) => p.themes.includes(theme)) : all
  if (!pool.length) return null
  let lo = 0
  let hi = pool.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (pool[mid].rating < target) lo = mid + 1
    else hi = mid
  }
  for (const width of [75, 150, 300, 600, 3000]) {
    const candidates: Puzzle[] = []
    for (let i = lo; i < pool.length && pool[i].rating <= target + width; i++) if (!tried.has(pool[i].id)) candidates.push(pool[i])
    for (let i = lo - 1; i >= 0 && pool[i].rating >= target - width; i--) if (!tried.has(pool[i].id)) candidates.push(pool[i])
    if (candidates.length) return candidates[Math.floor(Math.random() * candidates.length)]
  }
  return pool[Math.floor(Math.random() * pool.length)]
}

export type ThemeStat = { theme: string; tried: number; solved: number }

export function themeStats(attempts: Attempt[]): ThemeStat[] {
  const map = new Map<string, ThemeStat>()
  for (const a of attempts) {
    for (const t of a.themes) {
      if (IGNORED_IN_STATS.has(t)) continue
      const s = map.get(t) ?? { theme: t, tried: 0, solved: 0 }
      s.tried++
      if (a.solved) s.solved++
      map.set(t, s)
    }
  }
  return [...map.values()]
}

// Length/phase tags that aren't really "skills".
const IGNORED_IN_STATS = new Set(['short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster', 'superGM', 'crushing', 'advantage', 'equality', 'middlegame', 'opening', 'endgame'])

export const THEMES: Record<string, string> = {
  mateIn1: 'Mate en 1',
  mateIn2: 'Mate en 2',
  mateIn3: 'Mate en 3',
  mateIn4: 'Mate en 4',
  mate: 'Mate',
  fork: 'Horquilla / doble ataque',
  pin: 'Clavada',
  skewer: 'Enfilada (rayos X)',
  discoveredAttack: 'Ataque a la descubierta',
  doubleCheck: 'Jaque doble',
  hangingPiece: 'Pieza colgada',
  trappedPiece: 'Pieza atrapada',
  sacrifice: 'Sacrificio',
  deflection: 'Desviación',
  attraction: 'Atracción',
  clearance: 'Despeje',
  interference: 'Interferencia',
  intermezzo: 'Jugada intermedia',
  quietMove: 'Jugada tranquila',
  defensiveMove: 'Jugada defensiva',
  zugzwang: 'Zugzwang',
  xRayAttack: 'Ataque de rayos X',
  capturingDefender: 'Eliminar al defensor',
  exposedKing: 'Rey expuesto',
  kingsideAttack: 'Ataque en el flanco de rey',
  queensideAttack: 'Ataque en el flanco de dama',
  backRankMate: 'Mate del pasillo',
  smotheredMate: 'Mate de la coz',
  anastasiaMate: 'Mate de Anastasia',
  arabianMate: 'Mate árabe',
  bodenMate: 'Mate de Boden',
  hookMate: 'Mate del gancho',
  doubleBishopMate: 'Mate con dos alfiles',
  dovetailMate: 'Mate de la cola de golondrina',
  promotion: 'Promoción',
  underPromotion: 'Subpromoción',
  advancedPawn: 'Peón avanzado',
  enPassant: 'Captura al paso',
  castling: 'Enroque',
  opening: 'Apertura',
  middlegame: 'Medio juego',
  endgame: 'Final',
  pawnEndgame: 'Final de peones',
  rookEndgame: 'Final de torres',
  bishopEndgame: 'Final de alfiles',
  knightEndgame: 'Final de caballos',
  queenEndgame: 'Final de damas',
  queenRookEndgame: 'Final de dama y torre',
  short: 'Corto (2 jugadas)',
  long: 'Largo (3 jugadas)',
  veryLong: 'Muy largo (4+ jugadas)',
  oneMove: 'Una jugada',
  crushing: 'Ventaja decisiva',
  advantage: 'Ventaja',
  equality: 'Igualar',
  master: 'Partidas de maestros',
  blunder: 'Error grave',
  mistake: 'Error',
  timeTrouble: 'Con poco tiempo',
}

export const themeLabel = (t: string) => THEMES[t] ?? t
