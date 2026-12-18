// Downloads the Lichess puzzle database (CC0) and builds public/puzzles.json:
// a balanced sample of well-rated puzzles across the whole rating range.
//
//   node scripts/build-puzzles.mjs            (needs `zstd` installed)
//
// CSV columns: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
import { createWriteStream, existsSync, mkdirSync, writeFileSync, statSync, renameSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const RAW_DIR = join(root, 'data-raw')
const RAW = join(RAW_DIR, 'lichess_db_puzzle.csv.zst')
const OUT = join(root, 'public', 'puzzles.json')
const URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst'

const BUCKET = 100 // rating width of each bucket
const PER_BUCKET = 1500 // puzzles kept per bucket
const MIN_RATING = 400
const MAX_RATING = 3000

async function download() {
  if (existsSync(RAW) && statSync(RAW).size > 0) {
    console.log('Ya descargado:', RAW)
    return
  }
  mkdirSync(RAW_DIR, { recursive: true })
  console.log('Descargando', URL)
  const res = await fetch(URL)
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  const total = Number(res.headers.get('content-length') ?? 0)
  let got = 0
  let lastPct = -1
  const body = Readable.fromWeb(res.body)
  body.on('data', (chunk) => {
    got += chunk.length
    const pct = total ? Math.floor((got / total) * 100) : 0
    if (pct % 10 === 0 && pct !== lastPct) {
      lastPct = pct
      console.log(`  ${pct}% (${(got / 1e6).toFixed(0)} MB)`)
    }
  })
  const tmp = RAW + '.part'
  await pipeline(body, createWriteStream(tmp))
  renameSync(tmp, RAW)
}

async function build() {
  const zstd = spawn('zstd', ['-dc', RAW], { stdio: ['ignore', 'pipe', 'inherit'] })
  const rl = createInterface({ input: zstd.stdout, crlfDelay: Infinity })
  const buckets = new Map() // bucket -> { seen, items }
  let total = 0
  let header = true
  for await (const line of rl) {
    if (header) {
      header = false
      continue
    }
    total++
    const c = line.split(',')
    const rating = Number(c[3])
    const deviation = Number(c[4])
    const popularity = Number(c[5])
    const plays = Number(c[6])
    if (rating < MIN_RATING || rating >= MAX_RATING) continue
    if (deviation > 90 || popularity < 85 || plays < 300) continue
    const b = Math.floor(rating / BUCKET)
    let bucket = buckets.get(b)
    if (!bucket) buckets.set(b, (bucket = { seen: 0, items: [] }))
    bucket.seen++
    const item = [c[0], c[1], c[2], rating, c[7], c[9] ?? '']
    // Reservoir sampling: uniform sample of each bucket over the whole file.
    if (bucket.items.length < PER_BUCKET) bucket.items.push(item)
    else {
      const j = Math.floor(Math.random() * bucket.seen)
      if (j < PER_BUCKET) bucket.items[j] = item
    }
    if (total % 1_000_000 === 0) console.log(`  leídos ${total / 1e6}M problemas…`)
  }
  const puzzles = [...buckets.keys()].sort((a, b) => a - b).flatMap((k) => buckets.get(k).items)
  puzzles.sort((a, b) => a[3] - b[3])
  writeFileSync(OUT, JSON.stringify(puzzles))
  console.log(`Total en la base: ${total}. Guardados: ${puzzles.length} en ${OUT} (${(statSync(OUT).size / 1e6).toFixed(1)} MB)`)
}

await download()
await build()
