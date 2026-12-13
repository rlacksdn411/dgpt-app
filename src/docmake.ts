// Builds Word (DOCX), PowerPoint (PPTX), Excel (XLSX) and plain-text files from an answer
// as it is shown on screen. Office files are ZIP packages of XML, written here without any
// library; this module is loaded only when a file is saved.
import type { Source } from './gateway'
import { T, lang, locale } from './i18n'

// Fonts that have the glyphs of the language the file is written in.
const fonts = () =>
  ({
    ko: { latin: 'Malgun Gothic', ea: '맑은 고딕', eaLang: 'ko-KR' },
    zh: { latin: 'Microsoft YaHei', ea: '微软雅黑', eaLang: 'zh-CN' },
    ja: { latin: 'Yu Gothic', ea: '游ゴシック', eaLang: 'ja-JP' },
    en: { latin: 'Arial', ea: '맑은 고딕', eaLang: 'ko-KR' },
    vi: { latin: 'Arial', ea: '맑은 고딕', eaLang: 'ko-KR' },
  })[lang]

// ---------- the answer as blocks ----------

export type Run = { text: string; b?: boolean; i?: boolean; strike?: boolean; code?: boolean }
export type Block =
  | { kind: 'h'; level: number; runs: Run[] }
  | { kind: 'p'; runs: Run[] }
  | { kind: 'li'; ordered: boolean; n: number; depth: number; runs: Run[] }
  | { kind: 'table'; rows: Run[][][]; head: boolean }
  | { kind: 'code'; text: string }
  | { kind: 'quote'; runs: Run[] }
  | { kind: 'hr' }

export type Doc = { title: string; meta: string; blocks: Block[]; sources: Source[] }

function inline(node: Node, fmt: Omit<Run, 'text'> = {}, out: Run[] = []): Run[] {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent ?? ''
      out.push({ ...fmt, text: fmt.code ? text : text.replace(/\s+/g, ' ') })
      continue
    }
    if (!(child instanceof HTMLElement)) continue
    const tag = child.tagName.toLowerCase()
    if (tag === 'br') out.push({ ...fmt, text: '\n' })
    else if (tag === 'ul' || tag === 'ol' || tag === 'button' || tag === 'svg' || tag === 'img') continue
    else if (tag === 'input') out.push({ ...fmt, text: (child as HTMLInputElement).checked ? '☑ ' : '☐ ' })
    else
      inline(
        child,
        {
          ...fmt,
          b: fmt.b || tag === 'strong' || tag === 'b' || tag === 'th',
          i: fmt.i || tag === 'em' || tag === 'i',
          strike: fmt.strike || tag === 'del' || tag === 's',
          code: fmt.code || tag === 'code',
        },
        out,
      )
    if (tag === 'p' && child.nextSibling) out.push({ ...fmt, text: ' ' })
  }
  return out
}

// Collapses the whitespace HTML would collapse, keeping line breaks and code as they are.
function tidy(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    const text = r.code ? r.text : r.text.replace(/ {2,}/g, ' ')
    const last = out.at(-1)
    if (last && last.b === r.b && last.i === r.i && last.strike === r.strike && last.code === r.code)
      last.text += text
    else out.push({ ...r, text })
  }
  if (out[0]) out[0].text = out[0].text.replace(/^\s+/, '')
  if (out.at(-1)) out.at(-1)!.text = out.at(-1)!.text.replace(/\s+$/, '')
  return out.filter((r) => r.text)
}

export const plain = (runs: Run[]) => runs.map((r) => r.text).join('')

function list(el: Element, out: Block[], depth: number) {
  let n = Number(el.getAttribute('start') ?? 1) || 1
  for (const li of el.children) {
    if (li.tagName.toLowerCase() !== 'li') continue
    out.push({
      kind: 'li',
      ordered: el.tagName.toLowerCase() === 'ol',
      n: n++,
      depth,
      runs: tidy(inline(li)),
    })
    for (const sub of li.children) if (/^(ul|ol)$/i.test(sub.tagName)) list(sub, out, depth + 1)
  }
}

