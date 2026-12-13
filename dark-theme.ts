// Builds the dark theme from style.css: every rule that sets a color gets a twin under
// [data-theme='dark'] with that color moved to a dark palette. Light backgrounds turn
// dark, dark text turns light, accents keep their hue. style.css stays the only source;
// hand-tuned dark values go in its own [data-theme='dark'] rules, which are left as is.
import type { Plugin, Rule } from 'postcss'

type RGBA = [number, number, number, number]
const colorToken = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/gi

function parse(token: string): RGBA | null {
  const t = token.toLowerCase()
  if (t === 'white') return [255, 255, 255, 1]
  if (t === 'black') return [0, 0, 0, 1]
  if (t.startsWith('#')) {
    let h = t.slice(1)
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1]
  }
  const parts = t.match(/[\d.]+/g)?.map(Number)
  if (!parts || parts.length < 3) return null
  return [parts[0], parts[1], parts[2], parts[3] ?? 1]
}
function toHsl([r, g, b]: RGBA) {
  ;[r, g, b] = [r / 255, g / 255, b / 255]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const hsl = (h: number, s: number, l: number, a = 1) =>
  `hsl(${h.toFixed(0)} ${(clamp(s) * 100).toFixed(0)}% ${(clamp(l) * 100).toFixed(1)}%${a < 1 ? ' / ' + a.toFixed(2) : ''})`

type Role = 'fg' | 'bg' | 'line' | 'shadow'
function role(prop: string): Role | null {
  if (/^(color|fill|stroke|caret-color|text-decoration-color)$/.test(prop)) return 'fg'
  if (/^background(-color)?$/.test(prop)) return 'bg'
  if (/^(border|outline)/.test(prop)) return 'line'
  if (/shadow$/.test(prop)) return 'shadow'
  return null
}
export function darken(token: string, as: Role): string {
  const c = parse(token)
  if (!c) return token
  const [hue, s, l] = toHsl(c)
  const a = c[3]
  // Greys pick up the same cool tint as the app's blue-grey palette.
  const h = s < 0.05 ? 222 : hue
  const tint = (max: number) => (s < 0.05 ? 0.12 : Math.min(s, max))
  const accent = s > 0.5 && l > 0.3 && l < 0.75
  if (as === 'shadow') return `rgb(0 0 0 / ${clamp(a * 2.5, 0, 0.6).toFixed(2)})`
  if (as === 'fg') {
    if (l >= 0.97) return token
    if (accent) return hsl(h, s, Math.max(l, 0.68), a)
    return hsl(h, s * 0.6, 0.93 - l * 0.55, a)
  }
  if (as === 'line') return hsl(h, tint(0.12), 0.17 + (1 - l) * 1.0, a)
  // Backgrounds
  if (accent) return token
  if (l < 0.35) return a < 0.5 ? `rgb(0 0 0 / ${clamp(a * 1.7).toFixed(2)})` : hsl(h, s * 0.4, 0.27, a)
  return hsl(h, tint(0.16), 0.1 + (1 - l) * 1.2, a)
}

const theme = "[data-theme='dark']"
export function darkTheme(): Plugin {
  return {
    postcssPlugin: 'dgpt-dark-theme',
    Once(root) {
      root.walkRules((rule: Rule) => {
        if (rule.selector.includes(theme)) return
        if (rule.parent?.type === 'atrule' && /keyframes/i.test((rule.parent as { name: string }).name))
          return
        const twin = rule.clone({ nodes: [] })
        rule.walkDecls((decl) => {
          const r = role(decl.prop)
          if (!r || !colorToken.test(decl.value)) return
          colorToken.lastIndex = 0
          twin.append(decl.clone({ value: decl.value.replace(colorToken, (t) => darken(t, r)) }))
        })
        colorToken.lastIndex = 0
        if (!twin.nodes.length) return
        twin.selectors = rule.selectors.map((sel) =>
          sel.startsWith(':root') ? ':root' + theme + sel.slice(5) : theme + ' ' + sel,
        )
        rule.after(twin)
      })
    },
  }
}
