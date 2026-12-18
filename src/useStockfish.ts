import { useEffect, useRef, useState } from 'react'

export type EngineLine = {
  multipv: number
  depth: number
  /** Centipawns from White's point of view (null when there is a forced mate). */
  cp: number | null
  /** Moves to mate from White's point of view: positive = White mates. */
  mate: number | null
  /** Principal variation in UCI notation (e.g. "e2e4"). */
  pv: string[]
}

export type EngineState = {
  ready: boolean
  thinking: boolean
  lines: EngineLine[]
  fen: string | null
}

const ENGINE_URL = '/stockfish/stockfish-19-lite-single.js'

/**
 * Runs Stockfish in a Web Worker and analyses `fen` whenever it changes.
 * A new search only starts after the previous one has answered "bestmove",
 * so info lines are never attributed to the wrong position.
 */
export function useStockfish(fen: string | null, enabled: boolean, depth = 18, multiPv = 3) {
  const [state, setState] = useState<EngineState>({ ready: false, thinking: false, lines: [], fen: null })
  const workerRef = useRef<Worker | null>(null)
  const searching = useRef(false)
  const pending = useRef<string | null>(null)
  const current = useRef<string | null>(null)
  const settings = useRef({ depth, multiPv })
  settings.current = { depth, multiPv }

  useEffect(() => {
    const worker = new Worker(ENGINE_URL)
    workerRef.current = worker

    const start = (target: string) => {
      current.current = target
      searching.current = true
      setState((s) => ({ ...s, thinking: true, lines: [], fen: target }))
      worker.postMessage(`setoption name MultiPV value ${settings.current.multiPv}`)
      worker.postMessage(`position fen ${target}`)
      worker.postMessage(`go depth ${settings.current.depth}`)
    }

    worker.onmessage = (e: MessageEvent<string>) => {
      const line = String(e.data)
      if (line === 'readyok') {
        // The position effect reacts to `ready` and starts the first search.
        setState((s) => ({ ...s, ready: true }))
        return
      }
      if (line.startsWith('bestmove')) {
        searching.current = false
        if (pending.current) {
          const next = pending.current
          pending.current = null
          start(next)
        } else {
          setState((s) => ({ ...s, thinking: false }))
        }
        return
      }
      if (line.startsWith('info') && line.includes(' pv ') && current.current && !pending.current) {
        const parsed = parseInfo(line, current.current)
        if (!parsed) return
        setState((s) => {
          const lines = s.lines.filter((l) => l.multipv !== parsed.multipv)
          lines.push(parsed)
          lines.sort((a, b) => a.multipv - b.multipv)
          return { ...s, lines }
        })
      }
    }

    worker.postMessage('uci')
    worker.postMessage('isready')
    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    const worker = workerRef.current
    if (!worker) return
    if (!enabled || !fen) {
      pending.current = null
      if (searching.current) worker.postMessage('stop')
      setState((s) => ({ ...s, lines: [], fen: null }))
      return
    }
    pending.current = fen
    if (searching.current) {
      worker.postMessage('stop')
    } else if (state.ready) {
      const next = pending.current
      pending.current = null
      current.current = next
      searching.current = true
      setState((s) => ({ ...s, thinking: true, lines: [], fen: next }))
      worker.postMessage(`setoption name MultiPV value ${multiPv}`)
      worker.postMessage(`position fen ${next}`)
      worker.postMessage(`go depth ${depth}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, enabled, depth, multiPv, state.ready])

  return state
}

function parseInfo(line: string, fen: string): EngineLine | null {
  const tokens = line.split(' ')
  const get = (key: string) => {
    const i = tokens.indexOf(key)
    return i >= 0 ? tokens[i + 1] : undefined
  }
  const depth = Number(get('depth'))
  const multipv = Number(get('multipv') ?? 1)
  const scoreIdx = tokens.indexOf('score')
  if (scoreIdx < 0) return null
  const kind = tokens[scoreIdx + 1]
  const value = Number(tokens[scoreIdx + 2])
  const pvIdx = tokens.indexOf('pv')
  const pv = tokens.slice(pvIdx + 1)
  // UCI scores are from the side to move; convert to White's point of view.
  const sign = fen.split(' ')[1] === 'b' ? -1 : 1
  return {
    multipv,
    depth,
    cp: kind === 'cp' ? value * sign : null,
    mate: kind === 'mate' ? value * sign : null,
    pv,
  }
}

export function formatScore(line: Pick<EngineLine, 'cp' | 'mate'>): string {
  if (line.mate !== null) return line.mate === 0 ? '#' : `#${line.mate > 0 ? '' : '-'}${Math.abs(line.mate)}`
  const v = (line.cp ?? 0) / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}`
}