function walk(el: Element, out: Block[], depth = 0) {
  for (const child of el.children) {
    const tag = child.tagName.toLowerCase()
    // A file card's title row and a code block's copy bar are not part of the document.
    if (child.classList.contains('file-row') || child.classList.contains('code-head')) continue
    if (/^h[1-6]$/.test(tag)) out.push({ kind: 'h', level: +tag[1], runs: tidy(inline(child)) })
    else if (tag === 'p') {
      const runs = tidy(inline(child))
      if (runs.length) out.push({ kind: 'p', runs })
    } else if (tag === 'ul' || tag === 'ol') list(child, out, depth)
    else if (tag === 'table') {
      const rows = [...child.querySelectorAll('tr')].map((tr) =>
        [...tr.querySelectorAll('th, td')].map((c) => tidy(inline(c))),
      )
      if (rows.length)
        out.push({ kind: 'table', rows, head: !!child.querySelector('tr')?.querySelector('th') })
    } else if (tag === 'pre') out.push({ kind: 'code', text: (child.textContent ?? '').replace(/\n$/, '') })
    else if (tag === 'blockquote') out.push({ kind: 'quote', runs: tidy(inline(child)) })
    else if (tag === 'hr') out.push({ kind: 'hr' })
    else if (child.children.length && !/^(span|a|strong|em|code)$/.test(tag)) walk(child, out, depth)
    else {
      const runs = tidy(inline(child))
      if (runs.length) out.push({ kind: 'p', runs })
    }
  }
}

export function readAnswer(body: HTMLElement): Block[] {
  const out: Block[] = []
  walk(body, out)
  return out
}

// ---------- ZIP ----------

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function zip(files: [string, string | Uint8Array][]): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  for (const [name, content] of files) {
    const raw = typeof content === 'string' ? enc.encode(content) : content
    const packed = await deflate(raw)
    const method = packed && packed.length < raw.length ? 8 : 0
    const data = method ? packed! : raw
    const nameBytes = enc.encode(name)
    const crc = crc32(raw)
    const head = new DataView(new ArrayBuffer(30))
    head.setUint32(0, 0x04034b50, true)
    head.setUint16(4, 20, true)
    head.setUint16(6, 0x0800, true) // UTF-8 names
    head.setUint16(8, method, true)
    head.setUint16(10, time, true)
    head.setUint16(12, date, true)
    head.setUint32(14, crc, true)
    head.setUint32(18, data.length, true)
    head.setUint32(22, raw.length, true)
    head.setUint16(26, nameBytes.length, true)
    const dir = new DataView(new ArrayBuffer(46))
    dir.setUint32(0, 0x02014b50, true)
    dir.setUint16(4, 20, true)
    dir.setUint16(6, 20, true)
    dir.setUint16(8, 0x0800, true)
    dir.setUint16(10, method, true)
    dir.setUint16(12, time, true)
    dir.setUint16(14, date, true)
    dir.setUint32(16, crc, true)
    dir.setUint32(20, data.length, true)
    dir.setUint32(24, raw.length, true)
    dir.setUint16(28, nameBytes.length, true)
    dir.setUint32(42, offset, true)
    parts.push(new Uint8Array(head.buffer), nameBytes, data)
    central.push(new Uint8Array(dir.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const size = central.reduce((n, b) => n + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0))
  let at = 0
  for (const b of all) {
    out.set(b, at)
    at += b.length
  }
  return out
}

// ---------- shared XML pieces ----------

// Escapes text for XML and drops characters XML cannot hold.
const x = (s: string) =>
  s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006'
const rels = (list: [string, string, string][]) =>
  XML +
  `<Relationships xmlns="${PKG}/relationships">` +
  list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join('') +
  '</Relationships>'
const types = (overrides: [string, string][]) =>
  XML +
  `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
  overrides.map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`).join('') +
  '</Types>'
const core = (title: string) =>
  XML +
  `<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(title)}</dc:title><dc:creator>DGPT</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>`
const CORE_TYPE = 'application/vnd.openxmlformats-package.core-properties+xml'
const CORE_REL = `${PKG}/relationships/metadata/core-properties`
const OD = 'application/vnd.openxmlformats-officedocument'

// ---------- Word ----------

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

function wRuns(runs: Run[], extra = '') {
  return runs
    .map((r) => {
      const props =
        (r.code ? '<w:rStyle w:val="InlineCode"/>' : '') +
        (r.b ? '<w:b/>' : '') +
        (r.i ? '<w:i/>' : '') +
        (r.strike ? '<w:strike/>' : '') +
        extra
      return r.text
        .split('\n')
        .map(
          (line, i) =>
            `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${i ? '<w:br/>' : ''}${line ? `<w:t xml:space="preserve">${x(line)}</w:t>` : ''}</w:r>`,
        )
        .join('')
    })
    .join('')
}
const wP = (style: string, body: string, ppr = '') =>
  `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${ppr}</w:pPr>${body}</w:p>`

