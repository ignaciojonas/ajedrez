import { useEffect, useState } from 'react'
import Analysis, { type AnalysisRequest } from './Analysis'
import BackupMenu from './BackupMenu'
import Games from './Games'
import Help, { TIPS, type TabId } from './Help'
import Openings from './Openings'
import Puzzles from './Puzzles'
import { applyTheme, loadUi, saveUi, type Theme, type UiPrefs } from './uiStore'
import './App.css'

type Tab = TabId | 'help'

const TABS: { id: Tab; label: string }[] = [
  { id: 'puzzles', label: 'Problemas' },
  { id: 'openings', label: 'Aperturas' },
  { id: 'games', label: 'Mis partidas' },
  { id: 'analysis', label: 'Análisis' },
  { id: 'help', label: 'Ayuda' },
]

function systemIsDark() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export default function App() {
  const [tab, setTab] = useState<Tab>('puzzles')
  const [request, setRequest] = useState<AnalysisRequest | null>(null)
  const [gamesVersion, setGamesVersion] = useState(0)
  const [practiceMine, setPracticeMine] = useState(0)
  const [ui, setUi] = useState<UiPrefs>(loadUi)
  // Start each tab on a random tip so returning users see something new.
  const [tipIdx, setTipIdx] = useState(() => Math.floor(Math.random() * 100))

  const updateUi = (patch: Partial<UiPrefs>) =>
    setUi((prev) => {
      const next = { ...prev, ...patch }
      saveUi(next)
      return next
    })

  useEffect(() => applyTheme(ui.theme), [ui.theme])

  const isDark = ui.theme === 'dark' || (ui.theme === 'auto' && systemIsDark())
  const setTheme = (t: Theme) => updateUi({ theme: t })

  const analyze = (r: Omit<AnalysisRequest, 'seq'>) => {
    setRequest((prev) => ({ ...r, seq: (prev?.seq ?? 0) + 1 }))
    setTab('analysis')
  }

  const go = (t: Tab) => {
    setTab(t)
    window.scrollTo({ top: 0 })
  }

  const tips = tab === 'help' ? [] : TIPS[tab]
  const tip = tips.length ? tips[tipIdx % tips.length] : null

  return (
    <div className="app">
      <header className="top">
        <h1>♞ Mi Entrenador de Ajedrez</h1>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => go(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <button
          className="theme-toggle"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo nocturno'}
          aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo nocturno'}
        >
          {isDark ? '☀️' : '🌙'}
        </button>
        <BackupMenu />
      </header>

      {!ui.welcomed && (
        <div className="welcome card">
          <div>
            <strong>¡Bienvenido!</strong> Si es tu primera vez, la pestaña <b>Ayuda</b> explica cada sección y propone un
            plan de 20 minutos al día.
          </div>
          <div className="row-buttons">
            <button
              className="primary"
              onClick={() => {
                updateUi({ welcomed: true })
                go('help')
              }}
            >
              Ver la ayuda
            </button>
            <button onClick={() => updateUi({ welcomed: true })}>Cerrar</button>
          </div>
        </div>
      )}

      {tip && !ui.tipsHidden && (
        <div className="tip" role="note">
          <span className="tip-text">
            💡 <b>Consejo:</b> {tip}
          </span>
          <span className="tip-actions">
            <button className="link" onClick={() => setTipIdx((i) => i + 1)}>
              Otro consejo
            </button>
            <button className="link" onClick={() => updateUi({ tipsHidden: true })} title="Puedes volver a mostrarlos en Ayuda">
              Ocultar consejos
            </button>
          </span>
        </div>
      )}

      {/* All tabs stay mounted so each keeps its state (and a running analysis) when switching. */}
      <div hidden={tab !== 'puzzles'}>
        <Puzzles active={tab === 'puzzles'} onAnalyze={analyze} gamesVersion={gamesVersion} practiceMine={practiceMine} />
      </div>
      <div hidden={tab !== 'openings'}>
        <Openings active={tab === 'openings'} />
      </div>
      <div hidden={tab !== 'games'}>
        <Games
          onAnalyze={analyze}
          onChange={() => setGamesVersion((v) => v + 1)}
          onPractice={() => {
            setPracticeMine((v) => v + 1)
            go('puzzles')
          }}
        />
      </div>
      <div hidden={tab !== 'analysis'}>
        <Analysis request={request} active={tab === 'analysis'} />
      </div>
      <div hidden={tab !== 'help'}>
        <Help
          theme={ui.theme}
          onTheme={setTheme}
          tipsHidden={ui.tipsHidden}
          onShowTips={() => updateUi({ tipsHidden: false })}
          onGo={go}
        />
      </div>

      <footer className="credits">
        Idea de <b>Leandro Casella</b> · Prueba de concepto surgida de una charla ·{' '}
        <a href="https://github.com/ignaciojonas/ajedrez" target="_blank" rel="noreferrer">
          Código en GitHub
        </a>
      </footer>
    </div>
  )
}
