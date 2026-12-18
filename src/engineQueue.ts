// A second Stockfish worker for batch analysis: evaluate(fen) -> Promise, one at a time.

export type Evaluation = {
  /** Centipawns from White's point of view; mates are mapped to +-(10000 - plies). */
  cp: number
  mate: number | null
  best: string | null
}

const ENGINE_URL = '/stockfish/stockfish-19-lite-single.js'

export class EngineQueue {
  private worker: Worker
  private ready: Promise<void>
  private chain: Promise<unknown> = Promise.resolve()
  private onLine: ((line: string) => void) | null = null

  constructor() {
    this.worker = new Worker(ENGINE_URL)
    this.worker.onmessage = (e: MessageEvent<string>) => this.onLine?.(String(e.data))
    this.ready = new Promise((resolve) => {
      this.onLine = (l) => {
        if (l === 'readyok') resolve()
      }
      this.worker.postMessage('uci')
      this.worker.postMessage('setoption name MultiPV value 1')
      this.worker.postMessage('isready')
    })
  }

  evaluate(fen: string, depth: number): Promise<Evaluation> {
    const run = async () => {
      await this.ready
      return new Promise<Evaluation>((resolve) => {
        const sign = fen.split(' ')[1] === 'b' ? -1 : 1
        let cp = 0
        let mate: number | null = null
        this.onLine = (line) => {
          if (line.startsWith('info') && line.includes(' score ')) {
            const t = line.split(' ')
            const i = t.indexOf('score')
            const v = Number(t[i + 2])
            if (t[i + 1] === 'cp') {
              cp = v * sign
              mate = null
            } else {
              mate = v * sign
              // mate 0 = side to move is checkmated.
              cp = v === 0 ? -sign * 10000 : Math.sign(v * sign) * (10000 - Math.abs(v))
            }
          } else if (line.startsWith('bestmove')) {
            const best = line.split(' ')[1]
            resolve({ cp, mate, best: best && best !== '(none)' ? best : null })
          }
        }
        this.worker.postMessage(`position fen ${fen}`)
        this.worker.postMessage(`go depth ${depth}`)
      })
    }
    const p = this.chain.then(run, run)
    this.chain = p
    return p
  }

  terminate() {
    this.worker.terminate()
  }
}