function wTable(rows: Run[][][], head: boolean) {
  const cols = Math.max(...rows.map((r) => r.length))
  const width = Math.floor(9638 / cols)
  const grid = `<w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(cols)}</w:tblGrid>`
  const body = rows
    .map((row, ri) => {
      const isHead = head && ri === 0
      const cells = Array.from({ length: cols }, (_, ci) => {
        const runs = row[ci] ?? []
        return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2F8"/>' : ''}</w:tcPr>${wP('TableText', wRuns(runs, isHead ? '<w:b/>' : ''))}</w:tc>`
      })
      return `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.join('')}</w:tr>`
    })
    .join('')
  return `<w:tbl><w:tblPr><w:tblStyle w:val="DgptTable"/><w:tblW w:w="5000" w:type="pct"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>${grid}${body}</w:tbl>${wP('', '')}`
}

const wordStyles = () =>
  XML +
  `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${fonts().latin}" w:hAnsi="${fonts().latin}" w:eastAsia="${fonts().ea}" w:cs="${fonts().latin}"/><w:color w:val="1C2537"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="${locale()}" w:eastAsia="${fonts().eaLang}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="8" w:color="2767ED"/></w:pBdr><w:spacing w:after="360"/></w:pPr><w:rPr><w:color w:val="707C90"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>` +
  [
    [1, 32],
    [2, 28],
    [3, 24],
    [4, 22],
    [5, 21],
    [6, 21],
  ]
    .map(
      ([n, sz]) =>
        `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${n < 3 ? 320 : 200}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`,
    )
    .join('') +
  `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F3F5F9"/><w:spacing w:after="160" w:line="260" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="C9D1DD"/></w:pBdr><w:ind w:left="200"/></w:pPr><w:rPr><w:color w:val="4B5870"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="40" w:after="40" w:line="260" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>` +
  `<w:style w:type="paragraph" w:styleId="Sources"><w:name w:val="Sources"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr><w:color w:val="707C90"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr></w:style>` +
  `<w:style w:type="character" w:styleId="InlineCode"><w:name w:val="Inline Code"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="EEF1F6"/></w:rPr></w:style>` +
  `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
  `<w:style w:type="table" w:styleId="DgptTable"><w:name w:val="DGPT Table"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="C9D1DD"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
  `</w:styles>`

function wordNumbering(starts: [number, number][]) {
  const lvl = (i: number, fmt: string, text: string) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${400 + i * 400}" w:hanging="300"/></w:pPr></w:lvl>`
  const bullets = ['•', '◦', '▪', '•', '◦', '▪', '•', '◦', '▪']
  let s = `<w:numbering xmlns:w="${W}">`
  s += `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${bullets.map((b, i) => lvl(i, 'bullet', b)).join('')}</w:abstractNum>`
  s += `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, i) => lvl(i, i % 3 === 0 ? 'decimal' : i % 3 === 1 ? 'ganada' : 'lowerRoman', `%${i + 1}.`)).join('')}</w:abstractNum>`
  s += `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`
  // Each numbered list restarts at its own first number.
  starts.forEach(([level, start], i) => {
    s += `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`
  })
  return XML + s + '</w:numbering>'
}

