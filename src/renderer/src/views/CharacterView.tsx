import { useCallback, useEffect, useState } from 'react'
import type { CharacterDetail } from '@shared/types'
import { nextDeliveryInstant } from '@shared/deliveryTime'
import { onAgentEvent } from '../bus'
import { renderMarkdown } from '../markdown'
import { daysUntil, describeInstant, formatDate, formatDateTime } from '../time'

interface Props {
  characterId: string
  onBack: () => void
}

type Tab = 'write' | 'replies' | 'sent'

export default function CharacterView({ characterId, onBack }: Props): React.JSX.Element {
  const [detail, setDetail] = useState<CharacterDetail | null>(null)
  const [tab, setTab] = useState<Tab>('write')
  const [draft, setDraft] = useState('')
  const [justSent, setJustSent] = useState(false)
  const [replying, setReplying] = useState(false)
  const [debugMode, setDebugMode] = useState(false)
  const [deliveryTimes, setDeliveryTimes] = useState<string[]>([])
  const [openLetterId, setOpenLetterId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const next = await window.kokoro.getCharacterDetail(characterId)
    setDetail(next)
    setReplying(next.replying)
  }, [characterId])

  useEffect(() => {
    void (async () => {
      const next = await window.kokoro.getCharacterDetail(characterId)
      setDetail(next)
      setReplying(next.replying)
      // 有新回信时默认停在回信页
      if (next.replies.some((reply) => reply.isNew)) setTab('replies')
      const settings = await window.kokoro.getSettings()
      setDebugMode(settings.debugMode)
      setDeliveryTimes(settings.deliveryTimes)
    })()
  }, [characterId])

  useEffect(() => {
    return onAgentEvent(({ scope, event }) => {
      if (scope !== `reply:${characterId}`) return
      if (event.kind === 'start') setReplying(true)
      if (event.kind === 'reply-created' || event.kind === 'done' || event.kind === 'error') {
        void refresh()
      }
      if (event.kind === 'done' || event.kind === 'error') setReplying(false)
    })
  }, [characterId, refresh])

  useEffect(() => {
    if (tab === 'replies' && detail?.replies.some((reply) => reply.isNew)) {
      void window.kokoro.markRepliesSeen(characterId)
    }
  }, [tab, detail, characterId])

  const send = async (): Promise<void> => {
    const content = draft.trim()
    if (!content) return
    await window.kokoro.sendLetter(characterId, content)
    setDraft('')
    setJustSent(true)
    void refresh()
  }

  if (!detail) {
    return <div className="view" />
  }

  const { meta } = detail
  const newReplies = detail.replies.filter((reply) => reply.isNew).length
  const nextDelivery =
    deliveryTimes.length > 0 ? describeInstant(nextDeliveryInstant(deliveryTimes)) : '明天'

  return (
    <div className="view character-view" style={{ ['--accent' as string]: meta.color }}>
      <header className="view-header">
        <button className="ghost-button" onClick={onBack}>
          ← 回去
        </button>
        <div className="view-header-title">
          <h2>{meta.name}</h2>
          <p>{meta.essence}</p>
        </div>
        {debugMode && (
          <button
            className="ghost-button debug-button"
            disabled={replying || detail.pendingCount === 0}
            onClick={() => void window.kokoro.runReply(characterId, true)}
            title="调试:立即送达并回信"
          >
            立即回信
          </button>
        )}
      </header>

      {replying && <div className="replying-banner">{meta.name} 正在读你的信,写着什么……</div>}

      <nav className="tabs">
        <button className={tab === 'write' ? 'tab active' : 'tab'} onClick={() => setTab('write')}>
          写信
        </button>
        <button
          className={tab === 'replies' ? 'tab active' : 'tab'}
          onClick={() => setTab('replies')}
        >
          回信
          {newReplies > 0 && <span className="badge">{newReplies}</span>}
        </button>
        <button className={tab === 'sent' ? 'tab active' : 'tab'} onClick={() => setTab('sent')}>
          寄出的信
        </button>
      </nav>

      {tab === 'write' && (
        <div className="compose-pane">
          {justSent ? (
            <div className="sent-ritual">
              <div className="sent-ritual-envelope" aria-hidden>
                ✉
              </div>
              <p>信寄出了。你没法再打开它了。</p>
              <p className="sent-ritual-sub">
                {nextDelivery},{meta.name} 会读到。
              </p>
              <button className="primary-button" onClick={() => setJustSent(false)}>
                好
              </button>
            </div>
          ) : (
            <>
              <textarea
                className="compose-textarea"
                placeholder={`写给 ${meta.name} 的信。\n\n写下的话寄出后就收不回,也看不到了——所以,想说什么就说什么。`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <div className="compose-footer">
                <span className="compose-hint">
                  {draft.trim() ? `${draft.trim().length} 字` : ''}
                </span>
                <button
                  className="primary-button"
                  disabled={!draft.trim()}
                  onClick={() => void send()}
                >
                  寄出
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'replies' && (
        <div className="list-pane">
          {detail.replies.length === 0 ? (
            <div className="empty-state">
              <p>还没有回信。</p>
              <p className="empty-state-sub">
                写下第一封信,{meta.name} 会在{nextDelivery}回给你。
              </p>
            </div>
          ) : (
            detail.replies.map((reply) => (
              <article key={reply.id} className={reply.isNew ? 'reply-card new' : 'reply-card'}>
                <header className="reply-card-header">
                  <span className="reply-card-seal" aria-hidden>
                    {meta.name.slice(0, 1)}
                  </span>
                  <span className="reply-card-date">{formatDateTime(reply.createdAt)}</span>
                  {reply.isNew && <span className="badge">新</span>}
                </header>
                <div
                  className="reply-card-body markdown"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(reply.content) }}
                />
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'sent' && (
        <div className="list-pane">
          {detail.letters.length === 0 ? (
            <div className="empty-state">
              <p>还没有寄出过信。</p>
            </div>
          ) : (
            detail.letters.map((letter) => (
              <article key={letter.id} className="letter-card">
                <header
                  className={letter.locked ? 'letter-card-header' : 'letter-card-header openable'}
                  onClick={() => {
                    if (!letter.locked) {
                      setOpenLetterId(openLetterId === letter.id ? null : letter.id)
                    }
                  }}
                >
                  <span className="letter-card-date">{formatDate(letter.writtenAt)}</span>
                  <span className="letter-card-meta">
                    {letter.excerptChars} 字 · {letter.replied ? '已回信' : '还没有回信'}
                  </span>
                  <span className="letter-card-lock">
                    {letter.locked
                      ? `封缄中 · ${daysUntil(letter.unlockAt)} 天后可以重读`
                      : openLetterId === letter.id
                        ? '收起'
                        : '可以重读了'}
                  </span>
                </header>
                {!letter.locked && openLetterId === letter.id && letter.content && (
                  <div className="letter-card-body">{letter.content}</div>
                )}
              </article>
            ))
          )}
        </div>
      )}
    </div>
  )
}
