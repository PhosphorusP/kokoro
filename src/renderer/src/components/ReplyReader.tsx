import { useEffect, useMemo, useRef, useState } from 'react'
import type { CharacterMeta, LetterView, ReplyView } from '@shared/types'
import { renderMarkdown } from '../markdown'
import { photoUrl } from '../photos'
import {
  cnCount,
  cnNumber,
  daysUntil,
  formatDate,
  formatDateTime,
  formatLetterDate,
  timeOfDayWord
} from '../time'

interface Props {
  meta: CharacterMeta
  /** 最新的在前 */
  replies: ReplyView[]
  letters: LetterView[]
  /** 用户拆开一封新回信时调用 */
  onOpened: () => void
}

export default function ReplyReader({
  meta,
  replies,
  letters,
  onOpened
}: Props): React.JSX.Element {
  const [index, setIndex] = useState(0)
  // 仍带着封蜡(未拆)的回信;只在本组件挂载时以 isNew 初始化,拆开后移除
  const [sealed, setSealed] = useState<Set<string>>(
    () => new Set(replies.filter((reply) => reply.isNew).map((reply) => reply.id))
  )
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [openLetterId, setOpenLetterId] = useState<string | null>(null)
  const knownIds = useRef(new Set(replies.map((reply) => reply.id)))

  // 阅读途中送达的新回信:加入封缄集合并翻到最新一封
  useEffect(() => {
    const fresh = replies.filter((reply) => !knownIds.current.has(reply.id))
    if (fresh.length === 0) return
    for (const reply of fresh) knownIds.current.add(reply.id)
    const freshNew = fresh.filter((reply) => reply.isNew).map((reply) => reply.id)
    if (freshNew.length > 0) {
      setSealed((prev) => new Set([...prev, ...freshNew]))
      setIndex(0)
      setOpenLetterId(null)
    }
  }, [replies])

  const letterById = useMemo(() => new Map(letters.map((letter) => [letter.id, letter])), [letters])

  const safeIndex = Math.min(index, replies.length - 1)
  const reply = replies[safeIndex]

  const goTo = (next: number): void => {
    if (next < 0 || next > replies.length - 1) return
    setIndex(next)
    setOpenLetterId(null)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowLeft') goTo(safeIndex + 1)
      if (event.key === 'ArrowRight') goTo(safeIndex - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const unseal = (id: string): void => {
    if (openingId) return
    setOpeningId(id)
    onOpened()
    window.setTimeout(() => {
      setSealed((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      setOpeningId(null)
    }, 750)
  }

  const covered = reply.covers
    .map((letterId) => letterById.get(letterId))
    .filter((letter): letter is LetterView => Boolean(letter))
  const openLetter = covered.find((letter) => letter.id === openLetterId)

  return (
    <div className="reply-reader">
      {replies.length > 1 && (
        <nav className="reply-nav">
          <button
            className="reply-nav-button"
            disabled={safeIndex >= replies.length - 1}
            onClick={() => goTo(safeIndex + 1)}
          >
            ‹ 更早
          </button>
          <span className="reply-nav-pos">
            第{cnNumber(replies.length - safeIndex)}封 · 共{cnCount(replies.length)}封
          </span>
          <button
            className="reply-nav-button"
            disabled={safeIndex <= 0}
            onClick={() => goTo(safeIndex - 1)}
          >
            更近 ›
          </button>
        </nav>
      )}

      <div className="reply-scroll">
        {sealed.has(reply.id) ? (
          <button
            key={reply.id}
            className={openingId === reply.id ? 'reply-envelope opening' : 'reply-envelope'}
            onClick={() => unseal(reply.id)}
          >
            <span className="reply-envelope-flap" aria-hidden />
            <span className="reply-envelope-seal" aria-hidden>
              {meta.name.slice(0, 1)}
            </span>
            <span className="reply-envelope-title">{meta.name} 的回信,到了。</span>
            <span className="reply-envelope-hint">轻触,拆开封蜡</span>
          </button>
        ) : (
          <>
            <article key={reply.id} className="reply-sheet">
              <header className="reply-sheet-head">
                <span className="reply-sheet-seal" aria-hidden>
                  {meta.name.slice(0, 1)}
                </span>
                <time className="reply-sheet-date">
                  {formatLetterDate(reply.createdAt)} · {timeOfDayWord(reply.createdAt)}
                </time>
              </header>
              <div
                className="reply-sheet-body markdown"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(reply.content) }}
              />
            </article>

            {covered.length > 0 && (
              <aside className="reply-covers">
                <p className="reply-covers-caption">
                  回的是你寄出的
                  {covered.length > 1 ? `这${cnCount(covered.length)}封信` : '这封信'}
                </p>
                <div className="reply-covers-row">
                  {covered.map((letter) => {
                    const active = openLetterId === letter.id
                    const chipClass = letter.locked
                      ? 'cover-chip locked'
                      : active
                        ? 'cover-chip openable active'
                        : 'cover-chip openable'
                    return (
                      <button
                        key={letter.id}
                        className={chipClass}
                        disabled={letter.locked}
                        onClick={() => setOpenLetterId(active ? null : letter.id)}
                        title={
                          letter.locked
                            ? `封缄至 ${formatDate(letter.unlockAt)}`
                            : active
                              ? '收起'
                              : '重读这封信'
                        }
                      >
                        <span className="cover-chip-seal" aria-hidden />
                        <span className="cover-chip-date">{formatDate(letter.writtenAt)}</span>
                        <span className="cover-chip-state">
                          {letter.locked
                            ? `封缄中 · ${daysUntil(letter.unlockAt)} 天后解封`
                            : [
                                letter.excerptChars > 0 ? `${letter.excerptChars} 字` : '',
                                letter.imageCount > 0 ? `${letter.imageCount} 张照片` : '',
                                active ? '收起' : '可重读'
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {openLetter && !openLetter.locked && (
                  <div className="reply-covers-letter">
                    <div className="reply-covers-letter-caption">
                      你在 {formatDateTime(openLetter.writtenAt)} 写下的
                    </div>
                    <div className="reply-covers-letter-body">{openLetter.content}</div>
                    {openLetter.images && openLetter.images.length > 0 && (
                      <div className="letter-photos">
                        {openLetter.images.map((fileName) => (
                          <img
                            key={fileName}
                            className="letter-photo"
                            src={photoUrl(meta.id, fileName)}
                            alt=""
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </aside>
            )}
          </>
        )}
      </div>
    </div>
  )
}
