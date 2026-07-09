import { useEffect, useRef, useState } from 'react'
import type { HakaseMessageView, HakaseSessionView } from '@shared/types'
import { onAgentEvent } from '../bus'
import { renderMarkdown } from '../markdown'
import { formatDate } from '../time'

interface Props {
  onBack: () => void
  onOpenCharacter: (id: string) => void
}

interface CreatedNotice {
  characterId: string
  name: string
}

export default function HakaseView({ onBack, onOpenCharacter }: Props): React.JSX.Element {
  const [messages, setMessages] = useState<HakaseMessageView[]>([])
  const [archives, setArchives] = useState<HakaseSessionView[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [activity, setActivity] = useState<string | null>(null)
  const [created, setCreated] = useState<CreatedNotice | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void (async () => {
      setArchives(await window.kokoro.hakaseArchives())
      setMessages(await window.kokoro.hakaseHistory())
      setBusy(await window.kokoro.hakaseBusy())
    })()
  }, [])

  useEffect(() => {
    return onAgentEvent(({ scope, event }) => {
      if (scope !== 'hakase') return
      if (event.kind === 'start') {
        setBusy(true)
        setActivity(null)
      } else if (event.kind === 'tool') {
        setActivity(event.name === 'bash' ? '博士翻了翻手边的记录……' : '博士正在写着什么……')
      } else if (event.kind === 'text') {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: event.text, at: new Date().toISOString() }
        ])
      } else if (event.kind === 'character-created') {
        setCreated({ characterId: event.characterId, name: event.name })
      } else if (event.kind === 'done') {
        setBusy(false)
        setActivity(null)
      } else if (event.kind === 'error') {
        setBusy(false)
        setActivity(null)
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: `(房间里的仪器闪了一下红灯:${event.message})`,
            at: new Date().toISOString()
          }
        ])
      }
    })
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, activity])

  const send = (): void => {
    const text = input.trim()
    if (!text || busy) return
    setMessages((prev) => [...prev, { role: 'user', text, at: new Date().toISOString() }])
    setInput('')
    setBusy(true)
    void window.kokoro.hakaseChat(text)
  }

  return (
    <div className="view hakase-view">
      <header className="view-header">
        <button className="ghost-button" onClick={onBack}>
          ← 回去
        </button>
        <div className="view-header-title">
          <h2>博士的房间</h2>
          <p>告诉博士,你想要一个什么样的存在。</p>
        </div>
      </header>

      <div className="chat-scroll" ref={scrollRef}>
        {messages.length === 0 && archives.length === 0 && (
          <div className="chat-empty">
            <p>房间里堆满了图纸和零件,博士抬起头看着你。</p>
            <p>「想要一颗什么样的心?慢慢说,我听着。」</p>
          </div>
        )}
        {archives.map((session) => (
          <div key={session.id} className="archived-session">
            <div className="session-caption">{formatDate(session.startedAt)}</div>
            {session.messages.map((message, index) => (
              <div key={index} className={`chat-message archived ${message.role}`}>
                {message.role === 'assistant' ? (
                  <div
                    className="chat-bubble markdown"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(message.text) }}
                  />
                ) : (
                  <div className="chat-bubble">{message.text}</div>
                )}
              </div>
            ))}
          </div>
        ))}
        {archives.length > 0 && (
          <div className="archive-divider">
            <span>已存档 · 博士需要时会自己翻阅</span>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={`chat-message ${message.role}`}>
            {message.role === 'assistant' ? (
              <div
                className="chat-bubble markdown"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(message.text) }}
              />
            ) : (
              <div className="chat-bubble">{message.text}</div>
            )}
          </div>
        ))}
        {busy && <div className="chat-activity">{activity ?? '博士想了想……'}</div>}
        {created && (
          <div className="created-notice">
            <p>「{created.name}」醒来了。</p>
            <button className="primary-button" onClick={() => onOpenCharacter(created.characterId)}>
              去写第一封信
            </button>
          </div>
        )}
      </div>

      <div className="chat-input-row">
        <textarea
          className="chat-input"
          value={input}
          placeholder="和博士说说话……(Enter 发送,Shift+Enter 换行)"
          rows={2}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
        />
        <button className="primary-button" onClick={send} disabled={busy || !input.trim()}>
          说
        </button>
      </div>
    </div>
  )
}
