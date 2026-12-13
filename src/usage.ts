// Tokens this app used, per month and model, counted from each answer on this device.
// The gateway has no balance API, so credits are checked on the school site.
import type { Usage } from './gateway'
import { read, write } from './storage'

export type ModelUsage = { input: number; output: number; requests: number }
type Book = Record<string, Record<string, ModelUsage>>
const month = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')

export function recordUsage(model: string, used: Usage) {
  const book = read<Book>('usage', {})
  const m = (book[month()] ??= {})
  const row = (m[model] ??= { input: 0, output: 0, requests: 0 })
  row.input += used.input
  row.output += used.output
  row.requests += 1
  write('usage', book)
}
// Models with usage only, most used first. scope 'month' is the current month.
export function usageRows(scope: 'month' | 'all') {
  const book = read<Book>('usage', {})
  const totals: Record<string, ModelUsage> = {}
  for (const [key, models] of Object.entries(book)) {
    if (scope === 'month' && key !== month()) continue
    for (const [model, u] of Object.entries(models)) {
      const t = (totals[model] ??= { input: 0, output: 0, requests: 0 })
      t.input += u.input
      t.output += u.output
      t.requests += u.requests
    }
  }
  return Object.entries(totals)
    .filter(([, u]) => u.input + u.output > 0)
    .sort((a, b) => b[1].input + b[1].output - (a[1].input + a[1].output))
}
export const clearUsage = () => write('usage', {})
