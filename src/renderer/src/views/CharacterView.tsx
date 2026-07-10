import { useCallback, useEffect, useRef, useState } from 'react'
import type { CharacterDetail, LetterView, StagePhotosResult } from '@shared/types'
import { nextDeliveryInstant } from '@shared/deliveryTime'
import { onAgentEvent } from '../bus'
import ReplyReader from '../components/ReplyReader'
import { photoUrl } from '../photos'
import {
  cnCount,
  daysUntil,
  describeInstant,
  describeLetterDay,
  formatTime,
  localDateKey,
  timeOfDayWord
} from '../time'

interface Props {
  characterId: string
  onBack: () => void
}

type Tab = 'write' | 'replies' | 'sent'

const MAX_PHOTOS = 6

/** 拍立得的随手摆放角度,按顺序错落 */
const PHOTO_TILTS = ['-2.2deg', '1.6deg', '-1.1deg', '2.3deg', '-1.7deg', '1.2deg']

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true
  return /\.(heic|heif|jpe?g|png|gif|webp|tiff?|bmp)$/i.test(file.name)
}

function groupLettersByDay(letters: LetterView[]): Array<{
  key: string
  label: string
  letters: LetterView[]
}> {
  const groups: Array<{ key: string; label: string; letters: LetterView[] }> = []

  for (const letter of letters) {
    const key = localDateKey(letter.writtenAt)
    const current = groups.at(-1)
    if (current?.key === key) {
      current.letters.push(letter)
    } else {
      groups.push({
        key,
        label: describeLetterDay(letter.writtenAt),
        letters: [letter]
      })
    }
  }

  return groups
}

