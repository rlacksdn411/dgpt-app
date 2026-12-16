// Turns an answer into a file on the phone: PDF (through Android's print screen, which
// offers "Save as PDF"), CSV from its tables, or Markdown. Everything is made on the
// device; the school gateway has no file API.
import { native, type Source } from './gateway'
import { T, lang, locale } from './i18n'

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export const fileName = (title: string, ext: string) =>
  (title
    .replace(/[\\/:*?"<>|\n]+/g, ' ')
    .trim()
    .slice(0, 40) || 'DGPT') +
  '-' +
  new Date().toISOString().slice(0, 10) +
  '.' +
  ext

// A print-ready A4 document around the answer as it is shown on screen.
export function reportHtml(title: string, body: HTMLElement, model?: string, sources: Source[] = []) {
  const copy = body.cloneNode(true) as HTMLElement
  // Print native MathML without relying on fonts in a separate WebView.
  copy.querySelectorAll('.katex').forEach((el) => {
    const math = el.querySelector('math')
    if (math) {
      math.querySelector('annotation')?.remove()
      el.replaceWith(math)
    }
  })
  copy.querySelectorAll('button, svg, img, .file-row, .code-head').forEach((el) => el.remove())
  const date = new Date().toLocaleDateString(locale(), { year: 'numeric', month: 'long', day: 'numeric' })
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${escape(title)}</title>
<style>
@page { size: A4; margin: 20mm 18mm; }
body { font-family: sans-serif; color: #1c2537; font-size: 11pt; line-height: 1.7; margin: 0; }
header { border-bottom: 2px solid #2767ed; padding-bottom: 10px; margin-bottom: 18px; }
header h1 { font-size: 18pt; margin: 0 0 4px; }
header p { margin: 0; color: #707c90; font-size: 9pt; }
h1, h2, h3 { line-height: 1.35; break-after: avoid; }
h1 { font-size: 16pt; } h2 { font-size: 14pt; } h3 { font-size: 12pt; }
table { border-collapse: collapse; width: 100%; margin: 10px 0; break-inside: avoid; font-size: 10pt; }
th, td { border: 1px solid #c9d1dd; padding: 6px 8px; text-align: left; vertical-align: top; }
th { background: #eef2f8; }
pre { background: #f3f5f9; padding: 10px; border-radius: 6px; white-space: pre-wrap; font-size: 9pt; }
code { font-family: monospace; }
blockquote { border-left: 3px solid #c9d1dd; margin: 0; padding-left: 12px; color: #4b5870; }
footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid #e5e9f0; font-size: 9pt; color: #707c90; }
footer ol { padding-left: 18px; margin: 4px 0 0; } footer a { color: inherit; word-break: break-all; }
</style></head><body>
<header><h1>${escape(title)}</h1><p>${escape(date)}${model ? ' · ' + escape(model) : ''} · ${escape(T.madeBy)}</p></header>
<main>${copy.innerHTML}</main>
${
  sources.length
    ? `<footer>${escape(T.sources)}<ol>${sources.map((s) => `<li>${escape(s.title)} — ${escape(s.url)}</li>`).join('')}</ol></footer>`
    : ''
}
</body></html>`
}

// Every table in the answer as CSV (with a BOM so Excel reads Korean correctly).
export function tablesCsv(body: HTMLElement) {
  const cell = (s: string) => {
    const text = s.replace(/\s+/g, ' ').trim()
    // Quoting protects CSV delimiters but does not stop spreadsheet formula evaluation.
    const v = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v
  }
  const tables = [...body.querySelectorAll('table')].map((t) =>
    [...t.querySelectorAll('tr')]
      .map((tr) => [...tr.querySelectorAll('th, td')].map((c) => cell(c.textContent ?? '')).join(','))
      .join('\r\n'),
  )
  return tables.length ? '﻿' + tables.join('\r\n\r\n') + '\r\n' : ''
}

const base64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

// Android asks where to save; a browser downloads the file.
export const saveText = (name: string, mime: string, text: string) =>
  saveBytes(name, mime, new TextEncoder().encode(text))

export function saveBytes(name: string, mime: string, bytes: Uint8Array) {
  if (native?.saveFile) return native.saveFile(name, mime, base64(bytes))
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Opens a made file in the app the phone uses for it; with none, it is saved instead.
export function openBytes(name: string, mime: string, bytes: Uint8Array) {
  if (native?.openFile)
    return native.openFile(name, mime, base64(bytes)) || (saveBytes(name, mime, bytes), false)
  saveBytes(name, mime, bytes)
  return true
}

export function printPdf(title: string, html: string) {
  if (native?.printHtml) return native.printHtml(title, html)
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px'
  frame.srcdoc = html
  frame.onload = () => {
    frame.contentWindow?.print()
    setTimeout(() => frame.remove(), 60000)
  }
  document.body.append(frame)
}
