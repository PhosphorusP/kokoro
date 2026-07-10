import { useEffect, useState } from 'react'
import type { AppSettings } from '@shared/types'
import { normalizeDeliveryTimes } from '@shared/deliveryTime'

interface Props {
  onClose: () => void
}

export default function SettingsModal({ onClose }: Props): React.JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    void window.kokoro.getSettings().then(setSettings)
  }, [])

  if (!settings) return <div className="modal-backdrop" onClick={onClose} />

  const update = (patch: Partial<AppSettings>): void => {
    setSettings({ ...settings, ...patch })
    setSaved(false)
  }

  const save = async (): Promise<void> => {
    const saved = await window.kokoro.saveSettings({
      ...settings,
      deliveryTimes: normalizeDeliveryTimes(settings.deliveryTimes)
    })
    setSettings(saved)
    setSaved(true)
  }

  const updateDeliveryTime = (index: number, value: string): void => {
    const times = [...settings.deliveryTimes]
    times[index] = value
    update({ deliveryTimes: times })
  }

  const removeDeliveryTime = (index: number): void => {
    update({ deliveryTimes: settings.deliveryTimes.filter((_, i) => i !== index) })
  }

  const addDeliveryTime = (): void => {
    update({ deliveryTimes: [...settings.deliveryTimes, '21:00'] })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h3>设置</h3>

        <label className="field">
          <span>API Endpoint</span>
          <input
            value={settings.llm.endpoint}
            onChange={(event) => update({ llm: { ...settings.llm, endpoint: event.target.value } })}
          />
        </label>
        <label className="field">
          <span>API Key</span>
          <input
            type="password"
            value={settings.llm.apiKey}
            onChange={(event) => update({ llm: { ...settings.llm, apiKey: event.target.value } })}
          />
        </label>
        <label className="field">
          <span>模型(写回信的心)</span>
          <input
            value={settings.llm.model}
            onChange={(event) => update({ llm: { ...settings.llm, model: event.target.value } })}
          />
        </label>
        <label className="field">
          <span>多模态模型(替角色看信里的照片,需支持图片输入)</span>
          <input
            value={settings.llm.visionModel}
            onChange={(event) =>
              update({ llm: { ...settings.llm, visionModel: event.target.value } })
            }
          />
        </label>
        <div className="field">
          <span>回信送达时间(信写完后,在下一个时间点送达)</span>
          <div className="delivery-times">
            {settings.deliveryTimes.map((time, index) => (
              <div className="delivery-time-row" key={index}>
                <input
                  type="time"
                  value={time}
                  onChange={(event) => updateDeliveryTime(index, event.target.value)}
                />
                {settings.deliveryTimes.length > 1 && (
                  <button
                    type="button"
                    className="ghost-button delivery-time-remove"
                    onClick={() => removeDeliveryTime(index)}
                    title="删除这个时间点"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {settings.deliveryTimes.length < 4 && (
              <button type="button" className="ghost-button" onClick={addDeliveryTime}>
                + 添加时间点
              </button>
            )}
          </div>
        </div>

        <label className="field">
          <span>信的封缄期(寄出后几天可以重读)</span>
          <input
            type="number"
            min={0}
            max={365}
            value={settings.letterCooldownDays}
            onChange={(event) =>
              update({ letterCooldownDays: Math.max(0, Number(event.target.value) || 0) })
            }
          />
        </label>
        <label className="field checkbox-field">
          <input
            type="checkbox"
            checked={settings.debugMode}
            onChange={(event) => update({ debugMode: event.target.checked })}
          />
          <span>调试模式(信立即送达,角色页出现「立即回信」按钮)</span>
        </label>

        <div className="modal-footer">
          <span className="save-hint">{saved ? '已保存' : ''}</span>
          <button className="ghost-button" onClick={onClose}>
            关闭
          </button>
          <button className="primary-button" onClick={() => void save()}>
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
