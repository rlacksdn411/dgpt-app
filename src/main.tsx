import { trackViewport } from './viewport'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  Component,
  Suspense,
  isValidElement,
  lazy,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { hasMath, loadMath, mathMarkdown, peekMath, plainEquations, type MathPlugins } from './math'
import {
  ArrowDown,
  ArrowUpRight,
  GitBranch,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Download,
  KeyRound,
  LayoutGrid,
  School,
  Menu,
  MessageCircleDashed,
  MessageSquare,
  PanelLeft,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  FileDown,
  FileText,
  FileCode,
  Sheet,
  FileType,
  Presentation,
  FileSpreadsheet,
  LetterText,
  SquarePen,
  Trash2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import './style.css'
import {
  ask,
  extract,
  flattenFiles,
  splitFiles,
  type Part,
  nameChat,
  native,
  onUsage,
  withoutCitations,
  nativeKey,
  type Connection,
  type Message,
  type Personal as PersonalSettings,
  type Picture,
} from './gateway'
import { findService, serviceName } from './campus'
import { loadConnection, read, saveConnection, write, type Chat } from './storage'
import { overlay, type Place, type TextSize, type Theme } from './overlay'
const loadDialogs = () => import('./dialogs')
const ApiForm = lazy(() => loadDialogs().then((m) => ({ default: m.ApiForm })))
const Models = lazy(() => loadDialogs().then((m) => ({ default: m.Models })))
const ChatList = lazy(() => loadDialogs().then((m) => ({ default: m.ChatList })))
const Install = lazy(() => loadDialogs().then((m) => ({ default: m.Install })))
const Modal = lazy(() => loadDialogs().then((m) => ({ default: m.Modal })))
const Memories = lazy(() => loadDialogs().then((m) => ({ default: m.Memories })))
const McpSettings = lazy(() => loadDialogs().then((m) => ({ default: m.McpSettings })))
const Page = lazy(() => loadDialogs().then((m) => ({ default: m.Page })))
const VoiceSettings = lazy(() => loadDialogs().then((m) => ({ default: m.VoiceSettings })))
const UsageView = lazy(() => loadDialogs().then((m) => ({ default: m.UsageView })))
const Personal = lazy(() => loadDialogs().then((m) => ({ default: m.Personal })))
const PromptList = lazy(() => loadDialogs().then((m) => ({ default: m.PromptList })))
const SettingsView = lazy(() => loadDialogs().then((m) => ({ default: m.Settings })))
const AboutView = lazy(() => loadDialogs().then((m) => ({ default: m.AboutView })))
const LanguageSettings = lazy(() => loadDialogs().then((m) => ({ default: m.LanguageSettings })))
const UpdateView = lazy(() => loadDialogs().then((m) => ({ default: m.UpdateView })))
const PopMenu = lazy(() => loadDialogs().then((m) => ({ default: m.PopMenu })))
import { appVersion, checkForUpdate, dismissVersion, type UpdateInfo } from './update'
import { ActionCards } from './ActionCards'
import { Composer, type Attachment } from './composer'
import { Cards } from './chips'
import { attachError, maxFiles, readAttachment } from './attachments'
import { recordUsage } from './usage'
import { fileName, openBytes, printPdf, reportHtml, saveBytes, tablesCsv } from './export'
import {
  defaultPersonal,
  hydrate,
  loadChats,
  loadPersonal,
  remember,
  saveChats,
  savePersonal,
  sweep,
  wipe,
} from './vault'
import { prompts, sample } from './prompts'
import { T, applyLanguage, lang, loadLanguage, locale, readChoice, resolve, saveChoice, type LangChoice } from './i18n'

const titles = () => ({
  models: T.tModels,
  api: T.tApi,
  prompts: T.tPrompts,
  search: T.tSearch,
  bookmarks: T.tBookmarks,
  install: T.tInstall,
  rename: T.rename,
  delete: T.tDelete,
  clear: T.tClear,
  update: T.tUpdate,
})
type Dialog = keyof ReturnType<typeof titles>
// What an answer looks like on screen: no hidden blocks, no inline citation links.
const shown = (m: Message) => (m.sources?.length ? withoutCitations(m.content) : m.content)
// Plain text for reading aloud.
const speakable = (text: string) =>
  text
    .replace(/```[\s\S]*?```/g, T.codeSkipped)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[#*_`>|~]+/g, ' ')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
function exportText(chat: Chat) {
  return [
    '# ' + chat.title,
    ...chat.messages.map((m) =>
      m.role === 'user'
        ? '## ' +
          T.me +
          '\n' +
          [
            m.content,
            ...[...(m.imageNames ?? []), ...(m.files ?? []).map((f) => f.name)].map(
              (n) => T.attached + ' ' + n,
            ),
          ]
            .filter(Boolean)
            .join('\n')
        : '## DGPT' +
          (m.model ? ' (' + m.model + ')' : '') +
          '\n' +
          flattenFiles(shown(m)) +
          (m.sources?.length
            ? '\n\n' +
              T.sources +
              '\n' +
              m.sources.map((s, i) => i + 1 + '. ' + s.title + ' ' + s.url).join('\n')
            : ''),
    ),
  ].join('\n\n')
}
const readTheme = (): Theme => {
  const t = read<string>('theme', 'system')
  return t === 'light' || t === 'dark' ? t : 'system'
}
const readTextSize = (): TextSize => {
  const s = read<string>('text-size', 'normal')
  return s === 'small' || s === 'large' ? s : 'normal'
}
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
function groupChats(list: Chat[]) {
  if (!list.length) return []
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const yesterday = today - 86_400_000
  const week = today - 7 * 86_400_000
  const dated = list.some((c) => c.updatedAt || c.messages.at(-1)?.at)
  if (!dated) return [{ label: T.recent, items: list }]
  const buckets: { label: string; items: Chat[] }[] = [
    { label: T.dateToday, items: [] },
    { label: T.dateYesterday, items: [] },
    { label: T.dateWeek, items: [] },
    { label: T.dateOlder, items: [] },
  ]
  for (const c of list) {
    const ts = c.updatedAt ?? c.messages.at(-1)?.at
    if (!ts) buckets[3].items.push(c)
    else if (ts >= today) buckets[0].items.push(c)
    else if (ts >= yesterday) buckets[1].items.push(c)
    else if (ts >= week) buckets[2].items.push(c)
    else buckets[3].items.push(c)
  }
  return buckets.filter((b) => b.items.length)
}
// The sample chat, in the language in use when it is opened.
const demoChat = (): Chat => ({
  id: 'demo',
  title: T.demoTitle,
  saved: false,
  demo: true,
  messages: [
    { role: 'user', content: sample.question },
    { role: 'assistant', content: sample.answer },
  ],
})

const OD = 'application/vnd.openxmlformats-officedocument.'
const mimes = {
  docx: OD + 'wordprocessingml.document',
  pptx: OD + 'presentationml.presentation',
  xlsx: OD + 'spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
  md: 'text/markdown',
}
type FilePartView = Extract<Part, { kind: 'file' }>
// Makes a file from a rendered answer (or file card); throws the reason it cannot.
// A file card's own first heading becomes the document title instead of a repeat of it.
async function makeFile(
  kind: keyof typeof mimes,
  title: string,
  name: string,
  body: HTMLElement,
  m: Message,
  markdown: string,
  card = false,
) {
  const out = (bytes: Uint8Array) => ({ name, mime: mimes[kind], bytes })
  const text = (t: string) => out(new TextEncoder().encode(t))
  if (kind === 'md') return text(markdown)
  body = plainEquations(body)
  if (kind === 'csv') {
    const csv = tablesCsv(body)
    if (!csv) throw Error(T.noTable)
    return text(csv)
  }
  // The Office writers load only when a file is made.
  const make = await import('./docmake')
  const date = new Date(m.at ?? Date.now()).toLocaleDateString(locale(), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  const blocks = make.readAnswer(body)
  const first = blocks[0]
  if (card && first?.kind === 'h' && first.level === 1) {
    title = make.plain(first.runs) || title
    blocks.shift()
  }
  const doc = {
    title,
    meta: [date, m.model, T.madeBy].filter(Boolean).join(' · '),
    blocks,
    sources: m.sources ?? [],
  }
  if (kind === 'xlsx' && !doc.blocks.some((b) => b.kind === 'table')) throw Error(T.noTable)
  try {
    if (kind === 'txt') return text(make.txt(doc))
    if (kind === 'docx') return out(await make.docx(doc))
    if (kind === 'pptx') return out(await make.pptx(doc))
    return out(
      await make.xlsx(
        title,
        doc.blocks.flatMap((b) => (b.kind === 'table' ? [b.rows] : [])),
      ),
    )
  } catch {
    throw Error(T.fileMakeFailed)
  }
}
const fileIcons = {
  docx: FileType,
  pptx: Presentation,
  xlsx: FileSpreadsheet,
  pdf: FileText,
  md: FileCode,
  txt: LetterText,
}
// A file the answer made, shown like an attachment: title, kind and time, with 열기.
// Tapping it shows what is inside; the hidden rendering is what the file is made from.
function FileCard({
  part,
  at,
  use,
}: {
  part: FilePartView
  at?: number
  use?: (body: HTMLElement | null, action: 'open' | 'save') => void
}) {
  const [peek, setPeek] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const Icon = fileIcons[part.ext]
  const title = part.name.replace(/\.[^.]+$/, '')
  // Made today: just the time; earlier: the date.
  const when = !at
    ? ''
    : new Date(at).toDateString() === new Date().toDateString()
      ? new Date(at).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })
      : new Date(at).toLocaleDateString(locale(), { month: 'short', day: 'numeric' })
  return (
    <div className={'file-card ' + part.ext + (part.done ? '' : ' making')}>
      <div className="file-row">
        <button
          className="file-main"
          onClick={() => setPeek(!peek)}
          aria-expanded={peek}
          disabled={!part.done}
          title={T.filePeek}
        >
          <span className="file-icon">
            <Icon />
          </span>
          <span className="file-info">
            <b>{title}</b>
            <small>
              {part.done ? [T.fileKinds[part.ext], when].filter(Boolean).join(' · ') : T.fileMaking}
            </small>
          </span>
        </button>
        {part.done && use && (
          <>
            <button
              className="icon file-save"
              aria-label={T.fileSave}
              title={T.fileSave}
              onClick={() => use(body.current, 'save')}
            >
              <Download />
            </button>
            <button className="file-open" onClick={() => use(body.current, 'open')}>
              {T.fileOpen}
            </button>
          </>
        )}
      </div>
      <div className={'file-body' + (peek ? '' : ' hidden')} ref={body}>
        <Answer text={part.body} links={false} />
      </div>
    </div>
  )
}
// An answer with any files it made shown as cards between its sentences.
const Reply = memo(function Reply({
  text,
  links,
  at,
  use,
  streaming = false,
}: {
  text: string
  links: boolean
  at?: number
  use?: (part: FilePartView, body: HTMLElement | null, action: 'open' | 'save') => void
  streaming?: boolean
}) {
  // A finished answer whose last block was never closed still made that file.
  const parts = useMemo(
    () => splitFiles(text).map((p) => (p.kind === 'file' && !streaming ? { ...p, done: true } : p)),
    [text, streaming],
  )
  if (!parts.some((p) => p.kind === 'file')) return <Answer text={text} links={links} streaming={streaming} />
  return (
    <div className="reply">
      {parts.map((p, j) =>
        p.kind === 'text' ? (
          <Answer key={j} text={p.text} links={links} streaming={streaming && j === parts.length - 1} />
        ) : (
          <FileCard key={j} part={p} at={at} use={use && ((body, action) => use(p, body, action))} />
        ),
      )}
    </div>
  )
})
function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children)
  return ''
}
function CodeBlock({ children }: { children?: ReactNode }) {
  const [ok, setOk] = useState(false)
  const timer = useRef<number>(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const child = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children : null
  const match = /language-([^\s]+)/.exec(child?.props.className ?? '')
  const label = match ? match[1] : 'code'
  const copy = async () => {
    const raw = nodeText(child ? child.props.children : children).replace(/\n$/, '')
    try {
      await navigator.clipboard.writeText(raw)
      native?.haptic?.('ok')
      setOk(true)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setOk(false), 1600)
    } catch {
      /* Clipboard unavailable */
    }
  }
  return (
    <div className="code-block">
      <div className="code-head">
        <span>{label}</span>
        <button
          type="button"
          className={'code-copy' + (ok ? ' copied' : '')}
          aria-label={ok ? T.copied : T.copyCode}
          onClick={() => void copy()}
        >
          {ok ? <Check size={14} /> : <Copy size={14} />}
          {ok ? T.copied : T.copyCode}
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  )
}
function ImageLightbox({ pic, onClose }: { pic: Picture; onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false)
  useEffect(() => {
    overlay.close = onClose
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => {
      if (overlay.close === onClose) overlay.close = null
      window.removeEventListener('keydown', esc)
    }
  }, [onClose])
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={pic.name} onClick={onClose}>
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <span className="lightbox-name">{pic.name}</span>
        <button
          type="button"
          className="icon"
          aria-label={T.zoomImage}
          aria-pressed={zoomed}
          onClick={() => setZoomed((z) => !z)}
        >
          {zoomed ? <ZoomOut /> : <ZoomIn />}
        </button>
        <button type="button" className="icon" aria-label={T.close} onClick={onClose}>
          <X />
        </button>
      </div>
      <div className={'lightbox-stage' + (zoomed ? ' zoomed' : '')} onClick={onClose}>
        <img
          alt={pic.name}
          src={'data:' + pic.type + ';base64,' + pic.data}
          onClick={(e) => {
            e.stopPropagation()
            setZoomed((z) => !z)
          }}
        />
      </div>
    </div>,
    document.body,
  )
}
const katexOptions = { trust: false, maxSize: 20, maxExpand: 500, strict: 'ignore' } as const
const mdBaseComponents = {
  img: () => null,
  pre: ({ children }: { children?: ReactNode }) => <CodeBlock>{children}</CodeBlock>,
}
const mdComponentsWithLinks = {
  ...mdBaseComponents,
  a: ({ href, children }: { href?: string; children?: ReactNode }) =>
    href?.startsWith('https://') ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
}
const mdComponentsNoLinks = {
  ...mdBaseComponents,
  a: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}
