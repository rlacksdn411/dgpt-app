import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Bell,
  Download,
  Plus,
  ChartColumn,
  Play,
  Volume2,
  ArrowUpRight,
  ChevronRight,
  Bookmark,
  Check,
  Eye,
  LockKeyhole,
  RefreshCw,
  EyeOff,
  KeyRound,
  MessageSquare,
  Search,
  Settings2,
  Sparkles,
  Monitor,
  Sun,
  Moon,
  Trash2,
  X,
  Globe,
  ChevronsUpDown,
  MapPin,
  Plug,
  Star,
  Type,
  Info,
  FileText,
} from 'lucide-react'
import {
  emptyConnection,
  native,
  nativeKey,
  validate,
  listModels,
  family,
  schoolPortal,
  type Connection,
  type Personal as PersonalSettings,
  testMcp,
  validMcpUrl,
  type McpServer,
} from './gateway'
import { knownServer } from './mcp'
import { siClaude, siOpenai } from 'simple-icons'
import { prompts } from './prompts'
import { T, lang, languages, locale, deviceLang, type LangChoice } from './i18n'
import { overlay, type Place, type TextSize, type Theme } from './overlay'
export { overlay, type Place, type TextSize, type Theme }
import { clearUsage, usageRows } from './usage'
import { appVersion, repoReleasesUrl, type UpdateInfo } from './update'
import { read, write, type Chat } from './storage'

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  // Let the dialog fade out before the parent removes it.
  const dismiss = () => {
    if (closing) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return close()
    setClosing(true)
    setTimeout(close, 120)
  }
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={closing ? 'closing' : ''}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss()
      }}
    >
      <div className="modal">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" aria-label={T.close} onClick={dismiss}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function ApiForm({
  initial,
  pending,
  save,
  demo,
}: {
  initial: Connection
  pending: boolean
  save: (c: Connection, remember: boolean) => void
  demo: () => void
}) {
  // A key kept by Android is never shown; leaving the field empty keeps using it.
  const kept = initial.key === nativeKey
  const [fields, set] = useState(kept ? { ...initial, key: '' } : initial)
  const [shown, show] = useState(false)
  const [error, setError] = useState('')
  const [storedKey] = useState(() => Boolean(native?.getConfig()))
  const [remember, toggle] = useState(Boolean(initial.key && storedKey))
  const [advanced, expand] = useState(false)
  const [loading, busy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const connect = async () => {
    setError('')
    try {
      const config = validate(kept && !fields.key.trim() ? { ...fields, key: nativeKey } : fields)
      busy(true)
      const controller = new AbortController()
      request.current = controller
      const models = await listModels(config, controller)
      if (!controller.signal.aborted)
        save({ ...config, models, model: models.includes(config.model) ? config.model : models[0] }, remember)
    } catch (err) {
      if (!request.current?.signal.aborted || request.current?.signal.reason === 'timeout')
        setError((err as Error).message)
    } finally {
      busy(false)
    }
  }
  return (
    <form
      className="api"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        if (!loading) void connect()
      }}
    >
      <p className="connection-info">{native ? T.directNote : T.browserBlocked}</p>
      <label>
        {T.apiKey}
        <span className="input-wrap">
          <KeyRound size={17} />
          <input
            type={shown ? 'text' : 'password'}
            disabled={loading}
            placeholder={T.keyPlaceholder}
            enterKeyHint="go"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            value={fields.key}
            onChange={(e) => set({ ...fields, key: e.target.value })}
          />
          <button
            type="button"
            className="icon"
            aria-label={shown ? T.hideKey : T.showKey}
            onClick={() => show(!shown)}
          >
            {shown ? <EyeOff /> : <Eye />}
          </button>
        </span>
      </label>
      {native && (
        <label className="remember">
          <input
            type="checkbox"
            disabled={loading}
            checked={remember}
            onChange={(e) => toggle(e.target.checked)}
          />
          {T.rememberKey}
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={loading} type="submit" className="primary">
        {loading ? T.loadingModels : T.loadModels}
      </button>
      {initial.key || storedKey ? (
        <button type="button" className="danger-text" onClick={() => save(emptyConnection, false)}>
          {T.disconnect}
        </button>
      ) : (
        !pending && (
          <button type="button" className="secondary" onClick={demo}>
            {T.demoWithoutKey}
          </button>
        )
      )}
      <button
        className="text-btn"
        type="button"
        onClick={() => {
          expand(!advanced)
          if (!advanced)
            requestAnimationFrame(() =>
              document
                .querySelector('.api [aria-expanded=true]')
                ?.closest('form')
                ?.querySelector('select')
                ?.scrollIntoView({ block: 'nearest' }),
            )
        }}
        aria-expanded={advanced}
      >
        <Settings2 size={16} />
        {T.advanced(advanced)}
      </button>
      {advanced && (
        <>
          <label>
            {T.apiFormat}
            <select
              disabled={loading}
              value={fields.protocol}
              onChange={(e) => set({ ...fields, protocol: e.target.value as Connection['protocol'] })}
            >
              <option value="auto">{T.autoFormat}</option>
              <option value="chat/completions">Chat Completions</option>
              <option value="responses">Responses</option>
            </select>
          </label>
          <p className="hint">{T.claudeNote}</p>
        </>
      )}
      <div className="note">
        {!remember && T.reenterKey}
        <a href={schoolPortal} target="_blank" rel="noreferrer">
          {T.openPortal} <ArrowUpRight size={14} />
        </a>
      </div>
    </form>
  )
}

const logos: Record<string, { path: string; hex: string }> = { GPT: siOpenai, Claude: siClaude }
function FilterLabel({ name }: { name: string }) {
  const logo = logos[name]
  if (!logo) return <>{name}</>
  return (
    <svg className="brand" viewBox="0 0 24 24" aria-hidden="true" style={{ color: '#' + logo.hex }}>
      <path d={logo.path} fill="currentColor" />
    </svg>
  )
}

export function Models({
  connection,
  choose,
  refresh,
  api,
  send,
}: {
  connection: Connection
  choose: (id: string) => void
  refresh: (next: Connection) => void
  api: () => void
  send: boolean
}) {
  const [query, set] = useState('')
  const [filter, setFilter] = useState('ALL')
  const [loading, setLoading] = useState(false)
  const [warning, setWarning] = useState('')
  const [favs, setFavs] = useState<string[]>(() => {
    const saved = read<unknown>('fav-models', [])
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : []
  })
  const toggleFav = (id: string) => {
    native?.haptic?.('tap')
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [id, ...favs]
    setFavs(next)
    write('fav-models', next)
  }
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const ids = connection.models
  const visible = ids.filter(
    (id) =>
      (filter === 'ALL' || family(id) === filter) &&
      (family(id) + ' ' + id).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const pinned = visible.filter((id) => favs.includes(id))
  const rest = pinned.length ? visible.filter((id) => !favs.includes(id)) : visible
  const renderRow = (id: string) => {
    const isFav = favs.includes(id)
    return (
      <div key={id} className={'model-row' + (id === connection.model ? ' picked' : '')}>
        <button
          disabled={loading}
          className={id === connection.model ? 'picked' : ''}
          onClick={() => choose(id)}
        >
          <span>{id}</span>
          {id === connection.model && <Check />}
        </button>
        <button
          type="button"
          className={'icon star' + (isFav ? ' on' : '')}
          aria-label={isFav ? T.unpinModel : T.pinModel}
          title={isFav ? T.unpinModel : T.pinModel}
          aria-pressed={isFav}
          onClick={() => toggleFav(id)}
        >
          <Star size={16} fill={isFav ? 'currentColor' : 'none'} />
        </button>
      </div>
    )
  }
  const reload = async () => {
    const req = new AbortController()
    controller.current = req
    setLoading(true)
    setWarning('')
    try {
      const models = await listModels(connection, req)
      if (!req.signal.aborted) {
        refresh({
          ...connection,
          models,
          model: models.includes(connection.model) ? connection.model : models[0],
        })
        if (!models.some((id) => family(id) === filter)) setFilter('ALL')
        setWarning(T.listUpdated)
      }
    } catch (err) {
      setWarning((err as Error).message)
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="picker">
      <div className="picker-search">
        <div className="input-wrap">
          <Search size={17} />
          <input
            aria-label={T.searchModels}
            placeholder={T.searchModels}
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          {query && (
            <button type="button" className="icon" aria-label={T.clearSearch} onClick={() => set('')}>
              <X size={16} />
            </button>
          )}
        </div>
        <button className="icon" aria-label={T.refreshModels} disabled={loading} onClick={reload}>
          <RefreshCw className={loading ? 'spin' : ''} />
        </button>
      </div>
      <div className="filters">
        {['ALL', ...new Set(ids.map(family))].map((name) => (
          <button
            key={name}
            aria-label={name}
            title={name}
            aria-pressed={filter === name}
            onClick={() => setFilter(name)}
          >
            <FilterLabel name={name} />
          </button>
        ))}
      </div>
      {send && <p className="hint send-hint">{T.sendHint}</p>}
      {warning && (
        <p className="hint" role="status">
          {warning}
        </p>
      )}
      <div key={filter + query} className="model-list list">
        {!!pinned.length && (
          <section>
            <h3>{T.favorites}</h3>
            {pinned.map(renderRow)}
          </section>
        )}
        {!!rest.length && (
          <section>
            <h3>{T.available(pinned.length ? rest.length : visible.length)}</h3>
            {rest.map(renderRow)}
          </section>
        )}
        {!visible.length && <p className="empty">{T.noModelMatch}</p>}
      </div>
      <button className="text-btn" onClick={api}>
        <KeyRound size={16} />
        {T.changeKey}
      </button>
    </div>
  )
}

function snippet(chat: Chat, q: string): [string, string, string] | null {
  if (!q) return null
  for (const m of chat.messages) {
    const clean = m.content.replace(/\s+/g, ' ').trim()
    const at = clean.toLowerCase().indexOf(q)
    if (at < 0) continue
    const start = Math.max(0, at - 24)
    const end = Math.min(clean.length, at + q.length + 44)
    return [
      (start > 0 ? '…' : '') + clean.slice(start, at),
      clean.slice(at, at + q.length),
      clean.slice(at + q.length, end) + (end < clean.length ? '…' : ''),
    ]
  }
  return null
}

export function ChatList({
  chats,
  savedOnly,
  select,
}: {
  chats: Chat[]
  savedOnly: boolean
  select: (c: Chat) => void
}) {
  const [query, set] = useState('')
  const q = query.trim().toLowerCase()
  const list = chats.filter(
    (c) =>
      (!savedOnly || c.saved) &&
      [c.title, ...c.messages.map((m) => m.content)].some((s) => s.toLowerCase().includes(q)),
  )
  return (
    <>
      <div className="input-wrap">
        <Search size={18} />
        <input
          autoFocus
          placeholder={T.searchPlaceholder}
          value={query}
          onChange={(e) => set(e.target.value)}
        />
        {query && (
          <button type="button" className="icon" aria-label={T.clearSearch} onClick={() => set('')}>
            <X size={16} />
          </button>
        )}
      </div>
      <div className="list">
        {list.map((c) => {
          const hit = snippet(c, q)
          return (
            <button key={c.id} className={hit ? 'has-snippet' : ''} onClick={() => select(c)}>
              {c.saved ? <Bookmark /> : <MessageSquare />}
              <span className="chat-hit">
                <span className="chat-hit-title">{c.title}</span>
                {hit && (
                  <small className="match">
                    {hit[0]}
                    <mark>{hit[1]}</mark>
                    {hit[2]}
                  </small>
                )}
              </span>
            </button>
          )
        })}
        {!list.length && (
          <p className="empty">{q ? T.noResults : savedOnly ? T.bookmarksEmpty : T.noSaved}</p>
        )}
      </div>
    </>
  )
}

export function PromptList({ choose }: { choose: (s: string) => void }) {
  return (
    <div className="prompt-list">
      {prompts.map(({ name, icon: Icon, color, text }) => (
        <button key={name} onClick={() => choose(text)}>
          <Icon color={color} />
          <div>
            <b>{name}</b>
            <p>{text}</p>
          </div>
          <ArrowUpRight />
        </button>
      ))}
    </div>
  )
}

// A full-screen page (settings), sliding over the app instead of a popup.
export function Page({ title, back, children }: { title: string; back: () => void; children: ReactNode }) {
  return (
    <section className="page" role="region" aria-label={title}>
      <header className="page-head">
        <button className="icon" aria-label={T.back} onClick={back}>
          <ArrowLeft />
        </button>
        <h2>{title}</h2>
      </header>
      <div className="page-body">{children}</div>
    </section>
  )
}
// A small rounded menu that opens by what was pressed (a held chat, the 화면 value),
// with everything behind it left as it is. Android's back button closes it first.
type Anchor = { top: number; bottom: number; right: number }
export function PopMenu({
  at,
  label,
  onClose,
  children,
}: {
  at: Anchor
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const pressed = useRef<EventTarget | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const position = () => {
      // Layout size, not the on-screen one, which is smaller while it scales in.
      const m = { width: box.current!.offsetWidth, height: box.current!.offsetHeight }
      const height = window.visualViewport?.height ?? innerHeight
      let top = at.bottom + 6
      // Not enough room below: open upward instead.
      if (top + m.height > height - 12) top = Math.max(12, at.top - m.height - 6)
      setPos({ left: Math.max(8, Math.min(at.right - m.width, innerWidth - m.width - 8)), top })
    }
    position()
    window.addEventListener('resize', position)
    box.current!.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
    return () => window.removeEventListener('resize', position)
  }, [at])
  useEffect(() => {
    overlay.close = onClose
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => {
      overlay.close = null
      window.removeEventListener('keydown', esc)
    }
  }, [onClose])
  return createPortal(
    <div
      className="row-menu-backdrop"
      // Releasing the hold can send a synthetic click to the newly mounted overlay.
      // Only a new press on the backdrop should dismiss it.
      onPointerDownCapture={(e) => {
        pressed.current = e.target
      }}
      onPointerCancel={() => {
        pressed.current = null
      }}
      onClickCapture={(e) => {
        if (!pressed.current && e.detail > 0) e.stopPropagation()
      }}
      onClick={(e) => {
        if (pressed.current === e.currentTarget && e.target === e.currentTarget) onClose()
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={box}
        className="row-menu"
        role="menu"
        aria-label={label}
        style={pos ?? { visibility: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
// 외부 도구 (MCP): public MCP servers GPT models may use, each switchable.
function ServerTest({ url }: { url: string }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const test = async () => {
    setBusy(true)
    setStatus('')
    try {
      const tools = await testMcp(url)
      if (!Array.isArray(tools)) throw Error(T.mcpFail)
      const allowed: readonly string[] | undefined = knownServer(url)?.tools
      const usable = tools.filter((t) => (allowed ? allowed.includes(t.name) : t.readOnly === true))
      setStatus(T.mcpOK + ' ' + usable.length + ' / ' + tools.length)
    } catch (e) {
      setStatus((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="server-test">
      <button type="button" disabled={busy} onClick={test}>
        <RefreshCw size={15} />
        {busy ? T.working : T.mcpTest}
      </button>
      <span role="status">{status}</span>
    </div>
  )
}
export function McpSettings({ value, change }: { value: McpServer[]; change: (next: McpServer[]) => void }) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  const add = () => {
    if (!validMcpUrl(url)) return setError(T.mcpBadUrl)
    const address = new URL(url.trim())
    if (value.some((x) => x.url.replace(/\/$/, '') === address.href.replace(/\/$/, '')))
      return setError(T.mcpDuplicate)
    change([...value, { label: name.trim() || address.hostname, url: address.href, on: false }])
    setError('')
    setName('')
    setUrl('')
  }
  return (
    <div className="settings mcp">
      {!!value.length && (
        <section>
          <h3>{T.mcpList}</h3>
          <p className="hint">{T.mcpWarning}</p>
          <div className="group">
            {value.map((x) => (
              <div key={x.url}>
                <div className="mcp-row">
                  <Toggle
                    icon={<Plug />}
                    label={x.label}
                    hint={x.url}
                    on={x.on}
                    change={(on) => change(value.map((y) => (y === x ? { ...y, on } : y)))}
                  />
                  <button
                    className="icon"
                    aria-label={T.mcpRemove(x.label)}
                    onClick={() => change(value.filter((y) => y !== x))}
                  >
                    <Trash2 />
                  </button>
                </div>
                <ServerTest url={x.url} />
              </div>
            ))}
          </div>
          <p className="hint">{T.mcpTestNote}</p>
        </section>
      )}
      <section>
        <h3>{T.mcpCustom}</h3>
        <p className="hint">{T.mcpIntro}</p>
        <form
          className="mcp-add"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input
            aria-label={T.mcpUrl}
            placeholder="https://example.org/mcp"
            spellCheck={false}
            autoCapitalize="none"
            maxLength={512}
            inputMode="url"
            value={url}
            onChange={(e) => {
              setError('')
              setUrl(e.target.value)
            }}
          />
          <input
            aria-label={T.mcpName}
            placeholder={T.mcpName}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={!url.trim()}>
            <Plus size={17} />
            {T.mcpAdd}
          </button>
        </form>
      </section>
    </div>
  )
}
const themeNames = () => ({ system: T.system, light: T.light, dark: T.dark })
const themeIcons = { system: Monitor, light: Sun, dark: Moon }

export function Settings({
  api,
  active,
  clear,
  install,
  personal,
  theme,
  setTheme,
  textSize,
  lock,
  bgNotify,
  voice,
  usage,
  language,
  place,
  mcp,
  aboutNotice,
  updateCheck,
}: {
  api: () => void
  active: boolean
  clear: () => void
  install: () => void
  personal: () => void
  theme: Theme
  setTheme: (t: Theme) => void
  textSize: { value: TextSize; change: (s: TextSize) => void }
  lock?: { on: boolean; change: (on: boolean) => void }
  bgNotify?: { on: boolean; change: (on: boolean) => void }
  voice?: () => void
  usage: () => void
  language: { choice: LangChoice; open: () => void }
  place: { value: Place; label?: string; locating: boolean; change: (p: Place) => void }
  mcp: { count: number; open: () => void }
  aboutNotice: () => void
  updateCheck?: { checking: boolean; run: () => void }
}) {
  const ThemeIcon = themeIcons[theme]
  const [themeAt, setThemeAt] = useState<Anchor | null>(null)
  const [sizeAt, setSizeAt] = useState<Anchor | null>(null)
  const [placeAt, setPlaceAt] = useState<Anchor | null>(null)
  const anchor = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.querySelector('.value')!.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, right: r.right + 8 }
  }
  return (
    <div className="settings">
      <h3>{T.account}</h3>
      <div className="group">
        <button onClick={api}>
          <KeyRound />
          <span className="grow">{T.tApi}</span>
          {active && <Check color="#2867f5" />}
          <ChevronRight className="chevron" />
        </button>
      </div>
      <h3>{T.usage}</h3>
      <div className="group">
        <button onClick={usage}>
          <ChartColumn />
          <span className="grow">{T.myUsage}</span>
          <ChevronRight className="chevron" />
        </button>
      </div>
      {/* 환경설정: personal answers, theme, language and voice, one list. */}
      <h3>{T.preferences}</h3>
      <div className="group">
        <button onClick={personal}>
          <Sparkles />
          <span className="grow">{T.personalization}</span>
          <ChevronRight className="chevron" />
        </button>
        <button aria-haspopup="menu" aria-expanded={!!themeAt} onClick={(e) => setThemeAt(anchor(e))}>
          <ThemeIcon />
          <span className="grow">{T.display}</span>
          <span className="value">{themeNames()[theme]}</span>
          <ChevronsUpDown className="chevron" />
        </button>
        {themeAt && (
          <PopMenu at={themeAt} label={T.themeLabel} onClose={() => setThemeAt(null)}>
            {(['system', 'light', 'dark'] as const).map((t) => {
              const Icon = themeIcons[t]
              return (
                <button
                  key={t}
                  role="menuitemradio"
                  aria-checked={theme === t}
                  onClick={() => {
                    setTheme(t)
                    setThemeAt(null)
                  }}
                >
                  <Icon />
                  <span className="grow">{themeNames()[t]}</span>
                  {theme === t && <Check className="picked" />}
                </button>
              )
            })}
          </PopMenu>
        )}
        <button aria-haspopup="menu" aria-expanded={!!sizeAt} onClick={(e) => setSizeAt(anchor(e))}>
          <Type />
          <span className="grow">{T.textSize}</span>
          <span className="value">{T.textSizes[textSize.value]}</span>
          <ChevronsUpDown className="chevron" />
        </button>
        {sizeAt && (
          <PopMenu at={sizeAt} label={T.textSize} onClose={() => setSizeAt(null)}>
            {(['small', 'normal', 'large'] as const).map((s) => (
              <button
                key={s}
                role="menuitemradio"
                aria-checked={textSize.value === s}
                onClick={() => {
                  textSize.change(s)
                  setSizeAt(null)
                }}
              >
                <span className="grow">{T.textSizes[s]}</span>
                {textSize.value === s && <Check className="picked" />}
              </button>
            ))}
          </PopMenu>
        )}
        <button onClick={language.open}>
          <Globe />
          {/* Always also says "Language", so it can be found from a language one cannot read. */}
          <span className="grow">{lang === 'en' ? T.language : T.language + ' · Language'}</span>
          <span className="value">
            {language.choice === 'system'
              ? T.system + ' · ' + languages.find((l) => l.code === lang)!.name
              : languages.find((l) => l.code === language.choice)!.name}
          </span>
          <ChevronRight className="chevron" />
        </button>
        {voice && (
          <button onClick={voice}>
            <Volume2 />
            <span className="grow">{T.voice}</span>
            <ChevronRight className="chevron" />
          </button>
        )}
        {bgNotify && (
          <Toggle icon={<Bell />} label={T.bgNotify} on={bgNotify.on} change={bgNotify.change} />
        )}
        <button aria-haspopup="menu" aria-expanded={!!placeAt} onClick={(e) => setPlaceAt(anchor(e))}>
          <MapPin />
          <span className="grow">{T.searchPlace}</span>
          <span className="value">
            {place.locating
              ? T.locating
              : place.value === 'phone' && place.label
                ? T.places.phone + ' · ' + place.label
                : T.places[place.value]}
          </span>
          <ChevronsUpDown className="chevron" />
        </button>
        {placeAt && (
          <PopMenu at={placeAt} label={T.searchPlace} onClose={() => setPlaceAt(null)}>
            {(['phone', 'off'] as const).map((p) => (
              <button
                key={p}
                role="menuitemradio"
                aria-checked={place.value === p}
                onClick={() => {
                  setPlaceAt(null)
                  place.change(p)
                }}
              >
                <span className="grow">
                  {T.places[p]}
                  <small>{T.placeHints[p]}</small>
                </span>
                {place.value === p && <Check className="picked" />}
              </button>
            ))}
          </PopMenu>
        )}
        <button onClick={mcp.open}>
          <Plug />
          <span className="grow">{T.mcpTitle}</span>
          <span className="value">{T.mcpOn(mcp.count)}</span>
          <ChevronRight className="chevron" />
        </button>
      </div>
      {lock && (
        <>
          <h3>{T.security}</h3>
          <div className="group">
            <Toggle icon={<LockKeyhole />} label={T.appLock} on={lock.on} change={lock.change} />
          </div>
        </>
      )}
      <h3>{T.data}</h3>
      <div className="group">
        {!native && (
          <button onClick={install}>
            <ArrowUpRight />
            <span className="grow">{T.installHome}</span>
          </button>
        )}
        <button onClick={clear} className="danger-text">
          <Trash2 />
          <span className="grow">{T.clearAll}</span>
        </button>
      </div>
      <h3>{T.about}</h3>
      <div className="group">
        {updateCheck ? (
          <button disabled={updateCheck.checking} onClick={updateCheck.run}>
            <Download />
            <span className="grow">{updateCheck.checking ? T.checkingUpdate : T.checkUpdate}</span>
            <span className="value">v{appVersion}</span>
            <ChevronRight className="chevron" />
          </button>
        ) : (
          <a className="settings-link" href={repoReleasesUrl} target="_blank" rel="noreferrer">
            <Download />
            <span className="grow">GitHub Releases</span>
            <span className="value">v{appVersion}</span>
            <ArrowUpRight className="chevron" />
          </a>
        )}
        <button onClick={aboutNotice}>
          <Info />
          <span className="grow">{T.appNotice}</span>
          <ChevronRight className="chevron" />
        </button>
      </div>
      <p className="note">{T.dataNote}</p>
    </div>
  )
}

export function AboutView() {
  const [licenses, setLicenses] = useState<string | null>(null)
  const loadLicenses = () => {
    if (licenses !== null) return
    void fetch('/licenses.txt')
      .then((r) => (r.ok ? r.text() : ''))
      .then((text) => setLicenses(text.trim()))
      .catch(() => setLicenses(''))
  }
  return (
    <div className="settings about-view">
      <div className="about-hero">
        <img src="/mark.svg" alt="DGPT" width={48} height={48} />
        <div>
          <strong>DGPT for Android</strong>
          <small>v{appVersion}</small>
        </div>
      </div>

      <div className="about-notice" role="note">
        <strong>{T.unofficialTitle}</strong>
        <p>{T.unofficialBody}</p>
      </div>

      <h3>{T.developerLabel}</h3>
      <div className="group">
        <a
          className="settings-link"
          href="https://github.com/rlacksdn411/dgpt-app"
          target="_blank"
          rel="noreferrer"
        >
          <Globe />
          <span className="grow">{T.sourceRepo}</span>
          <ArrowUpRight className="chevron" />
        </a>
        <a
          className="settings-link"
          href="https://github.com/rlacksdn411/dgpt-app/blob/main/docs/DGPT-API-%EC%97%B0%EA%B2%B0-%EA%B0%80%EC%9D%B4%EB%93%9C.pdf"
          target="_blank"
          rel="noreferrer"
        >
          <FileText />
          <span className="grow">{T.apiGuidePdf}</span>
          <ArrowUpRight className="chevron" />
        </a>
      </div>

      <details className="about-licenses" onToggle={(e) => e.currentTarget.open && loadLicenses()}>
        <summary>{T.openSourceLicenses}</summary>
        <pre>{licenses ?? '…'}</pre>
      </details>

      <footer className="about-copyright">
        <p>{T.copyrightNotice}</p>
      </footer>
    </div>
  )
}

function Toggle({
  label,
  hint,
  icon,
  on,
  change,
}: {
  label: string
  hint?: ReactNode
  icon?: ReactNode
  on: boolean
  change: (on: boolean) => void
}) {
  return (
    <label className={'toggle' + (icon ? ' row' : '')}>
      {icon}
      <span className="grow">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => change(e.target.checked)} />
    </label>
  )
}
// 사용자 맞춤 인텔리전스: instructions added to every system prompt, memory and follow-ups.
export function Personal({
  value,
  save,
  openMemories,
}: {
  value: PersonalSettings
  save: (next: PersonalSettings, done?: boolean) => void
  openMemories: () => void
}) {
  const [text, setText] = useState(value.instructions ?? '')
  const memories = value.memories ?? []
  return (
    <div className="personal">
      <label className="field">
        {T.customInstructions}
        <small>{T.instructionsHint}</small>
        <textarea
          aria-label={T.customInstructions}
          value={text}
          maxLength={1500}
          rows={5}
          placeholder={T.instructionsPlaceholder}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button
        className="primary"
        disabled={text.trim() === (value.instructions ?? '').trim()}
        onClick={() => save({ ...value, instructions: text.trim() }, true)}
      >
        {T.saveInstructions}
      </button>
      {/* 답변 스타일 applies to every chat; it used to sit in the composer. */}
      <div className="style-pick" role="radiogroup" aria-label={T.answerStyle}>
        <p className="field-title">{T.answerStyle}</p>
        {T.styles.map(([name, hint], i) => (
          <button
            key={i}
            role="radio"
            aria-checked={(value.style ?? 0) === i}
            onClick={() => save({ ...value, style: i })}
          >
            <span className="grow">
              {name}
              <small>{hint}</small>
            </span>
            {(value.style ?? 0) === i && <Check className="picked" />}
          </button>
        ))}
      </div>
      <Toggle
        label={T.memory}
        hint={T.memoryHint}
        on={Boolean(value.memoryOn)}
        change={(memoryOn) => save({ ...value, memoryOn })}
      />
      {value.memoryOn && (
        <button className="memory-link" onClick={openMemories}>
          <span className="grow">{T.savedMemories}</span>
          <small>{T.memoriesCount(memories.length)}</small>
          <ChevronRight className="chevron" />
        </button>
      )}
      <Toggle
        label={T.followUps}
        hint={T.followUpsHint}
        on={Boolean(value.followUps)}
        change={(followUps) => save({ ...value, followUps })}
      />
    </div>
  )
}

// What the model remembered, on its own page so a long list can scroll.
export function Memories({
  value,
  save,
}: {
  value: PersonalSettings
  save: (next: PersonalSettings) => void
}) {
  const memories = value.memories ?? []
  return (
    <div className="memories">
      {!memories.length && <p className="empty">{T.noMemories}</p>}
      {memories.map((m, i) => (
        <div key={i} className="memory">
          <span>{m}</span>
          <button
            className="icon"
            aria-label={T.deleteMemory(m)}
            onClick={() => save({ ...value, memories: memories.filter((_, j) => j !== i) })}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      {memories.length > 1 && (
        <button className="text-btn danger-text" onClick={() => save({ ...value, memories: [] })}>
          {T.clearMemories}
        </button>
      )}
    </div>
  )
}

type VoiceInfo = { name: string; quality: number; network: boolean }
// Reading speed: 0.5x to 3x in steps of 0.1.
const minRate = 0.5
const maxRate = 3
const tidy = (r: number) => Math.round(Math.min(maxRate, Math.max(minRate, r)) * 10) / 10
const grade = (q: number) => T.grades[q >= 500 ? 0 : q >= 400 ? 1 : q >= 300 ? 2 : 3]
// Read-aloud voice: the phone's Korean voices, best first, with preview and speed.
export function VoiceSettings() {
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null)
  const [name, setName] = useState('')
  const [rate, setRate] = useState(1)
  // What is typed in the box; applied on Enter or when the box loses focus.
  const [typed, setTyped] = useState('1')
  useEffect(() => {
    window.dgptVoices = (json) => {
      try {
        const data = JSON.parse(json)
        setVoices(Array.isArray(data?.voices) ? data.voices : [])
        setName(typeof data?.name === 'string' ? data.name : '')
        const r = tidy(Number(data?.rate) || 1)
        setRate(r)
        setTyped(String(r))
      } catch {
        setVoices([])
      }
    }
    native?.loadVoices?.()
    return () => {
      window.dgptVoices = undefined
      native?.silence?.()
    }
  }, [])
  const choose = (next: string, nextRate = rate) => {
    setName(next)
    setRate(nextRate)
    setTyped(String(nextRate))
    native?.setVoice?.(next, nextRate)
    native?.preview?.(next, nextRate)
  }
  const label = (v: VoiceInfo, i: number) => {
    const code = v.name.match(/x-([a-z]+)-/i)?.[1]?.toUpperCase()
    return T.voiceN(i + 1) + (code ? ' · ' + code : '')
  }
  return (
    <div className="settings voices">
      <h3>{T.speed}</h3>
      <div className="speed">
        <input
          type="range"
          aria-label={T.readingSpeed}
          min={minRate}
          max={maxRate}
          step={0.1}
          value={rate}
          style={{ '--fill': ((rate - minRate) / (maxRate - minRate)) * 100 + '%' } as CSSProperties}
          onChange={(e) => {
            setRate(Number(e.target.value))
            setTyped(e.target.value)
          }}
          // Preview once the thumb is let go, not on every step.
          onPointerUp={(e) => choose(name, tidy(Number(e.currentTarget.value)))}
          onKeyUp={(e) => choose(name, tidy(Number(e.currentTarget.value)))}
        />
        <label className="rate-box">
          <input
            type="number"
            inputMode="decimal"
            aria-label={T.typeSpeed}
            min={minRate}
            max={maxRate}
            step={0.1}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              const n = Number(typed)
              if (!typed.trim() || Number.isNaN(n)) setTyped(String(rate))
              else if (tidy(n) !== rate || String(tidy(n)) !== typed) choose(name, tidy(n))
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
          {T.timesUnit}
        </label>
      </div>
      <p className="speed-scale" aria-hidden="true">
        {[0.5, 1, 2, 3].map((r) => (
          <span key={r} style={{ left: ((r - minRate) / (maxRate - minRate)) * 100 + '%' }}>
            {r}
            {T.timesUnit}
          </span>
        ))}
      </p>
      <h3>{T.voices}</h3>
      {voices === null ? (
        <p className="empty">{T.loadingVoices}</p>
      ) : !voices.length ? (
        <p className="empty">{T.noVoices}</p>
      ) : (
        <div className="group" role="radiogroup" aria-label={T.voices}>
          {[{ name: '', quality: 0, network: false }, ...voices].map((v, i) => (
            <button
              key={v.name || 'auto'}
              role="radio"
              aria-checked={name === v.name}
              onClick={() => choose(v.name)}
            >
              <span className="grow">
                {v.name ? label(v, i - 1) : T.autoVoice}
                <small>{v.name ? T.quality(grade(v.quality), v.network) : T.offlineFallback}</small>
              </span>
              {name === v.name ? <Check className="picked" /> : <Play className="chevron" />}
            </button>
          ))}
        </div>
      )}
      <button className="text-btn" onClick={() => native?.openVoiceSettings?.()}>
        {T.openTtsSettings}
      </button>
      <p className="note">{T.voiceNote}</p>
    </div>
  )
}

// 35,000 → "3.5만" / "35K" / "3.5万"…, in the current language.
const count = (n: number) =>
  n >= 10000
    ? new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n)
    : n.toLocaleString(locale())
// Tokens used through this app, per model; models never used are left out.
export function UsageView() {
  const [scope, setScope] = useState<'month' | 'all'>('month')
  const [version, refresh] = useState(0)
  const rows = usageRows(scope)
  void version
  const total = rows.reduce(
    (t, [, u]) => ({ tokens: t.tokens + u.input + u.output, requests: t.requests + u.requests }),
    { tokens: 0, requests: 0 },
  )
  const top = rows.length ? rows[0][1].input + rows[0][1].output : 1
  return (
    <div className="settings usage">
      <div className="theme-row" role="radiogroup" aria-label={T.period}>
        {(
          [
            ['month', T.thisMonth],
            ['all', T.allTime],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="radio"
            aria-checked={scope === value}
            className={scope === value ? 'on' : ''}
            onClick={() => setScope(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="usage-total">
        <strong>{T.tokens(count(total.tokens))}</strong>
        <span>{T.requests(total.requests.toLocaleString(locale()))}</span>
      </div>
      {!rows.length ? (
        <p className="empty">{T.noUsage(scope === 'month')}</p>
      ) : (
        <div className="group usage-list">
          {rows.map(([model, u]) => (
            <div className="usage-row" key={model}>
              <div className="usage-head">
                <b>{model}</b>
                <span>{T.tokens(count(u.input + u.output))}</span>
              </div>
              <div className="bar">
                <i style={{ width: ((u.input + u.output) / top) * 100 + '%' }} />
              </div>
              <small>
                {T.usageLine(count(u.input), count(u.output), u.requests.toLocaleString(locale()))}
              </small>
            </div>
          ))}
        </div>
      )}
      <p className="note">
        {T.usageNoteA}
        <a href={schoolPortal} target="_blank" rel="noreferrer">
          {T.usageLink}
        </a>
        {T.usageNoteB}
      </p>
      {!!rows.length && (
        <button
          className="text-btn danger-text"
          onClick={() => {
            clearUsage()
            refresh((v) => v + 1)
          }}
        >
          {T.resetUsage}
        </button>
      )}
    </div>
  )
}

export function UpdateView({ info, later }: { info: UpdateInfo; later: () => void }) {
  return (
    <div className="update-modal">
      <div className="update-badge">
        <span>v{appVersion}</span>
        <span aria-hidden="true">→</span>
        <strong>v{info.version}</strong>
      </div>
      <p className="hint">{T.updateHint}</p>
      {info.notes && <div className="update-notes">{info.notes}</div>}
      <div className="update-actions">
        <button type="button" className="secondary" onClick={later}>
          {T.later}
        </button>
        <a className="primary update-link" href={info.url} target="_blank" rel="noreferrer" onClick={later}>
          {T.downloadUpdate}
          <ArrowUpRight size={17} />
        </a>
      </div>
    </div>
  )
}

export function Install() {
  return (
    <div className="install">
      <h3>Android</h3>
      <p>{T.installAndroid}</p>
      <h3>{T.iphoneWeb}</h3>
      <p>{T.iphoneNote}</p>
    </div>
  )
}

// "영어", "Chinese (Simplified)"… : a language's name in the language now in use.
const nameIn = (code: string) => {
  try {
    return new Intl.DisplayNames([locale()], { type: 'language' }).of(code === 'zh' ? 'zh-Hans' : code) ?? ''
  } catch {
    return ''
  }
}
// The app language. Each language is written in itself, so anyone can find their own.
export function LanguageSettings({
  choice,
  change,
}: {
  choice: LangChoice
  change: (c: LangChoice) => void
}) {
  const phone = languages.find((l) => l.code === deviceLang())!
  return (
    <div className="settings languages">
      <div className="group" role="radiogroup" aria-label={T.language}>
        {(['system', ...languages.map((l) => l.code)] as LangChoice[]).map((code) => {
          const info = languages.find((l) => l.code === code)
          return (
            <button key={code} role="radio" aria-checked={choice === code} onClick={() => change(code)}>
              <span className="grow" lang={info?.code}>
                {info ? info.name : T.systemLanguage}
                <small>{info ? (info.code === lang ? '' : nameIn(info.code)) : phone.name}</small>
              </span>
              {choice === code && <Check className="picked" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
