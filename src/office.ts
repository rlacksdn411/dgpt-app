// Text from Office and Hancom files (docx, pptx, xlsx, hwpx). They are ZIP archives of
// XML, so the phone unpacks them with the browser's own DecompressionStream; no
// library and no server. Only text is read: pictures, charts and layout are not.

import { textLimit } from './attachments'

const partLimit = 12 * 1024 * 1024
const documentLimit = 24 * 1024 * 1024
const maxSections = 200
const encoder = new TextEncoder()

class Lines {
  private lines: string[] = []
  private left = textLimit

  push(line: string) {
    if (line.length > this.left) throw Error('size')
    this.left -= encoder.encode(line).length + 1
    if (this.left < 0) throw Error('size')
    this.lines.push(line)
  }

  join(separator: string) {
    return this.lines.join(separator)
  }
}

type Entry = { name: string; method: number; size: number; offset: number; packed: number }

function entries(buf: ArrayBuffer): Entry[] {
  const view = new DataView(buf)
  let end = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i
      break
    }
  if (end < 0) throw Error('broken')
  const count = view.getUint16(end + 10, true)
  if (count > 1024) throw Error('size')
  let at = view.getUint32(end + 16, true)
  const list: Entry[] = []
  const names = new TextDecoder()
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.byteLength || view.getUint32(at, true) !== 0x02014b50) throw Error('broken')
    const nameLength = view.getUint16(at + 28, true)
    if (nameLength > 1024) throw Error('size')
    const extraLength = view.getUint16(at + 30, true)
    const commentLength = view.getUint16(at + 32, true)
    if (at + 46 + nameLength + extraLength + commentLength > buf.byteLength) throw Error('broken')
    list.push({
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
      name: names.decode(new Uint8Array(buf, at + 46, nameLength)),
    })
    at += 46 + nameLength + extraLength + commentLength
  }
  return list
}

async function unpack(buf: ArrayBuffer, e: Entry): Promise<string> {
  if (e.size > partLimit) throw Error('size')
  const view = new DataView(buf)
  if (e.offset + 30 > buf.byteLength || view.getUint32(e.offset, true) !== 0x04034b50) throw Error('broken')
  const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true)
  if (start + e.packed > buf.byteLength) throw Error('broken')
  const data = new Uint8Array(buf, start, e.packed)
  if (e.method === 0) {
    if (e.packed !== e.size) throw Error('broken')
    return new TextDecoder().decode(data)
  }
  if (e.method !== 8) throw Error('broken')
  // Enforce partLimit on actual inflated bytes, not just the untrusted ZIP header size.
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > e.size) {
        await reader.cancel()
        throw Error('size')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  if (total !== e.size) throw Error('broken')
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.byteLength
  }
  return new TextDecoder().decode(out)
}

class Zip {
  private list: Entry[]
  private left = documentLimit
  constructor(private buf: ArrayBuffer) {
    this.list = entries(buf)
  }
  names(pattern: RegExp) {
    const names = this.list.filter((e) => pattern.test(e.name)).map((e) => e.name)
    if (names.length > maxSections) throw Error('size')
    return names
  }
  async xml(name: string) {
    const e = this.list.find((x) => x.name === name)
    if (!e) return null
    // Count each read, including repeated references to the same part.
    if (e.size > this.left) throw Error('size')
    this.left -= e.size
    const xml = await unpack(this.buf, e)
    // XML 1.0 forbids NUL; rejecting it also blocks encoding tricks around DTD checks.
    if (xml.includes('\u0000') || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('broken')
    let tags = 0
    for (let i = xml.indexOf('<'); i >= 0; i = xml.indexOf('<', i + 1))
      if (++tags > 350000) throw Error('size')
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.getElementsByTagName('parsererror').length) throw Error('broken')
    return doc
  }
}

// Elements by local name, whatever the namespace prefix (w:p, a:p, hp:p…).
const all = (root: Document | Element, name: string) =>
  [...root.getElementsByTagName('*')].filter((el) => el.localName === name)
const byNumber = (a: string, b: string) =>
  Number(a.match(/(\d+)\D*$/)?.[1]) - Number(b.match(/(\d+)\D*$/)?.[1])
const attr = (el: Element, name: string) =>
  el.getAttribute(name) ?? [...el.attributes].find((a) => a.localName === name)?.value ?? null

// Word: paragraphs in order, headings marked with #, tables as | cells |.
async function docx(zip: Zip) {
  const doc = await zip.xml('word/document.xml')
  if (!doc) throw Error('broken')
  const body = all(doc, 'body')[0]
  const out = new Lines()
  const para = (p: Element) => {
    let text = ''
    for (const el of p.getElementsByTagName('*'))
      if (el.localName === 't') text += el.textContent ?? ''
      else if (el.localName === 'tab') text += '\t'
      else if (el.localName === 'br') text += '\n'
    const style = all(p, 'pStyle')[0]
    const level = Number(attr(style ?? p, 'val')?.match(/^(?:Heading|제목)\s?(\d)/i)?.[1])
    return level && text.trim() ? '#'.repeat(Math.min(level, 6)) + ' ' + text : text
  }
  const walk = (parent: Element) => {
    for (const el of parent.children) {
      if (el.localName === 'p') out.push(para(el))
      else if (el.localName === 'tbl')
        for (const row of [...el.children].filter((r) => r.localName === 'tr'))
          out.push(
            '| ' +
              [...row.children]
                .filter((c) => c.localName === 'tc')
                .map((c) => all(c, 'p').map(para).join(' ').trim())
                .join(' | ') +
              ' |',
          )
      else if (el.localName === 'sdt' || el.localName === 'sdtContent') walk(el)
    }
  }
  if (body) walk(body)
  return out.join('\n')
}

