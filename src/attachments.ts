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
const maxImagePixels = 50_000_000
const imageMime = /^image\/(?:jpeg|jpg|png|webp|gif|heic|heif)$/i
const imageName = /\.(?:jpe?g|png|webp|gif|heic|heif)$/i

export async function readAttachment(f: File): Promise<Attachment> {
  if (f.type.startsWith('image/') || (!f.type && imageName.test(f.name))) {
    if ((f.type && !imageMime.test(f.type)) || /\.svg$/i.test(f.name)) throw Error('type')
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
    } catch (err) {
      if ((err as Error).message === 'size') throw err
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

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1]
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8)
const u32be = (b: Uint8Array, i: number) =>
  ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
const ascii = (b: Uint8Array, i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0))

// Read the pixel dimensions from the file header before decoding, so a highly
// compressed image with enormous dimensions cannot exhaust memory in createImageBitmap.
function imageDimensions(b: Uint8Array): { width: number; height: number } | null {
  if (
    b.length >= 24 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  )
    return { width: u32be(b, 16), height: u32be(b, 20) }
  if (b.length >= 10 && (ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a')))
    return { width: u16le(b, 6), height: u16le(b, 8) }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 3 < b.length) {
      if (b[i] !== 0xff) { i++; continue }
      while (i < b.length && b[i] === 0xff) i++
      if (i >= b.length) break
      const marker = b[i++]
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      if (marker === 0xd9 || marker === 0xda) break
      if (i + 2 > b.length) break
      const len = u16be(b, i)
      if (len < 2 || i + len > b.length) break
      if (
        (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (len < 7) break
        return { width: u16be(b, i + 5), height: u16be(b, i + 3) }
      }
      i += len
    }
    return null
  }
  if (b.length >= 30 && ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) {
    if (ascii(b, 12, 'VP8 '))
      return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
    if (ascii(b, 12, 'VP8L')) {
      const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
    }
    if (ascii(b, 12, 'VP8X'))
      return {
        width: (b[24] | (b[25] << 8) | (b[26] << 16)) + 1,
        height: (b[27] | (b[28] << 8) | (b[29] << 16)) + 1,
      }
  }
  // HEIC/HEIF/AVIF store the image size in an ISO BMFF 'ispe' box.
  for (let i = 0; i + 16 <= b.length; i++)
    if (b[i] === 0x69 && b[i + 1] === 0x73 && b[i + 2] === 0x70 && b[i + 3] === 0x65) {
      const width = u32be(b, i + 8)
      const height = u32be(b, i + 12)
      if (width > 0 && height > 0 && width <= 100_000 && height <= 100_000) return { width, height }
    }
  return null
}

async function readImageDimensions(f: File): Promise<{ width: number; height: number } | null> {
  // Fast path: 99% of PNG/JPEG/GIF/WebP headers live inside the first 64 KB.
  const first = new Uint8Array(await f.slice(0, Math.min(f.size, 64 * 1024)).arrayBuffer())
  let size = imageDimensions(first)
  if (!size && f.size > first.length) {
    const wider = new Uint8Array(await f.slice(0, Math.min(f.size, 1024 * 1024)).arrayBuffer())
    size = imageDimensions(wider)
  }
  // Some camera HEIC/HEIF files place their 'meta'/'ispe' box after 'mdat' near EOF.
  if (!size && f.size > 1024 * 1024 && (/heic|heif/i.test(f.type) || /\.(?:heic|heif)$/i.test(f.name))) {
    const tail = new Uint8Array(await f.slice(Math.max(0, f.size - 256 * 1024), f.size).arrayBuffer())
    size = imageDimensions(tail)
  }
  return size
}

async function shrink(f: File): Promise<Picture> {
  const size = await readImageDimensions(f)
  if (!size || size.width < 1 || size.height < 1) throw Error('broken:' + f.name)
  if (size.width * size.height > maxImagePixels) throw Error('size')
  const longest = Math.max(size.width, size.height)
  // Pass only ONE resize dimension so EXIF-rotated portrait photos keep their exact aspect ratio.
  const bitmap =
    longest > imageSide
      ? await createImageBitmap(
          f,
          size.width >= size.height
            ? { resizeWidth: imageSide, resizeQuality: 'high' }
            : { resizeHeight: imageSide, resizeQuality: 'high' },
        )
      : await createImageBitmap(f)
  const fit = Math.min(1, imageSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * fit))
  canvas.height = Math.max(1, Math.round(bitmap.height * fit))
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
  const task = pdfjs.getDocument({
    data: new Uint8Array(await f.arrayBuffer()),
    isEvalSupported: false,
    // Korean PDFs often need Adobe CMaps to map glyphs back to text.
    cMapUrl: '/cmaps/',
    cMapPacked: true,
  })
  const pages: string[] = []
  const encoder = new TextEncoder()
  let remaining = textLimit
  try {
    const doc = await task.promise
    if (doc.numPages > 500) throw Error('size')
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const reader = page.streamTextContent().getReader()
      try {
        let line = ''
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          for (const item of value.items) {
            if (!('str' in item)) continue
            const text = item.str + (item.hasEOL ? '\n' : '')
            remaining -= encoder.encode(text).length
            if (remaining < 0) throw Error('size')
            line += text
          }
        }
        if (line.trim()) pages.push('[' + n + '쪽]\n' + line.trim())
      } finally {
        await reader.cancel().catch(() => {})
        page.cleanup()
      }
    }
  } finally {
    await task.destroy()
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