// Split streaming markdown into completed top-level blocks + active tail so React.memo
// skips re-parsing finished paragraphs, tables, code fences, and equations on every chunk.
const listLine = /^\s*(?:[-*+]|\d+[.)])\s/
function splitMarkdownBlocks(text: string): string[] {
  const lines = text.split('\n')
  const blocks: string[] = []
  let buf: string[] = []
  let fence = ''
  let inMath = false
  let hasList = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!inMath) {
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line)
      if (fm) {
        if (!fence) fence = fm[1]
        else if (fm[1][0] === fence[0] && fm[1].length >= fence.length && trimmed.slice(fm[1].length) === '')
          fence = ''
      }
    }
    if (!fence && (trimmed === '$$' || trimmed === '\\[' || trimmed === '\\]')) {
      if (trimmed === '$$') inMath = !inMath
      else inMath = trimmed === '\\['
    }
    if (!fence && !inMath && trimmed === '') {
      // Look ahead to next non-blank line; keep loose lists & indented continuations together.
      let next = ''
      for (let k = i + 1; k < lines.length; k++) {
        if (lines[k].trim() !== '') {
          next = lines[k]
          break
        }
      }
      const continues =
        !next ||
        /^(?: {2,}|\t)/.test(next) ||
        (hasList && listLine.test(next)) ||
        /^\[[^\]]+\]:\s/.test(next)
      if (!continues && buf.length) {
        blocks.push(buf.join('\n'))
        buf = []
        hasList = false
        continue
      }
    }
    if (!fence && !inMath && listLine.test(line)) hasList = true
    buf.push(line)
  }
  if (buf.length) blocks.push(buf.join('\n'))
  return blocks.length ? blocks : [text]
}

const MarkdownBlock = memo(function MarkdownBlock({
  text,
  links,
  math,
}: {
  text: string
  links: boolean
  math: MathPlugins | null
}) {
  const wantsMath = Boolean(math) && hasMath(text)
  const remarkPlugins = useMemo(
    () => (wantsMath && math ? [remarkGfm, math.remarkMath] : [remarkGfm]),
    [wantsMath, math],
  )
  const rehypePlugins = useMemo(
    () =>
      wantsMath && math
        ? ([[math.rehypeKatex, katexOptions]] as [typeof math.rehypeKatex, typeof katexOptions][])
        : [],
    [wantsMath, math],
  )
  const source = useMemo(() => (wantsMath && math ? mathMarkdown(text) : text), [text, wantsMath, math])
  return (
    <Markdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehypePlugins}
      components={links ? mdComponentsWithLinks : mdComponentsNoLinks}
    >
      {source}
    </Markdown>
  )
})

