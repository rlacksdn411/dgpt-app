import { readAttachment } from './attachments'
import type { Picture } from './gateway'

export type PublicFile = { name: string; url: string }
export function publicFiles(doc: DocumentFragment, base: string, id: string) {
  const origin = new URL(base, 'https://www.daegu.ac.kr').origin
  const files: PublicFile[] = []
  for (const a of doc.querySelectorAll('.view_file a,.view_files a')) {
    const href = a.getAttribute('href') ?? ''
    const match = href.match(
      /^javascript:downGO\('([^']+)','(\/files\/article\/DG\d+\/(\d+)\/)','([\w.-]+)'\)/,
    )
    if (match && match[3] === id) {
      const name = encodeURIComponent(match[1]).replace(
        /[!'()*]/g,
        (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
      )
      files.push({
        name: match[1],
        url:
          origin +
          '/cmmn/fileDown.do?filename=' +
          name +
          '&filepath=' +
          match[2] +
          '&filerealname=' +
          match[4],
      })
    }
  }
  for (const img of doc.querySelectorAll('td.contentArea img,.view_cont img')) {
    const src = img.getAttribute('src') ?? ''
    const m = src.match(
      /^\/cmmn\/fileView\?path=\/ckeditor\/+DG\d+&physical=[\w-]+\.(png|jpg|jpeg|webp)&contentType=image$/i,
    )
    if (m) files.push({ name: '본문 이미지.' + m[1], url: origin + src })
  }
  return files.filter((f) => /\.(pdf|hwp|hwpx|docx|png|jpg|jpeg|webp)$/i.test(f.name)).slice(0, 8)
}
export async function analyzeFile(f: PublicFile, read: (path: string) => Promise<string>, post: string) {
  const ext = f.name.split('.').at(-1)!.toLowerCase()
  const type = /^(png|jpg|jpeg|webp)$/.test(ext) ? 'image/' + (ext === 'jpg' ? 'jpeg' : ext) : ''
  const bytes = Uint8Array.from(atob(await read(f.url)), (c) => c.charCodeAt(0))
  const parsed = await readAttachment(new File([bytes], f.name, { type }))
  const image: Picture | undefined = parsed.image
    ? { ...parsed.image, name: '공지 ' + post + ' · ' + f.name }
    : undefined
  return { text: parsed.text?.slice(0, 5500), image }
}
