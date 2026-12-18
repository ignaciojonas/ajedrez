// Save / restore all training progress (everything under the "ajedrez." localStorage prefix) to a JSON file.

const PREFIX = 'ajedrez.'
const FORMAT = 'ajedrez-progreso'

type Backup = { format: typeof FORMAT; version: 1; exportedAt: string; data: Record<string, unknown> }

function ownKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(PREFIX)) keys.push(k)
  }
  return keys
}

export function exportProgress(): number {
  const data: Record<string, unknown> = {}
  for (const k of ownKeys()) {
    try {
      data[k] = JSON.parse(localStorage.getItem(k) ?? 'null')
    } catch {
      data[k] = localStorage.getItem(k)
    }
  }
  const backup: Backup = { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), data }
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ajedrez-progreso-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return Object.keys(data).length
}

/** Parses and checks a backup file; throws a Spanish error message if it isn't one of ours. */
export function parseBackup(text: string): Backup {
  let obj: unknown
  try {
    obj = JSON.parse(text)
  } catch {
    throw new Error('El archivo no es un JSON válido.')
  }
  const b = obj as Partial<Backup>
  if (!b || b.format !== FORMAT || typeof b.data !== 'object' || b.data === null) {
    throw new Error('Este archivo no es un respaldo de Mi Entrenador de Ajedrez.')
  }
  const keys = Object.keys(b.data)
  if (keys.some((k) => !k.startsWith(PREFIX))) throw new Error('El respaldo contiene datos desconocidos.')
  return b as Backup
}

/** Replaces all current progress with the backup's. */
export function restoreProgress(b: Backup) {
  for (const k of ownKeys()) localStorage.removeItem(k)
  for (const [k, v] of Object.entries(b.data)) {
    localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
  }
}
