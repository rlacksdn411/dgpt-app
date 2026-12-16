import { T } from './i18n'
import type { Picture } from './gateway'

export type Attachment = { name: string; text?: string; image?: Picture }
export const maxFiles = 10
export const textLimit = 500 * 1024
export const accept =
  '.txt,.md,.csv,.json,.log,.pdf,.docx,.pptx,.xlsx,.hwpx,.hwp,image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif'
const officeName = /\.(docx|pptx|xlsx|hwpx)$/i
const oldName = /\.(doc|ppt|xls)$/i
const textFile = /\.(txt|md|csv|json|log)$/i
const pdfFile = /\.pdf$/i
// Photos are scaled down so ten still fit in one 10 MiB gateway request.
const imageSide = 1600

export async function readAttachment(f: File): Promise<Attachment> {
  if (f.type.startsWith('image/')) {
    if (f.size > 30 * 1024 * 1024) throw Error('size')
    return { name: f.name, image: await shrink(f) }
  }
  if (pdfFile.test(f.name) || f.type === 'application/pdf') {
    if (f.size > 30 * 1024 * 1024) throw Error('size')
    return { name: f.name, text: limit(await pdfText(f), f.name) }
  }
  if (officeName.test(f.name)) {
    if (f.size > 30 * 1024 * 1024) throw Error('size')
    // Loaded only when such a file is attached.
    const { officeText } = await import('./office')
    let text = ''
    try {
      text = await officeText(f)
    } catch (err) {
      throw Error((err as Error).message === 'size' ? 'size' : 'broken:' + f.name)
    }
    if (!text) throw Error('emptydoc:' + f.name)
    return { name: f.name, text: limit(text, f.name) }
  }
  if (/\.hwp$/i.test(f.name)) {
    const signature = new Uint8Array(await f.slice(0, 2).arrayBuffer())
    // Some official .hwp downloads are HWPX archives with the old suffix.
    if (signature[0] === 0x50 && signature[1] === 0x4b) return readAttachment(new File([f], f.name + 'x'))
    if (signature[0] !== 0xd0 || signature[1] !== 0xcf) throw Error('old:' + f.name)
    try {
      const { hwpText } = await import('./hwp')
      return { name: f.name, text: limit(await hwpText(f), f.name) }
    } catch {
      throw Error('broken:' + f.name)
    }
  }
  if (oldName.test(f.name)) throw Error('old:' + f.name)
  if (!textFile.test(f.name)) throw Error('type')
  if (f.size > textLimit) throw Error('size')
  const text = (await f.text()).trim()
  if (!text || text.includes('\0')) throw Error('empty')
  return { name: f.name, text }
}

function limit(text: string, name: string) {
  if (!text) throw Error('scan:' + name)
  const bytes = new TextEncoder().encode(text)
  if (bytes.length <= textLimit) return text
  return new TextDecoder().decode(bytes.slice(0, textLimit)).replace(/�$/, '') + '\n…(이하 생략)'
}

async function shrink(f: File): Promise<Picture> {
  const bitmap = await createImageBitmap(f)
  const scale = Math.min(1, imageSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return { name: f.name, type: 'image/jpeg', data: url.slice(url.indexOf(',') + 1), id: crypto.randomUUID() }
}

async function pdfText(f: File) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (
    await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  ).default
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await f.arrayBuffer()),
    isEvalSupported: false,
    // Korean PDFs often need Adobe CMaps to map glyphs back to text.
    cMapUrl: '/cmaps/',
    cMapPacked: true,
  }).promise
  const pages: string[] = []
  let size = 0
  try {
    for (let n = 1; n <= doc.numPages && size <= textLimit; n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      const line = content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
        .join('')
        .trim()
      if (line) {
        pages.push('[' + n + '쪽]\n' + line)
        size += line.length * 3
      }
    }
  } finally {
    void doc.destroy()
  }
  return pages.join('\n\n')
}

export function attachError(err: unknown) {
  const reason = (err as Error).message
  if (reason.startsWith('scan:')) return T.pdfNoText(reason.slice(5))
  if (reason.startsWith('old:')) return T.oldFormat(reason.slice(4))
  if (reason.startsWith('broken:')) return T.brokenFile(reason.slice(7))
  if (reason.startsWith('emptydoc:')) return T.emptyDoc(reason.slice(9))
  if (reason === 'size') return T.tooBig
  if (reason === 'type') return T.badType
  if (reason === 'empty') return T.emptyText
  return T.readFailed
}
