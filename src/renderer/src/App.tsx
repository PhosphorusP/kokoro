import { useCallback, useEffect, useState } from 'react'
import type { CharacterMeta } from '@shared/types'
import { ensureAgentEventBridge, onAgentEvent } from './bus'
import HomeView from './views/HomeView'
import HakaseView from './views/HakaseView'
import CharacterView from './views/CharacterView'
import SettingsModal from './components/SettingsModal'

type View = { kind: 'home' } | { kind: 'hakase' } | { kind: 'character'; id: string }

export default function App(): React.JSX.Element {
  const [view, setView] = useState<View>({ kind: 'home' })
  const [characters, setCharacters] = useState<CharacterMeta[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)

  const refreshCharacters = useCallback(async () => {
    setCharacters(await window.kokoro.listCharacters())
  }, [])

  useEffect(() => {
    ensureAgentEventBridge()
    void (async () => {
      await refreshCharacters()
    })()
  }, [refreshCharacters])

  // 打开应用时,检查每个角色是否有隔夜待回的信
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const list = await window.kokoro.listCharacters()
      if (cancelled) return
      for (const character of list) {
        void window.kokoro.runReply(character.id, false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return onAgentEvent(({ event }) => {
      if (event.kind === 'character-created') {
        void refreshCharacters()
      }
    })
  }, [refreshCharacters])

  return (
    <div className="app">
      <div className="titlebar-drag" />
      {view.kind === 'home' && (
        <HomeView
          characters={characters}
          onOpenCharacter={(id) => setView({ kind: 'character', id })}
          onOpenHakase={() => setView({ kind: 'hakase' })}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {view.kind === 'hakase' && (
        <HakaseView
          onBack={() => setView({ kind: 'home' })}
          onOpenCharacter={(id) => setView({ kind: 'character', id })}
        />
      )}
      {view.kind === 'character' && (
        <CharacterView
          key={view.id}
          characterId={view.id}
          onBack={() => setView({ kind: 'home' })}
        />
      )}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
