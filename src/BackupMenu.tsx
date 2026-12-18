import { useRef, useState } from 'react'
import { exportProgress, parseBackup, restoreProgress } from './backup'

export default function BackupMenu() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)

  const onExport = () => {
    const n = exportProgress()
    setMsg(n ? { text: 'Archivo descargado.' } : { text: 'Todavía no hay progreso guardado; el archivo está vacío.' })
  }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const backup = parseBackup(await file.text())
      const date = new Date(backup.exportedAt).toLocaleString('es')
      const ok = window.confirm(
        `¿Reemplazar todo tu progreso actual con el respaldo del ${date}?\n\nLo que tengas ahora en este navegador se perderá.`,
      )
      if (!ok) return
      restoreProgress(backup)
      window.location.reload()
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true })
    }
  }

  return (
    <details className="backup" onToggle={() => setMsg(null)}>
      <summary>Progreso ▾</summary>
      <div className="backup-panel">
        <p>
          Tu progreso (puntaje, repertorios, partidas y errores) se guarda solo en este navegador. Guárdalo en un
          archivo para tener un respaldo o pasarlo a otro dispositivo.
        </p>
        <button onClick={onExport}>Exportar a archivo</button>
        <button onClick={() => fileRef.current?.click()}>Importar desde archivo…</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFile} />
        {msg && <div className={msg.error ? 'error' : 'backup-msg'}>{msg.text}</div>}
      </div>
    </details>
  )
}