// PowerPoint: each slide's text, then its speaker notes.
async function pptx(zip: Zip) {
  const out = new Lines()
  const slides = zip.names(/^ppt\/slides\/slide\d+\.xml$/).sort(byNumber)
  for (const [i, name] of slides.entries()) {
    const slide = await zip.xml(name)
    if (!slide) continue
    const text = all(slide, 'p')
      .map((p) =>
        all(p, 't')
          .map((t) => t.textContent ?? '')
          .join(''),
      )
      .filter((line) => line.trim())
    let notes: string[] = []
    const rels = await zip.xml(name.replace('slides/', 'slides/_rels/') + '.rels')
    const target = rels && all(rels, 'Relationship').find((r) => /notesSlide/.test(attr(r, 'Target') ?? ''))
    if (target) {
      const notesDoc = await zip.xml('ppt/notesSlides/' + attr(target, 'Target')!.split('/').pop())
      if (notesDoc)
        notes = all(notesDoc, 'p')
          .map((p) =>
            all(p, 't')
              .map((t) => t.textContent ?? '')
              .join(''),
          )
          .filter((line) => line.trim() && !/^\d+$/.test(line.trim()))
    }
    out.push(
      '[' +
        (i + 1) +
        '번 슬라이드]\n' +
        text.join('\n') +
        (notes.length ? '\n(발표자 노트) ' + notes.join('\n') : ''),
    )
  }
  return out.join('\n\n')
}

// Excel: every sheet as CSV, under its name.
async function xlsx(zip: Zip) {
  const shared = await zip.xml('xl/sharedStrings.xml')
  const strings = shared
    ? all(shared, 'si').map((si) =>
        all(si, 't')
          .map((t) => t.textContent ?? '')
          .join(''),
      )
    : []
  const book = await zip.xml('xl/workbook.xml')
  const rels = await zip.xml('xl/_rels/workbook.xml.rels')
  const targets = new Map(
    (rels ? all(rels, 'Relationship') : []).map((r) => [attr(r, 'Id'), attr(r, 'Target')]),
  )
  const sheets = book
    ? all(book, 'sheet').map((s) => ({
        name: attr(s, 'name') ?? '',
        path: 'xl/' + (targets.get(attr(s, 'id')) ?? '').replace(/^\/?xl\//, ''),
      }))
    : zip.names(/^xl\/worksheets\/sheet\d+\.xml$/).map((path, i) => ({ name: 'Sheet' + (i + 1), path }))
  if (sheets.length > maxSections) throw Error('size')
  // Charge expanded shared strings and blank columns before building each row.
  let cellBudget = textLimit
  const col = (ref: string) =>
    [...(ref.match(/^[A-Z]+/)?.[0] ?? 'A')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
  const csv = (v: string) => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v)
  const out = new Lines()
  for (const sheet of sheets) {
    const doc = await zip.xml(sheet.path)
    if (!doc) continue
    const lines: string[] = []
    for (const row of all(doc, 'row')) {
      const cells: string[] = []
      for (const c of all(row, 'c')) {
        const type = attr(c, 't')
        const raw = all(c, 'v')[0]?.textContent ?? ''
        const value =
          type === 's'
            ? (strings[Number(raw)] ?? '')
            : type === 'inlineStr'
              ? all(c, 't')
                  .map((t) => t.textContent ?? '')
                  .join('')
              : type === 'b'
                ? raw === '1'
                  ? 'TRUE'
                  : 'FALSE'
                : raw
        const at = col(attr(c, 'r') ?? '')
        if (at >= 16384 || value.length > cellBudget) throw Error('size')
        const field = csv(value)
        cellBudget -= encoder.encode(field).length + Math.max(1, at - cells.length + 1)
        if (cellBudget < 0) throw Error('size')
        cells[at] = field
      }
      if (cells.some(Boolean)) lines.push(cells.join(','))
    }
    out.push('[시트: ' + sheet.name + ']\n' + lines.join('\n'))
  }
  return out.join('\n\n')
}

// Hancom HWPX: paragraphs of every section, in order (table cells included).
async function hwpx(zip: Zip) {
  const out = new Lines()
  for (const name of zip.names(/^Contents\/section\d+\.xml$/).sort(byNumber)) {
    const doc = await zip.xml(name)
    if (!doc) continue
    for (const p of all(doc, 'p')) {
      // Only this paragraph's own text; nested paragraphs (in tables) come on their own.
      const text = all(p, 't')
        .filter((t) => {
          let up = t.parentElement
          while (up && up.localName !== 'p') up = up.parentElement
          return up === p
        })
        .map((t) => t.textContent ?? '')
        .join('')
      if (text.trim()) out.push(text)
    }
  }
  return out.join('\n')
}

export const officeFile = /\.(docx|pptx|xlsx|hwpx)$/i

export async function officeText(f: File) {
  const zip = new Zip(await f.arrayBuffer())
  const kind = f.name.match(officeFile)![1].toLowerCase()
  const text = await (kind === 'docx'
    ? docx(zip)
    : kind === 'pptx'
      ? pptx(zip)
      : kind === 'xlsx'
        ? xlsx(zip)
        : hwpx(zip))
  return text.replace(/\n{3,}/g, '\n\n').trim()
}
