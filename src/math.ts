export const hasMath = (source: string) => /\$|\\[()[\]]/.test(source)

export type MathPlugins = {
  remarkMath: typeof import('remark-math').default
  rehypeKatex: typeof import('rehype-katex').default
}
let loadedMath: MathPlugins | null = null
let loadingMath: Promise<MathPlugins> | null = null

export const peekMath = () => loadedMath
export function loadMath(): Promise<MathPlugins> {
  if (loadedMath) return Promise.resolve(loadedMath)
  loadingMath ??= Promise.all([
    import('remark-math'),
    import('rehype-katex'),
    import('katex/dist/katex.min.css'),
  ]).then(([rm, rk]) => {
    loadedMath = { remarkMath: rm.default, rehypeKatex: rk.default }
    return loadedMath
  })
  return loadingMath
}

// Normalize common model delimiters for remark-math without changing code examples.
export function mathMarkdown(source: string) {
  if (!hasMath(source)) return source
  return source.replace(
    /^(?:```|~~~)[^\n]*\n[\s\S]*?(?:^(?:```|~~~)[ \t]*$|(?![\s\S]))|`+[^`\n]+`+|\\\[([\s\S]*?)\\\]|\\\((.+?)\\\)|(?<!\\)\$\$([\s\S]*?)\$\$|(?<!\\)\$[^$\s\n](?:[^$\n]*?[^$\s\n])?\$(?!\d)|(?<!\\)\$(?=\d[\d,.]*(?:\s|$))/gm,
    (token, block, inline, display) => {
      if (inline !== undefined) return '$' + inline.trim() + '$'
      if (block !== undefined || display !== undefined)
        return '\n\n$$\n' + (block ?? display).trim() + '\n$$\n\n'
      return token === '$' ? '\\$' : token
    },
  )
}

// Avoid duplicating KaTeX's accessibility and presentation layers in plain exports.
export function plainEquations(body: HTMLElement) {
  if (!body.querySelector('.katex')) return body
  const copy = body.cloneNode(true) as HTMLElement
  copy
    .querySelectorAll('.katex')
    .forEach((el) => el.replaceWith(el.querySelector('annotation')?.textContent ?? ''))
  return copy
}