export async function docx(doc: Doc): Promise<Uint8Array> {
  let body = wP('Title', wRuns([{ text: doc.title }])) + wP('Subtitle', wRuns([{ text: doc.meta }]))
  // One numbering per ordered list (per depth), so each list counts from its own start.
  const starts: [number, number][] = []
  let active: number[] = []
  for (const b of doc.blocks) {
    if (b.kind !== 'li') active = []
    if (b.kind === 'h') body += wP(`Heading${Math.min(b.level, 6)}`, wRuns(b.runs))
    else if (b.kind === 'p') body += wP('', wRuns(b.runs))
    else if (b.kind === 'li') {
      const level = Math.min(b.depth, 8)
      active = active.slice(0, level + 1)
      if (b.ordered && (!active[level] || b.n === 1)) {
        starts.push([level, b.n])
        active[level] = starts.length + 1
      }
      const num = b.ordered ? active[level] : 1
      body += wP(
        'ListParagraph',
        wRuns(b.runs),
        `<w:numPr><w:ilvl w:val="${Math.min(b.depth, 8)}"/><w:numId w:val="${num}"/></w:numPr>`,
      )
    } else if (b.kind === 'table') body += wTable(b.rows, b.head)
    else if (b.kind === 'code') body += wP('Code', wRuns([{ text: b.text }]))
    else if (b.kind === 'quote') body += wP('Quote', wRuns(b.runs))
    else
      body += wP('', '', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="E5E9F0"/></w:pBdr>')
  }
  if (doc.sources.length) {
    body += wP('Heading3', wRuns([{ text: T.sources }]))
    doc.sources.forEach(
      (s, i) => (body += wP('Sources', wRuns([{ text: `${i + 1}. ${s.title} — ${s.url}` }]))),
    )
  }
  const document =
    XML +
    `<w:document xmlns:w="${W}" xmlns:r="${REL}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1134" w:bottom="1418" w:left="1134" w:header="851" w:footer="851" w:gutter="0"/></w:sectPr></w:body></w:document>`
  return zip([
    [
      '[Content_Types].xml',
      types([
        ['/word/document.xml', `${OD}.wordprocessingml.document.main+xml`],
        ['/word/styles.xml', `${OD}.wordprocessingml.styles+xml`],
        ['/word/numbering.xml', `${OD}.wordprocessingml.numbering+xml`],
        ['/docProps/core.xml', CORE_TYPE],
      ]),
    ],
    [
      '_rels/.rels',
      rels([
        ['rId1', `${REL}/officeDocument`, 'word/document.xml'],
        ['rId2', CORE_REL, 'docProps/core.xml'],
      ]),
    ],
    [
      'word/_rels/document.xml.rels',
      rels([
        ['rId1', `${REL}/styles`, 'styles.xml'],
        ['rId2', `${REL}/numbering`, 'numbering.xml'],
      ]),
    ],
    ['word/document.xml', document],
    ['word/styles.xml', wordStyles()],
    ['word/numbering.xml', wordNumbering(starts)],
    ['docProps/core.xml', core(doc.title)],
  ])
}

// ---------- Excel ----------

const column = (i: number) => {
  let s = ''
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}
// Plain numbers become real numbers so they can be summed; codes like 007 stay text.
const asNumber = (s: string) => {
  const t = s.trim()
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(t) || /^-?0\d/.test(t) || t.replace(/\D/g, '').length > 15)
    return null
  return Number(t.replace(/,/g, ''))
}
const visualWidth = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)

