import { Inflate } from 'fflate'
// HWP 5 stores length-prefixed paragraph records in compound-file section streams.
import { read, find } from 'cfb'
export async function hwpText(file: File) {
  if (file.size > 10 * 1024 * 1024) throw Error('size')
  const raw = new Uint8Array(await file.arrayBuffer())
  if (raw[0] !== 0xd0 || raw[1] !== 0xcf) throw Error('format')
  const doc = read(raw, { type: 'array' })
  const header = find(doc, 'FileHeader')?.content
  if (
    !header ||
    header.length < 40 ||
    !new TextDecoder().decode(new Uint8Array(header.slice(0, 17))).startsWith('HWP Document File') ||
    header[36] & 6
  )
    throw Error('format')
  let left = 12 * 1024 * 1024
  const lines: string[] = []
  const decoder = new TextDecoder('utf-16le')
  for (const path of doc.FullPaths.filter((p) => /\/BodyText\/Section\d+$/.test(p)).sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  )) {
    const content = find(doc, path)?.content
    if (!content) continue
    let bytes = new Uint8Array(content)
    if (header[36] & 1) {
      // HWP streams may include padding after the final DEFLATE block.
      const chunks: Uint8Array<ArrayBuffer>[] = []
      let size = 0
      const inflater = new Inflate((value) => {
        size += value.length
        if (size > left) throw Error('size')
        chunks.push(new Uint8Array(value))
      })
      for (let start = 0; start < bytes.length; start += 2048) {
        inflater.push(bytes.subarray(start, start + 2048), start + 2048 >= bytes.length)
      }
      bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    }
    left -= bytes.length
    if (left < 0) throw Error('size')
    const view = new DataView(bytes.buffer)
    for (let at = 0; at + 4 <= bytes.length;) {
      const record = view.getUint32(at, true)
      at += 4
      let size = record >>> 20
      if (size === 4095) {
        size = view.getUint32(at, true)
        at += 4
      }
      if (size > bytes.length - at) throw Error('format')
      if ((record & 1023) === 67) {
        const text = decoder.decode(bytes.subarray(at, at + size))
        lines.push(
          text
            .replace(/[\x01-\x09\x0b\x0c\x0e-\x17][\s\S]{7}/g, ' ')
            .replace(/[\x00-\x1f]/g, ' ')
            .trim(),
        )
      }
      at += size
    }
  }
  return lines.join('\n').trim()
}
