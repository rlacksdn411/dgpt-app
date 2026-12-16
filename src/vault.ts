// Encrypted chat history in IndexedDB.
// Every record is sealed with AES-256-GCM before it is written. On Android the AES key
// itself is stored only wrapped by the Android Keystore, so the database files alone
// cannot be read. Photos are stored as separate encrypted records and loaded when a
// chat is opened.
import { native, type Personal } from './gateway'
import type { Chat } from './storage'

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
const DB = 'dgpt-vault'
let database: Promise<IDBDatabase> | null = null
let keyPromise: Promise<CryptoKey> | null = null

function db() {
  database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      for (const name of ['meta', 'chats', 'images']) req.result.createObjectStore(name)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return database
}
function call<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const req = run(d.transaction(store, mode).objectStore(store))
        req.onsuccess = () => resolve(req.result as T)
        req.onerror = () => reject(req.error)
      }),
  )
}
const get = <T>(store: string, id: string) => call<T | undefined>(store, 'readonly', (s) => s.get(id))
const put = (store: string, id: string, value: unknown) => call(store, 'readwrite', (s) => s.put(value, id))
const remove = (store: string, id: string) => call(store, 'readwrite', (s) => s.delete(id))
const all = <T>(store: string) => call<T[]>(store, 'readonly', (s) => s.getAll())
const keys = (store: string) => call<string[]>(store, 'readonly', (s) => s.getAllKeys())

const b64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

// null means the page is temporarily locked; "" means the bridge refused the ticket.
// "!" means the Keystore could not wrap/unwrap the vault key (corrupted or lost key).
async function withUnlock(run: () => string | null): Promise<string> {
  let value = run()
  while (value === null) {
    await new Promise<void>((resolve) =>
      window.addEventListener('dgpt-unlocked', () => resolve(), { once: true }),
    )
    value = run()
  }
  return value
}

async function createKey(): Promise<CryptoKey> {
  const bridge = native
  if (bridge?.wrapKey && bridge.unwrapKey) {
    const wrapped = await get<string>('meta', 'wrapped')
    if (wrapped) {
      const raw = await withUnlock(() => bridge.unwrapKey!(wrapped))
      if (raw === '!') throw Error('keystore')
      if (!raw) throw Error('unavailable')
      const bytes = unb64(raw)
      const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
      bytes.fill(0)
      return key
    }
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const sealed = await withUnlock(() => bridge.wrapKey!(b64(bytes)))
    if (sealed === '!') throw Error('keystore')
    if (!sealed) throw Error('unavailable')
    const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
    bytes.fill(0)
    await put('meta', 'wrapped', sealed)
    return key
  }
  // Browsers have no Keystore: keep a non-extractable key in the database.
  const stored = await get<CryptoKey>('meta', 'key')
  if (stored) return stored
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  await put('meta', 'key', key)
  return key
}
const key = () =>
  (keyPromise ??= createKey().catch((err) => {
    keyPromise = null
    throw err
  }))

async function seal(bytes: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), bytes) }
}
async function open(box: Sealed) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, await key(), box.data))
}
const encode = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>

// Chats are stored without photo bytes; each photo keeps only its id.
function strip(chat: Chat): Chat {
  return {
    ...chat,
    messages: chat.messages.map((m) =>
      m.images ? { ...m, images: m.images.map(({ name, type, id }) => ({ name, type, id, data: '' })) } : m,
    ),
  }
}
const imageIds = (chat: Chat) =>
  chat.messages.flatMap((m) => (m.images ?? []).flatMap((p) => (p.id ? [p.id] : [])))

export async function loadChats(): Promise<Chat[]> {
  // Ensure the vault key unlocks first so a missing Keystore key still surfaces 'locked'.
  await key()
  const boxes = await all<Sealed & { order: number }>('chats')
  const loaded = await Promise.all(
    boxes.map(async (b) => {
      try {
        const chat = JSON.parse(new TextDecoder().decode(await open(b))) as Chat
        return chat && typeof chat.id === 'string' && Array.isArray(chat.messages)
          ? { order: b.order, chat }
          : null
      } catch {
        return null
      }
    }),
  )
  return loaded
    .filter((x): x is { order: number; chat: Chat } => x !== null)
    .sort((a, b) => a.order - b.order)
    .map((c) => c.chat)
}

