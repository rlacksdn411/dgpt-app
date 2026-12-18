import { fetchLatestRelease } from './gateway'
import { read, write } from './storage'

export const appVersion = '2.3.2'
export const repoReleasesPrefix = 'https://github.com/rlacksdn411/dgpt-app/releases/'
export const repoReleasesUrl = repoReleasesPrefix + 'latest'
const checkIntervalMs = 12 * 3600 * 1000

export type UpdateInfo = {
  version: string
  url: string
  notes: string
}

export function parseVersion(raw: string): [number, number, number] | null {
  const m = /^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[+-].*)?\s*$/i.exec(raw)
  if (!m) return null
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)]
}

export function normalizeVersion(raw: string): string | null {
  const p = parseVersion(raw)
  return p ? p.join('.') : null
}

export function isNewer(latest: string, current = appVersion): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}

export function safeReleaseUrl(url?: string): string {
  const trimmed = (url ?? '').trim()
  return trimmed.startsWith(repoReleasesPrefix) ? trimmed : repoReleasesUrl
}

export function shouldAutoCheck(now = Date.now()): boolean {
  const last = read<number>('update-checked', 0)
  return !last || now - last >= checkIntervalMs
}

export function dismissedVersion(): string {
  const v = read<string>('update-dismissed', '')
  return typeof v === 'string' ? v : ''
}

export function dismissVersion(version: string) {
  write('update-dismissed', version)
}

export async function checkForUpdate(manual = false): Promise<UpdateInfo | null> {
  if (!manual && !shouldAutoCheck()) return null
  const release = await fetchLatestRelease()
  write('update-checked', Date.now())
  if (!release?.tag) return null
  const version = normalizeVersion(release.tag)
  if (!version || !isNewer(version, appVersion)) return null
  if (!manual && dismissedVersion() === version) return null
  return {
    version,
    url: safeReleaseUrl(release.url),
    notes: release.notes.trim(),
  }
}