export async function xlsx(title: string, tables: Run[][][][]): Promise<Uint8Array> {
  const used = new Set<string>()
  const sheets = tables.map((rows, ti) => {
    let name =
      (tables.length === 1 ? title : T.tableN(ti + 1))
        .replace(/[[\]:*?/\\]/g, ' ')
        .slice(0, 31)
        .trim() || T.tableN(ti + 1)
    while (used.has(name)) name = name.slice(0, 28) + ` ${ti + 1}`
    used.add(name)
    const text = rows.map((r) => r.map(plain))
    const cols = Math.max(...text.map((r) => r.length))
    const widths = Array.from({ length: cols }, (_, c) =>
      Math.min(60, Math.max(8, ...text.map((r) => visualWidth(r[c] ?? '') + 2))),
    )
    const data = text
      .map(
        (r, ri) =>
          `<row r="${ri + 1}">` +
          r
            .map((v, ci) => {
              const ref = column(ci) + (ri + 1)
              const n = ri === 0 ? null : asNumber(v)
              const s = ri === 0 ? 1 : n !== null && v.includes(',') ? 3 : 2
              return n === null
                ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`
                : `<c r="${ref}" s="${s}"><v>${n}</v></c>`
            })
            .join('') +
          '</row>',
      )
      .join('')
    const xml =
      XML +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheetViews><sheetView workbookViewId="0"${ti === 0 ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`
    return { name, xml }
  })
  const SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const styles =
    XML +
    `<styleSheet xmlns="${SS}"><fonts count="2"><font><sz val="11"/><name val="${fonts().ea}"/><family val="2"/></font><font><b/><sz val="11"/><name val="${fonts().ea}"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF2F8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC9D1DD"/></left><right style="thin"><color rgb="FFC9D1DD"/></right><top style="thin"><color rgb="FFC9D1DD"/></top><bottom style="thin"><color rgb="FFC9D1DD"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="표준" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  const workbook =
    XML +
    `<workbook xmlns="${SS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`
  return zip([
    [
      '[Content_Types].xml',
      types([
        ['/xl/workbook.xml', `${OD}.spreadsheetml.sheet.main+xml`],
        ['/xl/styles.xml', `${OD}.spreadsheetml.styles+xml`],
        ...sheets.map(
          (_, i) =>
            [`/xl/worksheets/sheet${i + 1}.xml`, `${OD}.spreadsheetml.worksheet+xml`] as [string, string],
        ),
        ['/docProps/core.xml', CORE_TYPE],
      ]),
    ],
    [
      '_rels/.rels',
      rels([
        ['rId1', `${REL}/officeDocument`, 'xl/workbook.xml'],
        ['rId2', CORE_REL, 'docProps/core.xml'],
      ]),
    ],
    [
      'xl/_rels/workbook.xml.rels',
      rels([
        ...sheets.map(
          (_, i) =>
            [`rId${i + 1}`, `${REL}/worksheet`, `worksheets/sheet${i + 1}.xml`] as [string, string, string],
        ),
        [`rId${sheets.length + 1}`, `${REL}/styles`, 'styles.xml'],
      ]),
    ],
    ['xl/workbook.xml', workbook],
    ['xl/styles.xml', styles],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s.xml] as [string, string]),
    ['docProps/core.xml', core(title)],
  ])
}

// ---------- PowerPoint ----------

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const NS = `xmlns:a="${A}" xmlns:r="${REL}" xmlns:p="${P}"`
const EMU = 914400 // per inch
const SW = 12192000
const SH = 6858000
const BLUE = '2767ED'
const INK = '1C2537'
const GREY = '707C90'

const theme = () =>
  XML +
  `<a:theme xmlns:a="${A}" name="DGPT"><a:themeElements><a:clrScheme name="DGPT"><a:dk1><a:srgbClr val="${INK}"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2A44"/></a:dk2><a:lt2><a:srgbClr val="EEF2F8"/></a:lt2><a:accent1><a:srgbClr val="${BLUE}"/></a:accent1><a:accent2><a:srgbClr val="1F8A4C"/></a:accent2><a:accent3><a:srgbClr val="D4572B"/></a:accent3><a:accent4><a:srgbClr val="8064A2"/></a:accent4><a:accent5><a:srgbClr val="2A9BD1"/></a:accent5><a:accent6><a:srgbClr val="E0A100"/></a:accent6><a:hlink><a:srgbClr val="${BLUE}"/></a:hlink><a:folHlink><a:srgbClr val="8064A2"/></a:folHlink></a:clrScheme>` +
  `<a:fontScheme name="DGPT"><a:majorFont><a:latin typeface="${fonts().latin}"/><a:ea typeface="${fonts().ea}"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${fonts().latin}"/><a:ea typeface="${fonts().ea}"/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
  `<a:fmtScheme name="DGPT"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${'<a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`

const GROUP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
const MASTER =
  XML +
  `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${GROUP}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`
const LAYOUT =
  XML +
  `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`

type Para = {
  runs: Run[]
  size: number
  bullet?: 'dot' | number
  depth?: number
  color?: string
  mono?: boolean
  gap?: number
  right?: boolean
}

function aRuns(runs: Run[], size: number, color = INK, mono = false, bold = false) {
  return runs
    .flatMap((r) => r.text.split('\n').map((t, i) => ({ ...r, text: t, br: i > 0 })))
    .map((r) => {
      const attrs = `lang="${locale()}" altLang="en-US" sz="${size * 100}"${r.b || bold ? ' b="1"' : ''}${r.i ? ' i="1"' : ''}${r.strike ? ' strike="sngStrike"' : ''} dirty="0"`
      const font = r.code || mono ? `<a:latin typeface="Consolas"/><a:ea typeface="${fonts().ea}"/>` : ''
      const rpr = `<a:rPr ${attrs}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${font}</a:rPr>`
      return (r.br ? `<a:br>${rpr}</a:br>` : '') + (r.text ? `<a:r>${rpr}<a:t>${x(r.text)}</a:t></a:r>` : '')
    })
    .join('')
}

function aPara(p: Para) {
  const depth = p.depth ?? 0
  let ppr = ''
  if (p.bullet !== undefined) {
    const indent = 285750
    const marL = indent + depth * indent
    const bu =
      p.bullet === 'dot'
        ? `<a:buFont typeface="Arial"/><a:buChar char="${depth ? '–' : '•'}"/>`
        : `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod" startAt="${p.bullet}"/>`
    ppr = `<a:pPr marL="${marL}" indent="-${indent}"><a:spcBef><a:spcPts val="${p.gap ?? 600}"/></a:spcBef><a:buClr><a:srgbClr val="${BLUE}"/></a:buClr>${bu}</a:pPr>`
  } else
    ppr = `<a:pPr${p.right ? ' algn="r"' : ''}><a:spcBef><a:spcPts val="${p.gap ?? 600}"/></a:spcBef><a:buNone/></a:pPr>`
  return `<a:p>${ppr}${aRuns(p.runs, p.size, p.color, p.mono)}<a:endParaRPr lang="${locale()}" altLang="en-US" sz="${p.size * 100}" dirty="0"/></a:p>`
}

let shapeId = 2
const box = (
  name: string,
  x0: number,
  y0: number,
  w: number,
  h: number,
  paras: Para[],
  anchor = 't',
  fill = '',
) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId++}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x0}" y="${y0}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '<a:noFill/>'}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras.map(aPara).join('')}</p:txBody></p:sp>`
const bar = (x0: number, y0: number, w: number, h: number, color = BLUE) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${shapeId++}" name="장식"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x0}" y="${y0}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`