// Links stay clickable, except inline web citations (those are listed as sources).
// KaTeX + remark-math are loaded lazily only when a message actually contains math.
const Answer = memo(function Answer({
  text,
  links,
  streaming = false,
}: {
  text: string
  links: boolean
  streaming?: boolean
}) {
  const wantsMath = hasMath(text)
  const [math, setMath] = useState<MathPlugins | null>(() => (wantsMath ? peekMath() : null))
  useEffect(() => {
    if (!wantsMath || math) return
    let live = true
    void loadMath().then((m) => live && setMath(m))
    return () => {
      live = false
    }
  }, [wantsMath, math])
  const blocks = useMemo(() => (streaming ? splitMarkdownBlocks(text) : null), [streaming, text])
  return (
    <div className="md">
      {blocks ? (
        blocks.map((block, i) => <MarkdownBlock key={i} text={block} links={links} math={math} />)
      ) : (
        <MarkdownBlock text={text} links={links} math={math} />
      )}
    </div>
  )
})
type RowRect = { top: number; bottom: number; right: number }
// Android's back button closes the open save sheet before anything else.
let closeSheet: (() => void) | null = null
type SaveKind = 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | 'md'
// 저장: the answer as PDF, Word, text or Markdown; its tables as Excel or CSV.
function SaveMenu({
  hasTable,
  save,
}: {
  hasTable: boolean
  save: (kind: SaveKind, body: HTMLElement | null) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    closeSheet = () => setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => {
      closeSheet = null
      window.removeEventListener('keydown', esc)
    }
  }, [open])
  const item = (kind: SaveKind, Icon: typeof FileDown, label: string) => (
    <button
      role="menuitem"
      onClick={() => {
        setOpen(false)
        save(kind, root.current?.closest('article')?.querySelector<HTMLElement>('.reply, .md') ?? null)
      }}
    >
      <Icon aria-hidden="true" />
      {label}
    </button>
  )
  return (
    <div className="save-root" ref={root}>
      <button className="icon" aria-label={T.saveAs} aria-expanded={open} onClick={() => setOpen(true)}>
        <FileDown />
      </button>
      {open &&
        // A bottom sheet, so the list is never hidden behind the composer.
        createPortal(
          <div className="sheet-backdrop" onClick={() => setOpen(false)}>
            <div className="sheet" role="menu" aria-label={T.saveAs} onClick={(e) => e.stopPropagation()}>
              <p className="sheet-title">{T.saveAs}</p>
              {item('pdf', FileText, 'PDF')}
              {item('docx', FileType, 'Word (DOCX)')}
              {hasTable && item('xlsx', FileSpreadsheet, T.xlsxLabel)}
              {hasTable && item('csv', Sheet, T.csvLabel)}
              {item('txt', LetterText, T.txtLabel)}
              {item('md', FileCode, 'Markdown')}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
// A toast can be swiped sideways to dismiss it right away.
function Toast({ text, dismiss }: { text: string; dismiss: () => void }) {
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef(0)
  const release = () => {
    setDragging(false)
    if (Math.abs(dx) > 60) {
      setDx(dx > 0 ? 480 : -480)
      setTimeout(dismiss, 160)
    } else setDx(0)
  }
  return (
    <div
      role="status"
      className={'toast' + (dragging ? ' dragging' : '')}
      style={{ translate: dx + 'px 0', opacity: Math.max(0.15, 1 - Math.abs(dx) / 260) }}
      onPointerDown={(e) => {
        start.current = e.clientX - dx
        setDragging(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => dragging && setDx(e.clientX - start.current)}
      onPointerUp={release}
      onPointerCancel={() => {
        setDragging(false)
        setDx(0)
      }}
    >
      {text}
    </div>
  )
}
function App() {
  useEffect(trackViewport, [])
  const [connection, configure] = useState(loadConnection)
  const [chats, setChats] = useState<Chat[]>([])
  const [vaultReady, setVaultReady] = useState(false)
  const currentChats = useRef(chats)
  const [chat, setChat] = useState<Chat | null>(null)
  const [temp, setTemp] = useState(false)
  const [draft, edit] = useState('')
  const [files, attach] = useState<Attachment[]>([])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  // Settings and its sub-page open as full screens, not popups.
  const [screen, setScreen] = useState<
    'settings' | 'personal' | 'memories' | 'voice' | 'usage' | 'language' | 'mcp' | 'about' | null
  >(null)
  const back = () => {
    setScreen((s) => (s === 'memories' ? 'personal' : s === 'settings' || !s ? null : 'settings'))
  }
  const [pending, setPending] = useState(false)
  const [collapsed, collapse] = useState(false)
  const [drawer, openDrawer] = useState(false)
  const [menu, toggleMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, fail] = useState('')
  const [tool, setTool] = useState<'web' | 'code' | null>(null)
  const [partial, setPartial] = useState('')
  const partialText = useRef('')
  const partialFrame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(partialFrame.current), [])
  const [reading, setReading] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [speaking, setSpeaking] = useState<number | null>(null)
  const [personal, setPersonal] = useState<PersonalSettings>(defaultPersonal)
  const personalRef = useRef(personal)
  personalRef.current = personal
  const [theme, setThemeChoice] = useState<Theme>(readTheme)
  const [textSize, setTextSize] = useState<TextSize>(readTextSize)
  const [lightbox, setLightbox] = useState<Picture | null>(null)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [showJump, setShowJump] = useState(false)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const copiedTimer = useRef<number>(0)
  useEffect(() => () => clearTimeout(copiedTimer.current), [])
  // The whole app reads T at render time, so changing it and re-rendering is enough.
  const [langChoice, setLangChoice] = useState<LangChoice>(readChoice)
  const changeLanguage = (choice: LangChoice) => {
    void saveChoice(choice).then(() => {
      setLangChoice(choice)
      native?.setLanguage?.(lang)
    })
  }
  const [lockOn, setLockOn] = useState(() => Boolean(native?.isLockOn?.()))
  const changeLock = (on: boolean) => {
    if (!native?.setLock) return
    if (on && !native.lockAvailable?.()) return toast(T.needScreenLock)
    native.setLock(on)
  }
  const [notifyOn, setNotifyOn] = useState(() => Boolean(native?.isNotifyOn?.()))
  const changeNotify = (on: boolean) => {
    native?.setNotify?.(on)
  }
  const [selected, select] = useState<Chat | null>(null)
  const [rename, setRename] = useState('')
  const [rowMenu, setRowMenu] = useState<{ chat: Chat; at: RowRect } | null>(null)
  const closeRowMenu = useCallback(() => setRowMenu(null), [])
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null)
  const showRowMenu = (c: Chat, el: Element) => {
    window.getSelection()?.removeAllRanges()
    const r = (el.closest('.recent-row') ?? el).getBoundingClientRect()
    setRowMenu({ chat: c, at: { top: r.top, bottom: r.bottom, right: r.right } })
  }
  // Hold a chat for about half a second to open its menu; moving the finger (scrolling)
  // cancels. A tap opens the chat as before.
  const rowPress = (c: Chat) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return
      const el = e.currentTarget
      if (press.current) clearTimeout(press.current.timer)
      const p = { x: e.clientX, y: e.clientY, fired: false, timer: 0 }
      p.timer = window.setTimeout(() => {
        p.fired = true
        native?.haptic?.('long')
        showRowMenu(c, el)
      }, 450)
      press.current = p
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current
      if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) {
        clearTimeout(p.timer)
        press.current = null
      }
    },
    onPointerUp: () => press.current && clearTimeout(press.current.timer),
    onPointerCancel: () => {
      if (press.current) clearTimeout(press.current.timer)
      press.current = null
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault()
      if (press.current) clearTimeout(press.current.timer)
      press.current = { x: 0, y: 0, timer: 0, fired: true }
      showRowMenu(c, e.currentTarget)
    },
    onClick: () => {
      const held = press.current?.fired
      press.current = null
      if (!held && !rowMenu) switchTo(c)
    },
  })
  const [notice, notify] = useState('')
  const timer = useRef<number>(0)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const request = useRef<AbortController | null>(null)
  const menuBox = useRef<HTMLDivElement>(null)
  const connected = Boolean(connection.key)
  const toast = (msg: string) => {
    notify(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 3500)
  }
  const close = () => {
    setDialog(null)
    setPending(false)
  }
  const open = (d: Dialog) => {
    setDialog(d)
    toggleMenu(false)
    openDrawer(false)
  }
  const stop = () => {
    request.current?.abort()
    request.current = null
    setBusy(false)
    native?.setInferring?.(false, '')
  }
  const switchTo = (next: Chat | null, temporary = false) => {
    stop()
    setChat(next)
    setTemp(temporary)
    edit('')
    attach([])
    setEditing(null)
    silence()
    fail('')
    openDrawer(false)
    toggleMenu(false)
    close()
  }
  // Load the encrypted history once; move chats saved by older versions into it.
  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const saved = await loadPersonal().catch(() => defaultPersonal)
        if (live) setPersonal(saved)
        let list = await loadChats()
        remember(list)
        const legacy = read<Chat[]>('chats', [])
        const known = new Set(list.map((c) => c.id))
        // Chats started while the history was still loading come first.
        const fresh = currentChats.current.filter((c) => !known.has(c.id))
        list = [...fresh, ...list, ...legacy.filter((c) => !known.has(c.id))]
        if (fresh.length || legacy.length) await saveChats(list)
        if (legacy.length) localStorage.removeItem('dgpt-chats')
        void sweep(list).catch(() => {})
        void navigator.storage?.persist?.()
        if (!live) return
        currentChats.current = list
        setChats(list)
        const openId = native?.takeOpenChat?.()
        if (openId) {
          const hit = list.find((c) => c.id === openId)
          if (hit) setChat(hit)
        }
        setVaultReady(true)
      } catch (err) {
        // Temporary lock waits in vault.ts. A Keystore failure means old data can never
        // be decrypted, so reset the vault to make the app usable again.
        if ((err as Error).message === 'keystore') {
          try {
            await wipe()
            if (live) {
              remember([])
              currentChats.current = []
              setChats([])
              setVaultReady(true)
              toast(T.historyReset)
            }
          } catch {
            if (live) toast(T.historyFailed)
          }
        } else if (live) toast(T.historyFailed)
      }
    })()
    return () => {
      live = false
    }
  }, [])
  // If the page started while locked, load the saved connection after authentication.
  useEffect(() => {
    if (!native?.getConfig) return
    const refresh = () => {
      const next = loadConnection()
      if (next.key) configure((prev) => (prev.key ? prev : next))
    }
    window.addEventListener('dgpt-unlocked', refresh)
    return () => window.removeEventListener('dgpt-unlocked', refresh)
  }, [])
  // Photos stay encrypted on disk until their chat is opened.
  useEffect(() => {
    if (!chat || !chat.messages.some((m) => m.images?.some((p) => p.id && !p.data))) return
    let live = true
    void hydrate(chat)
      .then((full) => {
        if (!live) return
        setChat((c) => (c?.id === full.id && c.messages.length === full.messages.length ? full : c))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [chat])
  const update = (list: Chat[]) => {
    currentChats.current = list
    setChats(list)
    if (!vaultReady) return
    saveChats(list).catch(() => toast(T.saveFailedStorage))
  }
  const save = (next: Chat) => {
    setChat(next)
    if (!temp && !next.demo) update([next, ...currentChats.current.filter((c) => c.id !== next.id)])
  }
  const branch = (index: number) => {
    if (!chat || chat.demo || temp || busy || editing !== null) return
    const next: Chat = {
      id: crypto.randomUUID(),
      saved: false,
      demo: false,
      updatedAt: Date.now(),
      title: T.branched + ' · ' + chat.title,
      messages: chat.messages.slice(0, index + 1),
    }
    silence()
    fail('')
    save(next)
    input.current?.focus()
    toast(T.branchReady)
  }
  const modify = (next: Chat) => {
    if (chat?.id === next.id) setChat(next)
    update(currentChats.current.map((c) => (c.id === next.id ? next : c)))
    close()
  }
  // Show an answer in its chat without pulling the user back if they moved on.
  const settle = (done: Chat, keep: boolean) => {
    setChat((c) => (c?.id === done.id ? done : c))
    if (keep) update([done, ...currentChats.current.filter((c) => c.id !== done.id)])
  }
  const changePersonal = (next: PersonalSettings, done = false) => {
    personalRef.current = next
    setPersonal(next)
    savePersonal(next).catch(() => toast(T.settingsSaveFailed))
    if (done) toast(T.instructionsSaved)
  }
  const [locating, setLocating] = useState(false)
  const cancelLocation = useRef<() => void>(() => {})
  useEffect(() => () => cancelLocation.current(), [])
  const changePlace = (place: Place) => {
    cancelLocation.current()
    if (place !== 'phone') {
      changePersonal({ ...personalRef.current, place, phonePlace: undefined })
      return
    }
    if (!native?.locate) return toast(T.phoneOnly)
    setLocating(true)
    const timeout = window.setTimeout(() => window.dgptLocated?.(null), 30000)
    cancelLocation.current = () => {
      clearTimeout(timeout)
      native?.cancelLocate?.()
      window.dgptLocated = undefined
      setLocating(false)
      cancelLocation.current = () => {}
    }
    window.dgptLocated = (json) => {
      cancelLocation.current()
      try {
        const data = JSON.parse(json || 'null')
        if (!data?.city || typeof data.city !== 'string') throw new Error()
        const phonePlace = {
          city: data.city,
          region: data.region || '',
          label: data.label || data.city,
          country: data.country,
        }
        changePersonal({ ...personalRef.current, place, phonePlace })
      } catch {
        toast(T.locateFailed)
      }
    }
    try {
      native.locate()
    } catch {
      window.dgptLocated?.(null)
    }
  }

  const silence = () => {
    native?.silence?.()
    if (!native) window.speechSynthesis?.cancel()
    setSpeaking(null)
  }
  const speak = (i: number, text: string) => {
    if (speaking === i) return silence()
    const plain = speakable(text)
    setSpeaking(i)
    if (native?.speak) return native.speak(plain)
    if (!window.speechSynthesis) {
      setSpeaking(null)
      return toast(T.noSpeech)
    }
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(plain)
    u.lang = locale()
    u.onend = u.onerror = () => setSpeaking(null)
    window.speechSynthesis.speak(u)
  }
  const exportAnswer = async (kind: SaveKind, i: number, m: Message, body: HTMLElement | null) => {
    // A report is titled by the question it answers.
    const question = chat!.messages[i - 1]?.content.split('\n')[0].slice(0, 60)
    const title = question || chat!.title
    if (!body) return
    if (kind === 'pdf') {
      toast(native ? T.pickPdfNative : T.pickPdfBrowser)
      return printPdf(title, reportHtml(title, body, m.model, m.sources))
    }
    try {
      const markdown = '# ' + title + '\n\n' + flattenFiles(shown(m)) + '\n'
      const file = await makeFile(kind, title, fileName(title, kind), body, m, markdown)
      saveBytes(file.name, file.mime, file.bytes)
    } catch (e) {
      toast((e as Error).message)
    }
  }
  // 열기 and 저장 on a file card in an answer.
  const useFile = async (
    part: FilePartView,
    m: Message,
    body: HTMLElement | null,
    action: 'open' | 'save',
  ) => {
    if (!body) return
    const title = part.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')
    if (part.ext === 'pdf') {
      if (action === 'save') toast(native ? T.pickPdfNative : T.pickPdfBrowser)
      return printPdf(title, reportHtml(title, body, m.model))
    }
    try {
      const file = await makeFile(part.ext, title, part.name, body, m, part.body + '\n', true)
      if (action === 'save') return saveBytes(file.name, file.mime, file.bytes)
      if (!openBytes(file.name, file.mime, file.bytes)) toast(T.noViewer)
    } catch (e) {
      toast((e as Error).message)
    }
  }
  const exportChat = async (c: Chat) => {
    const text = exportText(await hydrate(c).catch(() => c))
    close()
    if (native?.share) return native.share(text)
    try {
      if (navigator.share) return await navigator.share({ title: c.title, text })
    } catch {
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      toast(T.chatCopied)
    } catch {
      toast(T.exportFailed)
    }
  }
  const addFiles = async (picked: File[]) => {
    const room = maxFiles - files.length
    if (picked.length > room) toast(T.maxFiles(maxFiles))
    const added: Attachment[] = []
    let problem = ''
    setReading(true)
    for (const f of picked.slice(0, Math.max(room, 0))) {
      try {
        const item = await readAttachment(f)
        const dup = (x: Attachment) =>
          item.image
            ? x.image?.data === item.image.data && x.name === item.name
            : x.name === item.name && x.text === item.text
        if (!files.some(dup) && !added.some(dup)) added.push(item)
      } catch (err) {
        problem ||= attachError(err)
      }
    }
    setReading(false)
    // A photo just taken sits unencrypted in the app cache; it is no longer needed.
    native?.clearCaptures?.()
    if (problem) toast(problem)
    if (added.length) {
      attach((now) => [...now, ...added].slice(0, maxFiles))
      input.current?.focus()
    }
  }
  const startEdit = async (i: number) => {
    if (!chat || busy) return
    const m = (await hydrate(chat).catch(() => chat)).messages[i]
    if (m?.role !== 'user') return
    edit(m.content)
    attach([
      ...(m.images ?? []).filter((p) => p.data).map((p) => ({ name: p.name, image: p })),
      ...(m.files ?? []).map((f) => ({ name: f.name, text: f.text })),
    ])
    setEditing(i)
    input.current?.focus()
  }
  const choose = (text: string) => {
    if (chat?.demo) switchTo(null)
    edit(text + draft)
    close()
    input.current?.focus()
  }
  // Dark mode: follow the phone unless the user picked light or dark. Applied before
  // the first paint so a dark phone never flashes white.
  useLayoutEffect(() => {
    write('theme', theme)
    const query = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && (native?.isNight?.() ?? query.matches))
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', dark ? '#16181d' : '#ffffff')
      native?.setTheme?.(dark, theme === 'system')
    }
    apply()
    window.dgptTheme = apply
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [theme])
  useLayoutEffect(() => {
    write('text-size', textSize)
    document.documentElement.dataset.textSize = textSize
  }, [textSize])
  // Text, photos and PDFs shared from other apps start a new message.
  const takeShared = useRef<() => void>(() => {})
  takeShared.current = () => {
    const raw = native?.takeShared?.()
    if (!raw) return
    try {
      const { text, files: shared, error } = JSON.parse(raw) as {
        error?: string
        text?: string
        files?: { name: string; type: string; data: string }[]
      }
      if (error) return toast(error === 'count' ? T.maxFiles(maxFiles) : T.tooBig)
      if (chat?.demo || busy) switchTo(null)
      close()
      openDrawer(false)
      setScreen(null)
      if (text) edit((d) => (d ? d + '\n' : '') + text)
      const list = (shared ?? []).map(
        (f) => new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type }),
      )
      if (list.length) void addFiles(list)
      else input.current?.focus()
    } catch {
      toast(T.sharedFailed)
    }
  }
  useEffect(() => {
    window.dgptShared = () => takeShared.current()
    window.dgptSpoken = () => setSpeaking(null)
    window.dgptSaved = (state) => {
      if (state === 'ok') toast(T.fileSaved)
      else if (state === 'fail') toast(T.fileSaveFailed)
    }
    window.dgptLock = (ok, on) => {
      if (ok) {
        setLockOn(on)
        toast(on ? T.lockOn : T.lockOff)
      } else toast(T.lockUnchanged)
    }
    window.dgptNotify = (ok, on, silent) => {
      setNotifyOn(on)
      if (silent) return
      if (ok) toast(on ? T.notifyOn : T.notifyOff)
      else toast(T.notifyNeedPerm)
    }
    window.dgptOpenChat = (cid) => {
      const hit = currentChats.current.find((c) => c.id === cid)
      if (!hit) return
      native?.takeOpenChat?.()
      setChat(hit)
      setTemp(false)
      setScreen(null)
      openDrawer(false)
      close()
    }
    takeShared.current()
  }, [])
  // Quietly check GitHub Releases once on launch (Android only, rate-limited to every 12h).
  useEffect(() => {
    if (!native?.checkUpdate) return
    let live = true
    const wait = window.setTimeout(() => {
      void checkForUpdate(false)
        .then((info) => {
          if (!live || !info) return
          setUpdateInfo(info)
          setDialog((d) => d ?? 'update')
        })
        .catch(() => {})
    }, 900)
    return () => {
      live = false
      clearTimeout(wait)
    }
  }, [])
  const runManualUpdateCheck = async () => {
    if (checkingUpdate) return
    setCheckingUpdate(true)
    try {
      const info = await checkForUpdate(true)
      if (info) {
        setUpdateInfo(info)
        open('update')
      } else {
        toast(T.upToDate(appVersion))
      }
    } catch {
      toast(T.updateFailed)
    } finally {
      setCheckingUpdate(false)
    }
  }
  useEffect(() => {
    const layout = matchMedia('(max-width: 800px)')
    const onResize = () => {
      if (!layout.matches) openDrawer(false)
    }
    layout.addEventListener('change', onResize)
    return () => layout.removeEventListener('change', onResize)
  }, [])
  useEffect(() => {
    const outside = (e: Event) => {
      if (!menuBox.current?.contains(e.target as Node)) toggleMenu(false)
    }
    // Only chat messages and form fields can be selected/copied; UI chrome never triggers text drag.
    const allowSelect = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : (target as Node | null)?.parentElement
      if (!el) return false
      if (el.closest('input, textarea')) return true
      if (el.closest('.code-head, button')) return false
      return Boolean(el.closest('.user, .md'))
    }
    const blockSelect = (e: Event) => {
      if (!allowSelect(e.target)) e.preventDefault()
    }
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        openDrawer(false)
        toggleMenu(false)
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        open('search')
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keys)
    document.addEventListener('selectstart', blockSelect)
    document.addEventListener('contextmenu', blockSelect)
    document.addEventListener('dragstart', blockSelect)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keys)
      document.removeEventListener('selectstart', blockSelect)
      document.removeEventListener('contextmenu', blockSelect)
      document.removeEventListener('dragstart', blockSelect)
    }
  }, [])
  // Mobile edge-swipe right opens the sidebar drawer; swipe left closes it (passive, zero scroll lag).
  const swipeState = useRef<{ drawer: boolean; blocked: boolean }>({ drawer: false, blocked: false })
  swipeState.current = { drawer, blocked: Boolean(dialog || screen || lightbox || rowMenu) }
  useEffect(() => {
    const mobile = matchMedia('(max-width: 800px)')
    let startX = 0
    let startY = 0
    let active = false
    const onStart = (e: TouchEvent) => {
      if (!mobile.matches || e.touches.length !== 1 || swipeState.current.blocked) return
      const t = e.touches[0]
      if (!swipeState.current.drawer && t.clientX > 28) return
      startX = t.clientX
      startY = t.clientY
      active = true
    }
    const onEnd = (e: TouchEvent) => {
      if (!active || !e.changedTouches.length) return
      active = false
      const t = e.changedTouches[0]
      const dx = t.clientX - startX
      const dy = t.clientY - startY
      if (Math.abs(dx) < 54 || Math.abs(dx) < Math.abs(dy) * 1.5) return
      if (!swipeState.current.drawer && dx > 0) openDrawer(true)
      else if (swipeState.current.drawer && dx < 0) openDrawer(false)
    }
    const onCancel = () => {
      active = false
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchend', onEnd, { passive: true })
    document.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onCancel)
    }
  }, [])
  useEffect(() => {
    window.dgptBack = () => {
      if (closeSheet) closeSheet()
      else if (overlay.close) overlay.close()
      else if (dialog) close()
      else if (screen) back()
      else if (drawer) openDrawer(false)
      else if (menu) toggleMenu(false)
      else if (chat || temp) switchTo(null)
      else native?.background()
    }
  })
  const shownChat = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el) return
    // Jump immediately before paint when opening another chat; glide only on new messages.
    const same = shownChat.current === chat?.id
    shownChat.current = chat?.id
    if (!same) {
      atBottom.current = true
      setShowJump(false)
      el.scrollTop = el.scrollHeight
      return
    }
    // A board answer arrives in one batch. Start at the first notice unless the reader scrolled away.
    if (atBottom.current && !busy && chat?.messages.at(-1)?.noticeHeading) {
      const answer = el.querySelector('article:last-child .notice-answer')
      if (answer) {
        el.scrollTop += answer.getBoundingClientRect().top - el.getBoundingClientRect().top - 56
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        return
      }
    }
    if (atBottom.current) el.scrollTop = el.scrollHeight
  }, [chat?.id, chat?.messages.length, busy, failure])
  useEffect(() => {
    const el = scroll.current
    if (!el) return
    let raf = 0
    const observer = new ResizeObserver(() => {
      if (!atBottom.current || raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (atBottom.current) el.scrollTop = el.scrollHeight
      })
    })
    observer.observe(el)
    // Streaming answers grow the column, not the scroller.
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [chat?.id])
  const submit = async (config = connection, retry = false, typed?: string) => {
    if (request.current) return
    const own = typed === undefined
    const images = own ? files.flatMap((f) => (f.image ? [f.image] : [])) : []
    const docs = own ? files.flatMap((f) => (f.text ? [{ name: f.name, text: f.text }] : [])) : []
    const text = (typed ?? draft).trim()
    if (!text && !images.length && !docs.length && !retry) {
      input.current?.focus()
      return
    }
    if (!config.key) {
      setPending(!retry)
      open('api')
      return
    }
    const fresh = !chat
    const all = (chat ? await hydrate(chat).catch(() => chat) : null)?.messages ?? []
    // Editing a sent message drops it and everything after it.
    const previous = editing !== null && own && !retry ? all.slice(0, editing) : all
    const messages: Message[] = retry
      ? previous.slice(0, previous.at(-1)?.role === 'assistant' ? -1 : undefined)
      : [
          ...previous,
          {
            role: 'user',
            content: text,
            ...(docs.length ? { files: docs } : {}),
            ...(images.length ? { images, imageNames: images.map((p) => p.name) } : {}),
          },
        ]
    const next: Chat = {
      ...(chat ?? {
        id: crypto.randomUUID(),
        title: (text || files[0]?.name || T.newChat).split('\n')[0].slice(0, 60),
        saved: false,
        demo: false,
      }),
      updatedAt: Date.now(),
      messages,
    }
    if (!retry && own) {
      edit('')
      attach([])
      setEditing(null)
    }
    atBottom.current = true
    setShowJump(false)
    silence()
    save(next)
    fail('')
    setBusy(true)
    native?.maybeAskNotify?.()
    native?.setInferring?.(true, next.title)
    setTool(null)
    partialText.current = ''
    setPartial('')
    const startedAt = Date.now()
    const controller = new AbortController()
    request.current = controller
    const keep = !temp && !next.demo
    const profile = personalRef.current
    try {
      const answer = await ask(config, messages, profile.style ?? 0, controller, {
        personal: temp ? { ...profile, mcp: [] } : profile,
        onText: (t) => {
          if (request.current !== controller) return
          partialText.current = t
          if (!partialFrame.current) {
            partialFrame.current = requestAnimationFrame(() => {
              partialFrame.current = 0
              if (request.current === controller) setPartial(partialText.current)
            })
          }
        },
        onTool: (mode) => {
          if (request.current === controller) setTool(mode)
        },
      })
      if (request.current !== controller) return
      const now = Date.now()
      const done: Chat = {
        ...next,
        updatedAt: now,
        messages: [
          ...messages,
          {
            role: 'assistant',
            content: answer.content,
            model: answer.noticeHeading && !answer.summarized ? '대구대학교' : config.model,
            ...(answer.noticeHeading ? { noticeHeading: answer.noticeHeading } : {}),
            at: now,
            durationMs: now - startedAt,
            ...(answer.sources.length ? { sources: answer.sources } : {}),
            ...(profile.followUps && answer.next.length ? { next: answer.next } : {}),
            ...(answer.actions.length ? { actions: answer.actions } : {}),
            ...(answer.links.length ? { links: answer.links } : {}),
          },
        ],
      }
      settle(done, keep)
      const preview = flattenFiles(answer.content, false)
        .replace(/[#*_`>~[\]()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220)
      native?.notifyAnswer?.(done.id, done.title, preview, false)
      if (answer.memory.length && profile.memoryOn) {
        const known = personalRef.current.memories ?? []
        const added = answer.memory.filter((m) => !known.includes(m))
        if (added.length) {
          changePersonal({ ...personalRef.current, memories: [...known, ...added].slice(-50) })
          toast(T.remembered(added.join(', ')))
        }
      }
      // Name a new chat after its first answer, unless the user renamed it meanwhile.
      if (fresh && keep && text && !answer.noticeHeading)
        void nameChat(config, text, answer.content)
          .then((title) => {
            const current = currentChats.current.find((c) => c.id === done.id)
            if (!title || !current || current.title !== next.title) return
            const named = { ...current, title }
            update(currentChats.current.map((c) => (c.id === named.id ? named : c)))
            setChat((c) => (c?.id === named.id ? { ...c, title } : c))
          })
          .catch(() => {})
    } catch (e) {
      // Stopping keeps what had already arrived.
      const stopped = controller.signal.aborted && controller.signal.reason !== 'timeout'
      const got = extract(partialText.current, true).content
      if (stopped && got)
        settle(
          { ...next, messages: [...messages, { role: 'assistant', content: got, model: config.model }] },
          keep,
        )
      else if (request.current === controller) {
        fail((e as Error).message)
        native?.notifyAnswer?.(next.id, next.title, '', true)
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
        native?.setInferring?.(false, '')
      }
      cancelAnimationFrame(partialFrame.current)
      partialFrame.current = 0
      partialText.current = ''
      setPartial('')
      setTool(null)
    }
  }
  const setup = (entered: Connection, remember: boolean) => {
    let config = entered
    // Hand the typed key to Java; from here on the page keeps only the placeholder.
    if (native?.setKey) {
      if (!config.key) native.setKey('')
      else if (config.key !== nativeKey) {
        if (!native.setKey(config.key)) throw Error(T.keySaveFailed)
        config = { ...config, key: nativeKey }
      }
    }
    const stored = saveConnection(config, remember)
    if (!stored && native) {
      if (!config.key) {
        toast(T.keyDeleteUnknown)
        close()
        return
      }
      throw Error(T.settingsSaveFailedStorage)
    }
    if (!config.key) stop()
    configure(config)
    if (config.key && (config.models.length > 1 || pending)) {
      open('models')
      return
    }
    close()
    toast(!stored ? T.sessionOnly : config.key ? T.apiSaved : T.apiDisconnected)
  }
  const copy = async (text: string, idx?: number, msg = T.answerCopied) => {
    try {
      await navigator.clipboard.writeText(text)
      native?.haptic?.('ok')
      if (idx !== undefined) {
        setCopiedIdx(idx)
        clearTimeout(copiedTimer.current)
        copiedTimer.current = window.setTimeout(() => setCopiedIdx(null), 1600)
      }
      toast(msg)
    } catch {
      toast(T.copyManually)
    }
  }
  const chatGroups = useMemo(() => groupChats(chats), [chats, langChoice])
  const streamingText = useMemo(() => {
    if (!busy || !partial) return ''
    const raw = extract(partial, true).content
    return raw && tool === 'web' ? withoutCitations(raw) : raw
  }, [busy, partial, tool])
  const msgHandlers = useRef({
    copy,
    startEdit,
    useFile,
    toast,
    speak,
    branch,
    exportAnswer,
    submit,
    connection,
  })
  msgHandlers.current = {
    copy,
    startEdit,
    useFile,
    toast,
    speak,
    branch,
    exportAnswer,
    submit,
    connection,
  }
  const renderedMessages = useMemo(() => {
    if (!chat) return null
    return chat.messages.map((m, i) =>
      m.role === 'user' ? (
        <div key={i} className="user-turn">
          {!!(m.files?.length || m.imageNames?.length) && (
            <Cards
              preview={setLightbox}
              items={[
                ...(m.images?.map((p) => ({ name: p.name, image: p })) ??
                  (m.imageNames ?? []).map((name) => ({ name }))),
                ...(m.files ?? []),
              ]}
            />
          )}
          {m.content && <div className="user">{m.content}</div>}
          {(!chat.demo && !busy) || m.content ? (
            <div className="user-actions">
              {m.content && (
                <button
                  className={'icon edit' + (copiedIdx === i ? ' active' : '')}
                  onClick={() => void msgHandlers.current.copy(m.content, i, T.questionCopied)}
                  aria-label={T.copyQuestion}
                  title={T.copyQuestion}
                >
                  {copiedIdx === i ? <Check /> : <Copy />}
                </button>
              )}
              {!chat.demo && !busy && (
                <button
                  className="icon edit"
                  onClick={() => void msgHandlers.current.startEdit(i)}
                  aria-label={T.editQuestion}
                  title={T.editQuestion}
                >
                  <Pencil />
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <article key={i}>
          <div className="byline">
            <img src="/mark.svg" alt="" />
            DGPT
            <small>
              {m.model}
              {m.durationMs != null && m.durationMs >= 200
                ? (m.model ? ' · ' : '') + T.elapsedSec((m.durationMs / 1000).toFixed(1))
                : ''}
            </small>
          </div>
          {m.noticeHeading ? (
            <div className="md notice-answer">
              <p>{m.noticeHeading}</p>
              {m.sources?.map((src, j) => (
                <div key={src.url}>
                  {src.posted && (
                    <strong>
                      {j + 1}. {src.title}
                    </strong>
                  )}
                  {src.summary && <p>{src.summary}</p>}
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    title={src.url}
                    aria-label={src.posted ? src.title + ' 원문 열기' : src.title}
                  >
                    {src.posted
                      ? ['대구대 공지 원문', src.category, src.posted].filter(Boolean).join(' · ')
                      : src.title}
                    <ArrowUpRight aria-hidden="true" />
                  </a>
                  {!!src.attachments?.length && (
                    <details className="notice-files">
                      <summary>{'첨부 ' + src.attachments.length + '개'}</summary>
                      {src.attachments.map((f) => (
                        <a key={f.url} href={f.url} target="_blank" rel="noreferrer">
                          {f.name}
                          <ArrowUpRight aria-hidden="true" />
                        </a>
                      ))}
                    </details>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <Reply
              text={shown(m)}
              links={!m.sources?.length}
              at={m.at}
              use={
                chat.demo
                  ? undefined
                  : (part, body, action) => void msgHandlers.current.useFile(part, m, body, action)
              }
            />
          )}
          {!!m.actions?.length && (
            <ActionCards actions={m.actions} toast={(msg) => msgHandlers.current.toast(msg)} />
          )}
          {!!m.links?.length && (
            <div className="campus-links">
              {m.links.map((id) => {
                const x = findService(id)
                return (
                  x && (
                    <a
                      key={id}
                      href={x.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={T.openService(serviceName(x))}
                    >
                      <School />
                      {serviceName(x)}
                      <ArrowUpRight />
                    </a>
                  )
                )
              })}
            </div>
          )}
          {!m.noticeHeading && !!m.sources?.length && (
            <div className="sources">
              <span>{T.sources}</span>
              {m.sources.map((src, j) => (
                <a key={src.url} href={src.url} target="_blank" rel="noreferrer" title={src.url}>
                  <b>{j + 1}</b>
                  <span>{src.title}</span>
                  <small>{hostOf(src.url)}</small>
                </a>
              ))}
            </div>
          )}
          <div className="actions">
            <button
              className={'icon' + (copiedIdx === i ? ' active' : '')}
              onClick={() => void msgHandlers.current.copy(flattenFiles(shown(m)), i)}
              aria-label={T.copyAnswer}
            >
              {copiedIdx === i ? <Check /> : <Copy />}
            </button>
            <button
              className={'icon' + (speaking === i ? ' active' : '')}
              onClick={() => msgHandlers.current.speak(i, flattenFiles(shown(m), false))}
              aria-label={speaking === i ? T.stopReading : T.readAloud}
            >
              {speaking === i ? <VolumeX /> : <Volume2 />}
            </button>
            {!temp && !chat.demo && !busy && editing === null && (
              <button
                className="icon"
                onClick={() => msgHandlers.current.branch(i)}
                aria-label={T.branch}
                title={T.branch}
              >
                <GitBranch />
              </button>
            )}
            <SaveMenu
              hasTable={/^\s*\|.*\|\s*$/m.test(m.content)}
              save={(kind, body) => void msgHandlers.current.exportAnswer(kind, i, m, body)}
            />
            {!chat.demo && i === chat.messages.length - 1 && !busy && (
              <button
                className="icon"
                onClick={() => void msgHandlers.current.submit(msgHandlers.current.connection, true)}
                aria-label={T.regenerate}
              >
                <RotateCcw />
              </button>
            )}
          </div>
          {!chat.demo &&
            personal.followUps &&
            i === chat.messages.length - 1 &&
            !busy &&
            !!m.next?.length && (
              <div className="follow-ups">
                {m.next.map((q) => (
                  <button
                    key={q}
                    onClick={() => void msgHandlers.current.submit(msgHandlers.current.connection, false, q)}
                  >
                    {q}
                    <ArrowUpRight size={15} />
                  </button>
                ))}
              </div>
            )}
        </article>
      ),
    )
  }, [chat, busy, temp, editing, speaking, copiedIdx, personal.followUps, langChoice])
  const sidebar = (
    <>
      <div className="brand-row">
        <button className="brand" onClick={() => switchTo(null)}>
          <img src="/mark.svg" alt="" />
          DGPT
        </button>
        <button className="icon wide" title={T.collapseSidebar} onClick={() => collapse(true)}>
          <PanelLeft />
        </button>
        <button className="icon narrow" onClick={() => openDrawer(false)} aria-label={T.closeMenu}>
          <X />
        </button>
      </div>
      <nav>
        <button className="new" onClick={() => switchTo(null)}>
          <Plus size={20} />
          {T.newChat}
        </button>
        <button onClick={() => open('search')}>
          <Search />
          {T.tSearch}
        </button>
        <button onClick={() => open('bookmarks')}>
          <Bookmark />
          {T.tBookmarks}
        </button>
        <button onClick={() => open('prompts')}>
          <LayoutGrid />
          {T.tPrompts}
        </button>
      </nav>
      <div className="recent">
        {!chats.length ? (
          <>
            <h3>{T.recent}</h3>
            <p>{T.noChats}</p>
          </>
        ) : (
          chatGroups.map((group) => (
            <div key={group.label} className="recent-group">
              <h3>{group.label}</h3>
              {group.items.map((c) => (
                <div
                  key={c.id}
                  className={
                    'recent-row' +
                    (chat?.id === c.id ? ' current' : '') +
                    (rowMenu?.chat.id === c.id ? ' pressed' : '')
                  }
                >
                  <button {...rowPress(c)} aria-haspopup="menu">
                    {c.saved ? <Bookmark /> : <MessageSquare />}
                    <span>{c.title}</span>
                  </button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
      {rowMenu && (
        <Suspense fallback={null}>
        <PopMenu at={rowMenu.at} label={T.tChat} onClose={closeRowMenu}>
          <button
            role="menuitem"
            onClick={() => {
              select(rowMenu.chat)
              setRename(rowMenu.chat.title)
              setRowMenu(null)
              setDialog('rename')
            }}
          >
            <Pencil />
            {T.rename}
          </button>
          <button
            role="menuitem"
            disabled={busy}
            onClick={() => {
              setRowMenu(null)
              modify({ ...rowMenu.chat, saved: !rowMenu.chat.saved })
            }}
          >
            <Bookmark />
            {rowMenu.chat.saved ? T.unbookmark : T.bookmark}
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setRowMenu(null)
              void exportChat(rowMenu.chat)
            }}
          >
            <Share2 />
            {T.exportChat}
          </button>
          <hr />
          <button
            role="menuitem"
            className="danger-text"
            onClick={() => {
              select(rowMenu.chat)
              setRowMenu(null)
              setDialog('delete')
            }}
          >
            <Trash2 />
            {T.deleteChat}
          </button>
        </PopMenu>
        </Suspense>
      )}
      <nav className="bottom">
        {!native && !matchMedia('(display-mode: standalone)').matches && (
          <button onClick={() => open('install')}>
            <Download />
            {T.tInstall}
          </button>
        )}
        <button
          onClick={() => {
            openDrawer(false)
            setScreen('settings')
          }}
        >
          <Settings />
          {T.settings}
        </button>
      </nav>
    </>
  )
  return (
    <div className={'shell' + (collapsed ? ' collapsed' : '') + (drawer ? ' drawer' : '')}>
      {drawer && <button className="scrim" aria-label={T.outsideMenu} onClick={() => openDrawer(false)} />}
      <aside inert={!!screen}>{sidebar}</aside>
      <main inert={drawer || !!screen}>
        <header>
          <button className="icon narrow" aria-label={T.openMenu} onClick={() => openDrawer(true)}>
            <Menu />
          </button>
          {collapsed && (
            <button className="icon wide" title={T.expandSidebar} onClick={() => collapse(false)}>
              <PanelLeft />
            </button>
          )}
          <div className="model" ref={menuBox}>
            <button
              className="model-btn"
              onClick={() => (connected ? open('models') : toggleMenu(!menu))}
              aria-expanded={menu}
            >
              <span>{(connected && connection.model) || 'DGPT'}</span>
              <ChevronDown size={17} />
            </button>
            {menu && (
              <div className="popover model-options">
                <button onClick={() => open('api')}>
                  <KeyRound />
                  {T.apiModelSetup}
                </button>
                <button onClick={() => switchTo(demoChat())}>
                  <MessageSquare />
                  {T.viewDemo}
                </button>
              </div>
            )}
          </div>
          <div className="grow" />
          {/* Once connected, the key is managed in 설정 → API 연결 설정. */}
          {!connected && (
            <button className="connect" onClick={() => open('api')}>
              <KeyRound size={16} />
              {T.connectApi}
            </button>
          )}
          {chat && !temp && !chat.demo ? (
            <button
              className={'icon' + (chat.saved ? ' active' : '')}
              aria-label={chat.saved ? T.unbookmark : T.bookmark}
              disabled={busy}
              onClick={() => modify({ ...chat, saved: !chat.saved })}
            >
              <Bookmark fill={chat.saved ? 'currentColor' : 'none'} />
            </button>
          ) : (
            !chat && (
              <button
                className={'icon' + (temp ? ' active' : '')}
                title={T.tempChat}
                aria-label={T.tempChat}
                aria-pressed={temp}
                onClick={() => setTemp(!temp)}
              >
                <MessageCircleDashed />
              </button>
            )
          )}
          {chat && (
            <button className="icon" title={T.newChat} onClick={() => switchTo(null)}>
              <SquarePen />
            </button>
          )}
        </header>

        <div className={'workspace' + (chat ? ' conversation' : '')}>
          {chat ? (
            <div
              className="transcript"
              ref={scroll}
              onScroll={({ currentTarget: el }) => {
                const dist = el.scrollHeight - el.scrollTop - el.clientHeight
                atBottom.current = dist < 40
                setShowJump(dist > 140)
              }}
            >
              <section key={chat.id} className="column" aria-live="polite">
                {(temp || chat.demo) && <p className="banner">{temp ? T.tempNote : T.demoNote}</p>}
                {renderedMessages}
                {busy && streamingText ? (
                  <article className="streaming">
                    <div className="byline">
                      <img src="/mark.svg" alt="" />
                      DGPT<small>{connection.model}</small>
                    </div>
                    <Reply streaming text={streamingText} links={tool !== 'web'} />
                  </article>
                ) : (
                  busy && (
                    <div className="loading">
                      <img src="/mark.svg" alt="" />
                      {tool === 'web' ? T.searchingWeb : tool === 'code' ? T.runningCode : T.preparing}
                    </div>
                  )
                )}
                {!busy && chat.messages.at(-1)?.role === 'user' && (
                  <div className="error">
                    <p>{failure || T.noAnswer}</p>
                    <button onClick={() => void submit(connection, true)}>
                      <RotateCcw size={15} />
                      {T.retry}
                    </button>
                    <button onClick={() => open('api')}>{T.apiSettings}</button>
                  </div>
                )}
              </section>
            </div>
          ) : (
            <div className="welcome" key={temp ? 'temp' : 'new'}>
              <h1>{temp ? T.tempChat : T.greeting}</h1>
              {temp && <p>{T.tempNotSaved}</p>}
            </div>
          )}
          <div className="column compose-area">
            {chat && showJump && (
              <button
                type="button"
                className="jump-bottom"
                aria-label={T.scrollBottom}
                title={T.scrollBottom}
                onClick={() => {
                  atBottom.current = true
                  setShowJump(false)
                  scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'smooth' })
                }}
              >
                <ArrowDown size={18} />
              </button>
            )}
            {chat?.demo ? (
              <button className="primary" onClick={() => switchTo(null)}>
                {T.startNewChat}
                <ArrowUpRight size={17} />
              </button>
            ) : (
              <Composer
                {...{ draft, edit, input, busy, stop, files, attach, toast, reading }}
                preview={setLightbox}
                effort={personal.effort}
                changeEffort={(effort) => changePersonal({ ...personalRef.current, effort })}
                add={(picked) => void addFiles(picked)}
                editing={editing !== null}
                cancelEdit={() => {
                  setEditing(null)
                  edit('')
                  attach([])
                }}
                submit={() => void submit()}
              />
            )}
          </div>
          {!chat && (
            <div className="chips">
              {prompts.slice(0, 4).map(({ name, icon: Icon, color, text }) => (
                <button key={name} onClick={() => choose(text)}>
                  <Icon color={color} size={18} />
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
        <footer>{T.disclaimer}</footer>
      </main>
      {screen && (
      <Suspense fallback={null}>
      {screen === 'settings' && (
        <Page title={T.settings} back={() => setScreen(null)}>
          <SettingsView
            api={() => open('api')}
            active={connected}
            clear={() => open('clear')}
            install={() => open('install')}
            personal={() => setScreen('personal')}
            theme={theme}
            setTheme={setThemeChoice}
            textSize={{ value: textSize, change: setTextSize }}
            lock={native?.setLock ? { on: lockOn, change: changeLock } : undefined}
            bgNotify={native?.setNotify ? { on: notifyOn, change: changeNotify } : undefined}
            voice={native?.loadVoices ? () => setScreen('voice') : undefined}
            usage={() => setScreen('usage')}
            place={{
              value: personal.place ?? 'off',
              label: personal.phonePlace?.label,
              locating,
              change: changePlace,
            }}
            mcp={{ count: personal.mcp?.filter((x) => x.on).length ?? 0, open: () => setScreen('mcp') }}
            aboutNotice={() => setScreen('about')}
            language={{ choice: langChoice, open: () => setScreen('language') }}
            updateCheck={
              native?.checkUpdate
                ? { checking: checkingUpdate, run: () => void runManualUpdateCheck() }
                : undefined
            }
          />
        </Page>
      )}
      {screen === 'mcp' && (
        <Page title={T.mcpTitle} back={back}>
          <McpSettings
            value={personal.mcp ?? []}
            change={(mcp) => changePersonal({ ...personalRef.current, mcp })}
          />
        </Page>
      )}
      {screen === 'language' && (
        <Page title={T.language} back={back}>
          <LanguageSettings choice={langChoice} change={changeLanguage} />
        </Page>
      )}
      {screen === 'usage' && (
        <Page title={T.myUsage} back={back}>
          <UsageView />
        </Page>
      )}
      {screen === 'voice' && (
        <Page title={T.voice} back={back}>
          <VoiceSettings />
        </Page>
      )}
      {screen === 'personal' && (
        <Page title={T.personalization} back={back}>
          <Personal value={personal} save={changePersonal} openMemories={() => setScreen('memories')} />
        </Page>
      )}
      {screen === 'about' && (
        <Page title={T.appNotice} back={back}>
          <AboutView />
        </Page>
      )}
      {screen === 'memories' && (
        <Page title={T.savedMemories} back={back}>
          <Memories value={personal} save={changePersonal} />
        </Page>
      )}
      </Suspense>
      )}
      {lightbox && <ImageLightbox pic={lightbox} onClose={() => setLightbox(null)} />}
      {notice && (
        <Toast
          key={notice}
          text={notice}
          dismiss={() => {
            window.clearTimeout(timer.current)
            notify('')
          }}
        />
      )}
      {dialog && (
        <Suspense fallback={null}>
        <Modal title={titles()[dialog]} close={close}>
          {dialog === 'models' && (
            <Models
              connection={connection}
              refresh={(next) => {
                configure(next)
                if (!saveConnection(next, Boolean(native?.getConfig()))) throw Error(T.modelListSaveFailed)
              }}
              api={() => open('api')}
              send={pending}
              choose={(id) => {
                const next = { ...connection, model: id }
                configure(next)
                if (!saveConnection(next, Boolean(native?.getConfig()))) toast(T.modelSessionOnly)
                close()
                if (pending) void submit(next)
              }}
            />
          )}
          {dialog === 'api' && (
            <ApiForm initial={connection} pending={pending} save={setup} demo={() => switchTo(demoChat())} />
          )}
          {dialog === 'prompts' && <PromptList choose={choose} />}
          {(dialog === 'search' || dialog === 'bookmarks') && (
            <ChatList chats={chats} savedOnly={dialog === 'bookmarks'} select={(c) => switchTo(c)} />
          )}
          {dialog === 'install' && <Install />}
          {dialog === 'update' && updateInfo && (
            <UpdateView
              info={updateInfo}
              later={() => {
                dismissVersion(updateInfo.version)
                close()
              }}
            />
          )}
          {dialog === 'rename' && selected && (
            <form
              className="confirm rename"
              onSubmit={(e) => {
                e.preventDefault()
                if (rename.trim() && !busy) modify({ ...selected, title: rename.trim() })
              }}
            >
              <input
                aria-label={T.chatTitle}
                value={rename}
                maxLength={60}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setRename(e.target.value)}
              />
              <button type="button" className="secondary" onClick={close}>
                {T.cancel}
              </button>
              <button className="primary" disabled={!rename.trim() || busy}>
                {T.rename}
              </button>
            </form>
          )}
          {(dialog === 'clear' || dialog === 'delete') && (
            <div className="confirm">
              <p>
                {dialog === 'clear' ? T.confirmClear : T.confirmDelete} {T.cannotUndo}
              </p>
              <button className="secondary" onClick={close}>
                {T.cancel}
              </button>
              <button
                className="primary danger"
                onClick={() => {
                  if (dialog === 'clear' || selected?.id === chat?.id) switchTo(null)
                  update(dialog === 'clear' ? [] : chats.filter((c) => c.id !== selected?.id))
                  close()
                }}
              >
                <Check size={18} />
                {T.delete}
              </button>
            </div>
          )}
        </Modal>
        </Suspense>
      )}
    </div>
  )
}
// Last-resort safety net so an unexpected render error never leaves a blank screen.
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="crash-screen" role="alert">
        <img src="/mark.svg" alt="" />
        <h2>{T.crashTitle}</h2>
        <p>{T.crashHint}</p>
        <button className="primary" onClick={() => location.reload()}>
          {T.reloadApp}
        </button>
      </div>
    )
  }
}

// Count the tokens of every answer, per model, on this device.
onUsage(recordUsage)
// Pick the language before anything is drawn, and tell Android (lock screen, voice).
const mount = () => {
  native?.setLanguage?.(lang)
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  )
}
const initialLang = readChoice()
if (resolve(initialLang) === 'ko') {
  applyLanguage(initialLang)
  mount()
} else {
  void loadLanguage(initialLang).finally(mount)
}
if (import.meta.env.PROD && !native && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {})
}