let stored: Promise<Set<string>> | null = null
let written = new Map<string, { chat: Chat; order: number }>()
let queue: Promise<unknown> = Promise.resolve()

// Remember what is already on disk, so later saves write only the changes.
export function remember(list: Chat[]) {
  written = new Map(list.map((chat, order) => [chat.id, { chat, order }]))
}

// Saves run one after another, in call order. Photos are written once, under the id
// they got when attached.
export function saveChats(list: Chat[]): Promise<void> {
  const run = queue.then(async () => {
    stored ??= keys('images').then((ids) => new Set(ids))
    const onDisk = await stored
    const next = new Map<string, { chat: Chat; order: number }>()
    for (const [order, chat] of list.entries()) {
      next.set(chat.id, { chat, order })
      const before = written.get(chat.id)
      if (before?.chat === chat && before.order === order) continue
      for (const m of chat.messages)
        for (const p of m.images ?? [])
          if (p.id && p.data && !onDisk.has(p.id)) {
            await put('images', p.id, await seal(unb64(p.data)))
            onDisk.add(p.id)
          }
      await put('chats', chat.id, { ...(await seal(encode(JSON.stringify(strip(chat))))), order })
    }
    const retained = new Set(list.flatMap(imageIds))
    for (const [id, old] of written) {
      if (next.has(id)) continue
      await remove('chats', id)
      for (const image of imageIds(old.chat)) {
        if (retained.has(image)) continue
        await remove('images', image)
        onDisk.delete(image)
      }
    }
    written = next
  })
  queue = run.catch(() => {})
  return run
}

// Fill in the photo bytes of a chat loaded from the vault.
export async function hydrate(chat: Chat): Promise<Chat> {
  if (!chat.messages.some((m) => m.images?.some((p) => p.id && !p.data))) return chat
  const messages = await Promise.all(
    chat.messages.map(async (m) =>
      !m.images
        ? m
        : {
            ...m,
            images: await Promise.all(
              m.images.map(async (p) => {
                if (p.data || !p.id) return p
                try {
                  const box = await get<Sealed>('images', p.id)
                  return box ? { ...p, data: b64(await open(box)) } : p
                } catch {
                  return p
                }
              }),
            ),
          },
    ),
  )
  return { ...chat, messages }
}

// Remove images no chat refers to (e.g. after a failed write).
export async function sweep(list: Chat[]) {
  const used = new Set(list.flatMap(imageIds))
  for (const id of await keys('images')) if (!used.has(id)) await remove('images', id)
}

// 사용자 맞춤 인텔리전스 (instructions, memories, toggles), sealed like the chats.
export const defaultPersonal: Personal = {
  instructions: '',
  memoryOn: false,
  memories: [],
  followUps: false,
  place: 'off',
  mcp: [],
}
export async function loadPersonal(): Promise<Personal> {
  const box = await get<Sealed>('meta', 'personal')
  if (!box) return defaultPersonal
  const saved: Personal = JSON.parse(new TextDecoder().decode(await open(box)))
  // Legacy versions also stored 'school'. Only an explicit phone fix opts in.
  if (saved.place !== 'phone' || !saved.phonePlace?.city) {
    saved.place = 'off'
    delete saved.phonePlace
  }
  return { ...defaultPersonal, ...saved }
}
// Serialize personal settings separately from chat/image writes and coalesce rapid toggles.
let personalQueue: Promise<unknown> = Promise.resolve()
let pendingPersonal: Personal | null = null
let personalFlush: Promise<void> | null = null
export function savePersonal(p: Personal): Promise<void> {
  pendingPersonal = p
  if (personalFlush) return personalFlush
  personalFlush = personalQueue.then(async () => {
    while (pendingPersonal) {
      const next = pendingPersonal
      pendingPersonal = null
      await put('meta', 'personal', await seal(encode(JSON.stringify(next))))
    }
  })
  const run = personalFlush
  personalQueue = run.catch(() => {})
  void run.finally(() => {
    if (personalFlush === run) personalFlush = null
  })
  return run
}

export async function wipe() {
  keyPromise = null
  stored = null
  written = new Map()
  pendingPersonal = null
  personalFlush = null
  const d = await db()
  d.close()
  database = null
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB)
    req.onsuccess = req.onerror = req.onblocked = resolve
  })
}