function aTable(rows: Run[][][], head: boolean, x0: number, y0: number, w: number) {
  const cols = Math.max(...rows.map((r) => r.length))
  const colW = Math.floor(w / cols)
  const rowH = 370840
  const line = (side: string) =>
    `<a:${side} w="9525"><a:solidFill><a:srgbClr val="C9D1DD"/></a:solidFill></a:${side}>`
  const trs = rows
    .map((row, ri) => {
      const isHead = head && ri === 0
      const tcs = Array.from({ length: cols }, (_, ci) => {
        const runs = row[ci] ?? []
        return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${aRuns(runs, 14, INK, false, isHead)}<a:endParaRPr lang="${locale()}" altLang="en-US" sz="1400" dirty="0"/></a:p></a:txBody><a:tcPr marL="91440" marR="91440" marT="45720" marB="45720">${line('lnL')}${line('lnR')}${line('lnT')}${line('lnB')}<a:solidFill><a:srgbClr val="${isHead ? 'EEF2F8' : 'FFFFFF'}"/></a:solidFill></a:tcPr></a:tc>`
      })
      return `<a:tr h="${rowH}">${tcs.join('')}</a:tr>`
    })
    .join('')
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${shapeId++}" name="표"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${x0}" y="${y0}"/><a:ext cx="${colW * cols}" cy="${rowH * rows.length}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${head ? 1 : 0}" bandRow="1"/><a:tblGrid>${`<a:gridCol w="${colW}"/>`.repeat(cols)}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
}

type Slide = { title: string; paras: Para[]; table?: { rows: Run[][][]; head: boolean }; lines: number }

// Splits the answer into slides: each heading starts one, long parts continue on the next.
function plan(doc: Doc): Slide[] {
  const slides: Slide[] = []
  const LIMIT = 12
  let current: Slide | null = null
  let section = T.overview
  const start = (title: string) => {
    current = { title, paras: [], lines: 0 }
    slides.push(current)
    return current
  }
  const need = (lines: number) => {
    const c = current as Slide | null
    if (!c || c.table || c.lines + lines > LIMIT) return start(c ? T.continued(section) : section)
    return c
  }
  const lineCount = (text: string, perLine: number) =>
    text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(visualWidth(l) / perLine)), 0)
  for (const b of doc.blocks) {
    if (b.kind === 'h') {
      if (b.level <= 3) {
        section = plain(b.runs) || section
        start(section)
      } else {
        const s = need(1)
        s.paras.push({ runs: b.runs.map((r) => ({ ...r, b: true })), size: 20, color: BLUE, gap: 1000 })
        s.lines += 1.3
      }
    } else if (b.kind === 'p' || b.kind === 'quote') {
      const lines = lineCount(plain(b.runs), 80)
      const s = need(Math.min(lines, LIMIT))
      s.paras.push({
        runs: b.kind === 'quote' ? b.runs.map((r) => ({ ...r, i: true })) : b.runs,
        size: 20,
        color: b.kind === 'quote' ? GREY : INK,
      })
      s.lines += lines + 0.3
    } else if (b.kind === 'li') {
      const lines = lineCount(plain(b.runs), 76 - b.depth * 6)
      const s = need(Math.min(lines, LIMIT))
      s.paras.push({ runs: b.runs, size: 20, bullet: b.ordered ? b.n : 'dot', depth: b.depth })
      s.lines += lines + 0.3
    } else if (b.kind === 'code') {
      const all = b.text.split('\n')
      for (let i = 0; i < all.length; i += 14) {
        const chunk = all.slice(i, i + 14).join('\n')
        const s = need(Math.min(LIMIT, chunk.split('\n').length * 0.75 + 0.5))
        s.paras.push({ runs: [{ text: chunk }], size: 14, mono: true, color: '33415C' })
        s.lines += chunk.split('\n').length * 0.75 + 0.5
      }
    } else if (b.kind === 'table') {
      const header = b.head ? b.rows.slice(0, 1) : []
      const body = b.head ? b.rows.slice(1) : b.rows
      const per = 10
      for (let i = 0; i < Math.max(body.length, 1); i += per) {
        const c = current as Slide | null
        const s =
          c && !c.table && c.lines <= 2
            ? c
            : start(i || c?.title.startsWith(section) ? T.continued(section) : section)
        s.table = { rows: [...header, ...body.slice(i, i + per)], head: b.head }
        s.lines = LIMIT
      }
    }
  }
  if (doc.sources.length)
    for (let i = 0; i < doc.sources.length; i += 8) {
      const s = start(i ? T.continued(T.sources) : T.sources)
      doc.sources.slice(i, i + 8).forEach((src, j) =>
        s.paras.push({
          runs: [{ text: `${src.title} — ${src.url}` }],
          size: 13,
          bullet: i + j + 1,
          color: GREY,
        }),
      )
    }
  return slides.filter((s) => s.paras.length || s.table)
}

function slideXml(content: string) {
  return (
    XML +
    `<p:sld ${NS}><p:cSld><p:spTree>${GROUP}${content}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  )
}

export async function pptx(doc: Doc): Promise<Uint8Array> {
  const M = Math.round(0.6 * EMU)
  const slides: string[] = []
  shapeId = 2
  slides.push(
    slideXml(
      bar(0, 0, Math.round(0.18 * EMU), SH) +
        box(
          '제목',
          M,
          Math.round(2.2 * EMU),
          SW - 2 * M,
          Math.round(1.6 * EMU),
          [{ runs: [{ text: doc.title, b: true }], size: 36 }],
          'b',
        ) +
        bar(M + 91440, Math.round(3.95 * EMU), Math.round(1.2 * EMU), 45720) +
        box('부제', M, Math.round(4.1 * EMU), SW - 2 * M, Math.round(0.6 * EMU), [
          { runs: [{ text: doc.meta }], size: 16, color: GREY },
        ]),
    ),
  )
  const plans = plan(doc)
  plans.forEach((s, i) => {
    shapeId = 2
    let content =
      box(
        '제목',
        M,
        Math.round(0.35 * EMU),
        SW - 2 * M,
        Math.round(0.85 * EMU),
        [{ runs: [{ text: s.title, b: true }], size: 28, gap: 0 }],
        'b',
      ) + bar(M + 91440, Math.round(1.25 * EMU), Math.round(0.9 * EMU), 38100)
    const top = Math.round(1.45 * EMU)
    let used = 0
    if (s.paras.length) {
      const h = s.table ? Math.round(1.2 * EMU) : SH - top - Math.round(0.7 * EMU)
      content += box('본문', M, top, SW - 2 * M, h, s.paras)
      used = h
    }
    if (s.table)
      content += aTable(
        s.table.rows,
        s.table.head,
        M + 91440,
        top + used + (used ? 91440 : 0),
        SW - 2 * M - 182880,
      )
    content += box(
      '쪽 번호',
      SW - M - Math.round(1.5 * EMU),
      SH - Math.round(0.55 * EMU),
      Math.round(1.5 * EMU),
      Math.round(0.4 * EMU),
      [{ runs: [{ text: `${i + 2} / ${plans.length + 1}` }], size: 11, color: GREY, gap: 0, right: true }],
    )
    slides.push(slideXml(content))
  })
  const n = slides.length
  const presentation =
    XML +
    `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${SW}" cy="${SH}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`
  const PT = `${OD}.presentationml`
  return zip([
    [
      '[Content_Types].xml',
      types([
        ['/ppt/presentation.xml', `${PT}.presentation.main+xml`],
        ['/ppt/slideMasters/slideMaster1.xml', `${PT}.slideMaster+xml`],
        ['/ppt/slideLayouts/slideLayout1.xml', `${PT}.slideLayout+xml`],
        ['/ppt/theme/theme1.xml', `${OD}.theme+xml`],
        ['/ppt/presProps.xml', `${PT}.presProps+xml`],
        ['/ppt/viewProps.xml', `${PT}.viewProps+xml`],
        ['/ppt/tableStyles.xml', `${PT}.tableStyles+xml`],
        ...slides.map((_, i) => [`/ppt/slides/slide${i + 1}.xml`, `${PT}.slide+xml`] as [string, string]),
        ['/docProps/core.xml', CORE_TYPE],
      ]),
    ],
    [
      '_rels/.rels',
      rels([
        ['rId1', `${REL}/officeDocument`, 'ppt/presentation.xml'],
        ['rId2', CORE_REL, 'docProps/core.xml'],
      ]),
    ],
    [
      'ppt/_rels/presentation.xml.rels',
      rels([
        ['rId1', `${REL}/slideMaster`, 'slideMasters/slideMaster1.xml'],
        ...slides.map(
          (_, i) => [`rId${i + 2}`, `${REL}/slide`, `slides/slide${i + 1}.xml`] as [string, string, string],
        ),
        [`rId${n + 2}`, `${REL}/theme`, 'theme/theme1.xml'],
        [`rId${n + 3}`, `${REL}/presProps`, 'presProps.xml'],
        [`rId${n + 4}`, `${REL}/viewProps`, 'viewProps.xml'],
        [`rId${n + 5}`, `${REL}/tableStyles`, 'tableStyles.xml'],
      ]),
    ],
    ['ppt/presentation.xml', presentation],
    ['ppt/presProps.xml', XML + `<p:presentationPr ${NS}/>`],
    ['ppt/viewProps.xml', XML + `<p:viewPr ${NS}/>`],
    [
      'ppt/tableStyles.xml',
      XML + `<a:tblStyleLst xmlns:a="${A}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    ],
    ['ppt/theme/theme1.xml', theme()],
    ['ppt/slideMasters/slideMaster1.xml', MASTER],
    [
      'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      rels([
        ['rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml'],
        ['rId2', `${REL}/theme`, '../theme/theme1.xml'],
      ]),
    ],
    ['ppt/slideLayouts/slideLayout1.xml', LAYOUT],
    [
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      rels([['rId1', `${REL}/slideMaster`, '../slideMasters/slideMaster1.xml']]),
    ],
    ...slides.flatMap((s, i) => [
      [`ppt/slides/slide${i + 1}.xml`, s] as [string, string],
      [
        `ppt/slides/_rels/slide${i + 1}.xml.rels`,
        rels([['rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml']]),
      ] as [string, string],
    ]),
    ['docProps/core.xml', core(doc.title)],
  ])
}

// ---------- plain text ----------

export function txt(doc: Doc): string {
  const lines = [doc.title, doc.meta, '']
  for (const b of doc.blocks) {
    if (b.kind === 'h') lines.push('', plain(b.runs), '')
    else if (b.kind === 'p') lines.push('', plain(b.runs), '')
    else if (b.kind === 'quote') lines.push('', '> ' + plain(b.runs), '')
    else if (b.kind === 'li')
      lines.push('  '.repeat(b.depth) + (b.ordered ? `${b.n}. ` : '• ') + plain(b.runs))
    else if (b.kind === 'table') lines.push('', ...b.rows.map((r) => r.map(plain).join('\t')), '')
    else if (b.kind === 'code') lines.push('', b.text, '')
    else lines.push('────────', '')
  }
  if (doc.sources.length)
    lines.push('', T.sources, ...doc.sources.map((s, i) => `${i + 1}. ${s.title} — ${s.url}`))
  return (
    lines
      .join('\r\n')
      .replace(/(\r\n){3,}/g, '\r\n\r\n')
      .trim() + '\r\n'
  )
}
