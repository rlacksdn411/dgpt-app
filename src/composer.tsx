import { T, locale } from './i18n'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  ArrowUp,
  Lightbulb,
  Check,
  ChevronDown,
  Camera,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Mic,
  Pencil,
  Plus,
  Square,
  X,
} from 'lucide-react'
import { native, type Effort, type Picture } from './gateway'

import { overlay } from './dialogs'
import { Cards } from './chips'
import { accept, maxFiles, type Attachment } from './attachments'
export type { Attachment }

const efforts: Effort[] = ['low', 'medium', 'high']
type Recorder = {
  lang: string
  onresult: (event: { results: { transcript: string }[][] }) => void
  onerror: () => void
  onend: () => void
  start: () => void
  abort: () => void
}
export function Composer({
  draft,
  edit,
  input,
  effort,
  changeEffort,
  submit,
  busy,
  stop,
  files,
  attach,
  add,
  reading,
  editing,
  cancelEdit,
  toast,
  preview,
}: {
  draft: string
  edit: (s: string) => void
  input: RefObject<HTMLTextAreaElement | null>
  effort?: Effort
  changeEffort: (e: Effort) => void
  submit: () => void
  busy: boolean
  stop: () => void
  files: Attachment[]
  attach: (f: Attachment[]) => void
  add: (picked: File[]) => void
  reading: boolean
  editing: boolean
  cancelEdit: () => void
  toast: (msg: string) => void
  preview?: (pic: Picture) => void
}) {
  const [menu, toggle] = useState(false)
  const [attachMenu, toggleAttach] = useState(false)
  const [listening, listen] = useState(false)
  const speech = useRef<Recorder | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const photos = useRef<HTMLInputElement>(null)
  const documents = useRef<HTMLInputElement>(null)
  const attachRoot = useRef<HTMLDivElement>(null)
  const menuRoot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu && !attachMenu) return
    const close = () => {
      toggle(false)
      toggleAttach(false)
    }
    overlay.close = close
    return () => {
      if (overlay.close === close) overlay.close = null
    }
  }, [menu, attachMenu])
  const latest = useRef(draft)
  latest.current = draft
  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    if (!draft) {
      el.style.height = ''
      return
    }
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [draft, input])
  useEffect(() => {
    const outside = (e: Event) => {
      if (!menuRoot.current?.contains(e.target as Node)) toggle(false)
      if (!attachRoot.current?.contains(e.target as Node)) toggleAttach(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        toggle(false)
        toggleAttach(false)
      }
    }
    // Android's speech screen hands the words back here.
    window.dgptVoice = (text) => {
      listen(false)
      if (text === null) toast(T.voiceUnavailable)
      else if (text) {
        edit((latest.current ? latest.current + ' ' : '') + text)
        input.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      speech.current?.abort()
      window.dgptVoice = undefined
    }
  }, [])
  const voice = () => {
    if (native?.listen) {
      listen(true)
      native.listen()
      return
    }
    if (listening) {
      speech.current?.abort()
      return
    }
    const browser = window as Window & {
      SpeechRecognition?: new () => Recorder
      webkitSpeechRecognition?: new () => Recorder
    }
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Speech) {
      toast(T.browserVoice)
      return
    }
    const mic = new Speech()
    speech.current = mic
    mic.lang = locale()
    mic.onresult = (event) => {
      edit((latest.current ? latest.current + ' ' : '') + event.results[0][0].transcript)
      input.current?.focus()
    }
    mic.onerror = () => {
      toast(T.voiceFailed)
      listen(false)
    }
    mic.onend = () => listen(false)
    try {
      mic.start()
      listen(true)
    } catch {
      mic.onerror()
    }
  }
  return (
    <div className="composer">
      {editing && (
        <div className="editing-bar">
          <Pencil size={15} />
          {T.editing}
          <button className="icon" onClick={cancelEdit} aria-label={T.cancelEdit}>
            <X size={16} />
          </button>
        </div>
      )}
      {!!files.length && (
        <Cards items={files} remove={(i) => attach(files.filter((_, j) => j !== i))} preview={preview} />
      )}
      <textarea
        aria-label={T.message}
        ref={input}
        rows={1}
        value={draft}
        placeholder={listening ? T.listening : T.placeholder}
        onChange={(e) => edit(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === 'Enter' &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            e.keyCode !== 229 &&
            !matchMedia('(pointer: coarse)').matches
          ) {
            e.preventDefault()
            if (!busy && !reading) submit()
          }
        }}
      />
      <div className="tools">
        {(
          [
            [camera, 'image/*', false, 'camera'],
            [photos, 'image/*', true, 'photos'],
            [documents, accept, true, 'files'],
          ] as const
        ).map(([ref, types, many, kind]) => (
          <input
            key={kind}
            data-kind={kind}
            hidden
            type="file"
            accept={types}
            ref={ref}
            multiple={many}
            {...(ref === camera ? { capture: 'environment' } : {})}
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])]
              e.target.value = ''
              if (picked.length) add(picked)
            }}
          />
        ))}
        <div className="attach-root" ref={attachRoot}>
          <button
            className={'icon add' + (attachMenu ? ' open' : '')}
            title={T.attach}
            aria-label={T.attach}
            aria-expanded={attachMenu}
            disabled={reading}
            onClick={() =>
              files.length >= maxFiles ? toast(T.maxFiles(maxFiles)) : toggleAttach(!attachMenu)
            }
          >
            {reading ? <LoaderCircle className="spin" /> : <Plus />}
          </button>
          {attachMenu && (
            <div className="popover attach-options" role="menu">
              {(
                [
                  [camera, Camera, T.camera],
                  [photos, ImageIcon, T.photos],
                  [documents, FileText, T.files],
                ] as const
              ).map(([ref, Icon, label]) => (
                <button
                  key={label}
                  role="menuitem"
                  onClick={() => {
                    toggleAttach(false)
                    ref.current?.click()
                  }}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* 생각 깊이: how hard GPT models think, kept for every chat. */}
        <div className="style-root" ref={menuRoot}>
          <button
            className="style"
            title={T.effortLabel}
            aria-expanded={menu}
            aria-haspopup="menu"
            onClick={() => toggle(!menu)}
          >
            <Lightbulb size={17} />
            <span>{T.efforts[efforts.indexOf(effort ?? 'medium')][0]}</span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <div className="popover style-options" role="menu" aria-label={T.effortLabel}>
              {efforts.map((e, i) => (
                <button
                  key={e}
                  role="menuitemradio"
                  aria-checked={(effort ?? 'medium') === e}
                  onClick={() => {
                    changeEffort(e)
                    toggle(false)
                  }}
                >
                  <span>
                    {T.efforts[i][0]}
                    <small>{T.efforts[i][1]}</small>
                  </span>
                  {(effort ?? 'medium') === e && <Check />}
                </button>
              ))}
              <p className="style-note">{T.effortClaude}</p>
            </div>
          )}
        </div>
        <div className="grow" />
        {
          <button
            className={'icon mic' + (listening ? ' listening' : '')}
            onClick={voice}
            title={T.voiceInput}
            aria-label={T.voiceInput}
            aria-pressed={listening}
          >
            <Mic />
          </button>
        }
        {busy ? (
          <button className="send" onClick={stop} aria-label={T.stop}>
            <Square fill="white" size={15} />
          </button>
        ) : (
          <button
            className="send"
            onClick={() => (reading ? toast(T.stillReading) : submit())}
            aria-label={T.send}
          >
            <ArrowUp size={23} strokeWidth={2.4} />
          </button>
        )}
      </div>
    </div>
  )
}
