import { emptyConnection, native, withClaude, type Connection, type Message } from './gateway'
export type Chat = {
  id: string
  title: string
  messages: Message[]
  saved: boolean
  demo: boolean
  updatedAt?: number
}
export function read<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('dgpt-' + name) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function write(name: string, value: unknown) {
  try {
    localStorage.setItem('dgpt-' + name, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function loadConnection(): Connection {
  try {
    const saved = native?.getConfig()
    if (saved) {
      // Older versions also stored a relay address. The key now only goes to the school.
      const { protocol, model, key, models } = JSON.parse(saved)
      if (typeof key === 'string' && key)
        return {
          ...emptyConnection,
          protocol: protocol || 'auto',
          model: model || '',
          key,
          // Lists saved by older versions lack the Claude models the key can call.
          models: withClaude(models || []),
        }
    }
  } catch {
    /* Require re-entry if Android's key is unavailable. */
  }
  const { protocol, model } = read('connection', emptyConnection)
  return { ...emptyConnection, protocol: protocol || emptyConnection.protocol, model: model || '' }
}
export function saveConnection(config: Connection, remember: boolean) {
  if (native && !native.setConfig(remember ? JSON.stringify(config) : '')) return false
  const { protocol, model } = config
  return write('connection', { protocol, model })
}