export default function CharacterView({ characterId, onBack }: Props): React.JSX.Element {
  const [detail, setDetail] = useState<CharacterDetail | null>(null)
  const [tab, setTab] = useState<Tab>('write')
  const [draft, setDraft] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [stagingCount, setStagingCount] = useState(0)
  const [photoHint, setPhotoHint] = useState('')
  const [dragDepth, setDragDepth] = useState(0)
  const [justSent, setJustSent] = useState(false)
  const [sentPhotoCount, setSentPhotoCount] = useState(0)
  const [replying, setReplying] = useState(false)
  const [debugMode, setDebugMode] = useState(false)
  const [deliveryTimes, setDeliveryTimes] = useState<string[]>([])
  const [cooldownDays, setCooldownDays] = useState(0)
  const [openLetterId, setOpenLetterId] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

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
      setCooldownDays(settings.letterCooldownDays)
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

  // 拆开一封新回信时才算"读过"
  const markSeen = useCallback(async () => {
    await window.kokoro.markRepliesSeen(characterId)
    void refresh()
  }, [characterId, refresh])

  // photosRef 与 photos 同步:并发收照片时用 ref 判断还剩几个位置
  const photosRef = useRef<string[]>([])
  const syncPhotos = useCallback((next: string[]): void => {
    photosRef.current = next
    setPhotos(next)
  }, [])

  /** 收下一批处理好的照片;超出上限或读不了的退回 */
  const receivePhotos = useCallback(
    async (staging: Promise<StagePhotosResult>): Promise<void> => {
      setStagingCount((count) => count + 1)
      setPhotoHint('')
      try {
        const { staged, failed } = await staging
        const room = Math.max(0, MAX_PHOTOS - photosRef.current.length)
        const kept = staged.slice(0, room)
        for (const extra of staged.slice(room)) {
          void window.kokoro.discardPhoto(characterId, extra.fileName)
        }
        syncPhotos([...photosRef.current, ...kept.map((photo) => photo.fileName)])
        if (failed > 0) {
          setPhotoHint(`有 ${failed} 张没能放进去(不是能读的图片)`)
        } else if (staged.length > room) {
          setPhotoHint(`一封信最多夹${cnCount(MAX_PHOTOS)}张照片`)
        }
      } finally {
        setStagingCount((count) => count - 1)
      }
    },
    [characterId, syncPhotos]
  )

  const removePhoto = (fileName: string): void => {
    syncPhotos(photosRef.current.filter((name) => name !== fileName))
    setPhotoHint('')
    void window.kokoro.discardPhoto(characterId, fileName)
  }

  const onDrop = (event: React.DragEvent): void => {
    event.preventDefault()
    setDragDepth(0)
    const files = Array.from(event.dataTransfer.files).filter(isImageFile)
    if (files.length === 0) return
    void receivePhotos(window.kokoro.stagePhotoFiles(characterId, files))
  }

  const onPaste = (event: React.ClipboardEvent): void => {
    const files = Array.from(event.clipboardData.files).filter(isImageFile)
    if (files.length === 0) return
    event.preventDefault()
    // 粘贴的图片(截图等)不一定有磁盘路径,统一按数据读
    for (const file of files) {
      void receivePhotos(
        file.arrayBuffer().then((data) => window.kokoro.stagePhotoBuffer(characterId, data))
      )
    }
  }

  const send = async (): Promise<void> => {
    const content = draft.trim()
    if (!content && photos.length === 0) return
    await window.kokoro.sendLetter(characterId, content, photos)
    setSentPhotoCount(photos.length)
    setDraft('')
    syncPhotos([])
    setPhotoHint('')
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
  const letterGroups = groupLettersByDay(detail.letters)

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
        <div
          className={dragDepth > 0 ? 'compose-pane drag-over' : 'compose-pane'}
          onDragEnter={(event) => {
            if (justSent || !event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            setDragDepth((depth) => depth + 1)
          }}
          onDragOver={(event) => {
            if (justSent || !event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
          }}
          onDragLeave={() => setDragDepth((depth) => Math.max(0, depth - 1))}
          onDrop={onDrop}
        >
          {justSent ? (
            <div className="sent-ritual">
              <div className="sent-ritual-envelope" aria-hidden>
                ✉
              </div>
              <p>
                {sentPhotoCount > 0
                  ? `信和${cnCount(sentPhotoCount)}张照片一起寄出了。`
                  : '信寄出了。'}
                {cooldownDays > 0 && `封缄 ${cooldownDays} 天,到时候可以回来重读。`}
              </p>
              <p className="sent-ritual-sub">
                {nextDelivery},{meta.name} 会读到。
              </p>
              <button className="primary-button" onClick={() => setJustSent(false)}>
                好
              </button>
            </div>
          ) : (
            <>
              <div className="compose-scroll">
                <div
                  className="compose-sheet"
                  onClick={(event) => {
                    if (event.target === event.currentTarget) textareaRef.current?.focus()
                  }}
                >
                  <textarea
                    ref={textareaRef}
                    className="compose-textarea"
                    placeholder={`写给 ${meta.name} 的信。\n\n写下的话寄出就收不回、改不了${cooldownDays > 0 ? `,${cooldownDays} 天内自己也读不到` : ''}——所以,想说什么就说什么。\n照片可以直接拖进来,或从下面夹进信里。`}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onPaste={onPaste}
                  />
                  {(photos.length > 0 || stagingCount > 0) && (
                    <div className="compose-photos">
                      {photos.map((fileName, index) => (
                        <figure
                          key={fileName}
                          className="compose-photo"
                          style={{ ['--tilt' as string]: PHOTO_TILTS[index % PHOTO_TILTS.length] }}
                        >
                          <img src={photoUrl(characterId, fileName)} alt="" draggable={false} />
                          <button
                            className="compose-photo-remove"
                            title="从信里抽出来"
                            onClick={() => removePhoto(fileName)}
                          >
                            ×
                          </button>
                        </figure>
                      ))}
                      {stagingCount > 0 && (
                        <div className="compose-photo compose-photo-pending" aria-hidden>
                          <span>正在放进来…</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="compose-footer">
                <button
                  className="ghost-button compose-attach"
                  disabled={photos.length >= MAX_PHOTOS || stagingCount > 0}
                  onClick={() => void receivePhotos(window.kokoro.pickPhotos(characterId))}
                >
                  夹进照片
                </button>
                <span className="compose-hint">
                  {photoHint ||
                    [
                      draft.trim() ? `${draft.trim().length} 字` : '',
                      photos.length > 0 ? `${cnCount(photos.length)}张照片` : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                </span>
                <button
                  className="primary-button"
                  disabled={!draft.trim() && photos.length === 0}
                  onClick={() => void send()}
                >
                  寄出
                </button>
              </div>
              {dragDepth > 0 && (
                <div className="compose-drop-veil" aria-hidden>
                  <span>松手,把照片放进信里</span>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'replies' &&
        (detail.replies.length === 0 ? (
          <div className="list-pane">
            <div className="empty-state">
              <p>还没有回信。</p>
              <p className="empty-state-sub">
                写下第一封信,{meta.name} 会在{nextDelivery}回给你。
              </p>
            </div>
          </div>
        ) : (
          <ReplyReader
            meta={meta}
            replies={detail.replies}
            letters={detail.letters}
            onOpened={() => void markSeen()}
          />
        ))}

      {tab === 'sent' && (
        <div className="list-pane">
          {detail.letters.length === 0 ? (
            <div className="empty-state">
              <p>还没有寄出过信。</p>
            </div>
          ) : (
            letterGroups.map((group) => (
              <section key={group.key} className="letter-group">
                <header className="letter-group-header">
                  <h3>{group.label}</h3>
                  <span>共{cnCount(group.letters.length)}封</span>
                </header>
                <div className="letter-group-list">
                  {group.letters.map((letter) => (
                    <article key={letter.id} className="letter-card">
                      <header
                        className={
                          letter.locked ? 'letter-card-header' : 'letter-card-header openable'
                        }
                        onClick={() => {
                          if (!letter.locked) {
                            setOpenLetterId(openLetterId === letter.id ? null : letter.id)
                          }
                        }}
                      >
                        <span className="letter-card-date">
                          {timeOfDayWord(letter.writtenAt)} {formatTime(letter.writtenAt)}
                        </span>
                        <span className="letter-card-meta">
                          {[
                            letter.excerptChars > 0 ? `${letter.excerptChars} 字` : '',
                            letter.imageCount > 0 ? `${cnCount(letter.imageCount)}张照片` : '',
                            letter.replied ? '已回信' : '还没有回信'
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <span className="letter-card-lock">
                          {letter.locked
                            ? `封缄中 · ${daysUntil(letter.unlockAt)} 天后可以重读`
                            : openLetterId === letter.id
                              ? '收起'
                              : '可以重读了'}
                        </span>
                      </header>
                      {!letter.locked && openLetterId === letter.id && (
                        <div className="letter-card-body">
                          {letter.content}
                          {letter.images && letter.images.length > 0 && (
                            <div className="letter-photos">
                              {letter.images.map((fileName) => (
                                <img
                                  key={fileName}
                                  className="letter-photo"
                                  src={photoUrl(characterId, fileName)}
                                  alt=""
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  )
}
