import type { CharacterMeta } from '@shared/types'
import { formatDate } from '../time'

interface Props {
  characters: CharacterMeta[]
  onOpenCharacter: (id: string) => void
  onOpenHakase: () => void
  onOpenSettings: () => void
}

export default function HomeView({
  characters,
  onOpenCharacter,
  onOpenHakase,
  onOpenSettings
}: Props): React.JSX.Element {
  return (
    <div className="view home-view">
      <header className="home-header">
        <div>
          <h1 className="home-title">Kokoro</h1>
          <p className="home-subtitle">写下的信无法收回,但总有一颗心在读。</p>
        </div>
        <button className="ghost-button" onClick={onOpenSettings} title="设置">
          设置
        </button>
      </header>

      <div className="character-grid">
        {characters.map((character) => (
          <button
            key={character.id}
            className="character-card"
            style={{ ['--accent' as string]: character.color }}
            onClick={() => onOpenCharacter(character.id)}
          >
            <span className="character-card-seal" aria-hidden>
              {character.name.slice(0, 1)}
            </span>
            <span className="character-card-name">{character.name}</span>
            <span className="character-card-essence">{character.essence}</span>
            <span className="character-card-date">
              来到这里 · {formatDate(character.createdAt)}
            </span>
          </button>
        ))}

        <button className="character-card new-character-card" onClick={onOpenHakase}>
          <span className="new-character-plus" aria-hidden>
            +
          </span>
          <span className="character-card-name">找博士</span>
          <span className="character-card-essence">
            {characters.length === 0
              ? '这里还没有任何一颗心。去找博士,创造第一颗。'
              : '再创造一颗新的心'}
          </span>
        </button>
      </div>
    </div>
  )
}
