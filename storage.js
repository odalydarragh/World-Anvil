import { normalizeArchive, storageKey } from './archive.js'

export const worldsIndexKey = 'world-archive-worlds-v1'
const activeKey = 'world-archive-active-v1'
const worldKey = worldId => worldId === 'default' ? storageKey : `${storageKey}:${worldId}`
const mediaPrefix = worldId => `${worldId}:`
const sessionData = new Map()
const sessionMedia = new Map()

// Resolve writes on transaction completion, not on request success: a quota
// error can still abort the transaction after the individual put succeeded.
function mediaTransaction(mode, operation) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('world-archive-media-v1', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('media')
    open.onerror = () => reject(open.error)
    open.onblocked = () => {
      open.onsuccess = () => open.result.close()
      reject(new Error('Media database is blocked.'))
    }
    open.onsuccess = () => {
      const db = open.result
      try {
        const transaction = db.transaction('media', mode)
        const request = operation(transaction.objectStore('media'))
        transaction.oncomplete = () => resolve(request.result)
        transaction.onabort = () => reject(transaction.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function saveMediaBlob(id, dataUrl) {
  try {
    await mediaTransaction('readwrite', store => store.put(dataUrl, id))
    sessionMedia.delete(id)
    return true
  } catch {
    sessionMedia.set(id, dataUrl)
    return false
  }
}

export async function loadMediaBlob(id) {
  if (sessionMedia.has(id)) return sessionMedia.get(id)
  try {
    return (await mediaTransaction('readonly', store => store.get(id))) ?? null
  } catch {
    return null
  }
}

export async function deleteMediaBlob(id) {
  sessionMedia.delete(id)
  await mediaTransaction('readwrite', store => store.delete(id)).catch(() => {})
}

export async function clearWorldMedia(worldId) {
  const prefix = mediaPrefix(worldId)
  for (const key of sessionMedia.keys()) {
    if (key.startsWith(prefix)) sessionMedia.delete(key)
  }
  await mediaTransaction('readwrite', store =>
    store.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`))).catch(() => {})
}

function read(key, durableOnly = false) {
  if (!durableOnly && sessionData.has(key)) return sessionData.get(key)
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function readJson(key, durableOnly) {
  try {
    return JSON.parse(read(key, durableOnly))
  } catch {
    return null
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    sessionData.delete(key)
    return true
  } catch {
    sessionData.set(key, value)
    return false
  }
}

const writeIndex = worlds => write(worldsIndexKey, JSON.stringify(worlds))

export function listWorlds() {
  const index = readJson(worldsIndexKey)
  const worlds = Array.isArray(index) ? index.filter(item =>
    typeof item?.id === 'string' && item.id && typeof item.name === 'string' && item.name) : []
  // Register the old save in place. Never rewrite it just to open the app.
  if (!worlds.length || (!worlds.some(world => world.id === 'default') && read(storageKey) !== null)) {
    worlds.unshift({ id: 'default', name: 'My World', updated: Date.now() })
    writeIndex(worlds)
  }
  return worlds
}

export function getActiveWorldId() {
  const worlds = listWorlds()
  const active = read(activeKey)
  return worlds.some(world => world.id === active) ? active : worlds[0].id
}

export function setActiveWorldId(id) {
  return listWorlds().some(world => world.id === id) && write(activeKey, id)
}

export function loadWorldData(worldId) {
  return normalizeArchive(readJson(worldKey(worldId)))
}

// Reusing an unchanged image avoids copying megabytes into IndexedDB every
// time an unrelated entry is edited. Weak keys let closed worlds be collected.
const savedImages = new WeakMap()

export async function hydrateWorldMedia(raw) {
  const archive = normalizeArchive(raw)
  await Promise.all(archive.maps.map(async map => {
    if (!map.src.startsWith('idb:')) return
    const key = map.src.slice(4)
    const src = await loadMediaBlob(key)
    if (src) {
      map.src = src
      savedImages.set(map, { key, src })
    }
  }))
  return archive
}

function mediaKeys(archive, worldId) {
  const keys = new Set()
  for (const map of archive.maps) {
    if (map.src.startsWith(`idb:${mediaPrefix(worldId)}`)) keys.add(map.src.slice(4))
  }
  return keys
}

async function persist(worldId, raw) {
  const key = worldKey(worldId)
  const previous = mediaKeys(normalizeArchive(readJson(key, true)), worldId)
  const { map, pins, ...archive } = normalizeArchive(raw)
  for (const image of archive.maps) {
    if (!image.src.startsWith('data:')) continue
    const original = raw.maps?.find(item => item?.id === image.id) ?? raw.map
    const cached = savedImages.get(original)
    if (cached?.src === image.src && previous.has(cached.key)) {
      image.src = `idb:${cached.key}`
      continue
    }
    // Never overwrite media referenced by the previous save: the following
    // localStorage write may fail even if IndexedDB still has room.
    const mediaKey = `${mediaPrefix(worldId)}${crypto.randomUUID()}`
    if (await saveMediaBlob(mediaKey, image.src)) {
      if (original && typeof original === 'object') savedImages.set(original, { key: mediaKey, src: image.src })
      image.src = `idb:${mediaKey}`
    } else {
      // No durable media store: keep the image inline when it fits. Do not
      // commit an idb: reference to memory that disappears after a refresh.
      sessionMedia.delete(mediaKey)
    }
  }

  const serialized = JSON.stringify(archive)
  const saved = write(key, serialized)
  const worlds = listWorlds()
  const world = worlds.find(item => item.id === worldId)
  if (world) world.updated = Date.now()
  else worlds.push({ id: worldId, name: 'Untitled World', updated: Date.now() })
  const indexed = writeIndex(worlds)
  if (saved && previous.size) {
    const current = mediaKeys(archive, worldId)
    await Promise.all([...previous].filter(id => !current.has(id)).map(deleteMediaBlob))
  }
  return saved && indexed
}

// An earlier map upload must not overwrite a newer edit or resurrect a
// deleted world when its IndexedDB transaction eventually finishes.
const pending = new Map()
function enqueue(worldId, task) {
  const prior = pending.get(worldId)
  const next = prior ? prior.then(task, task) : task()
  pending.set(worldId, next)
  return next.finally(() => {
    if (pending.get(worldId) === next) pending.delete(worldId)
  })
}

export function saveWorldData(worldId, archive) {
  return enqueue(worldId, () => persist(worldId, archive))
}

export async function createWorld(name, initialArchive = {}) {
  const world = { id: crypto.randomUUID(), name: name.trim() || 'Untitled World', updated: Date.now() }
  writeIndex([...listWorlds(), world])
  await saveWorldData(world.id, initialArchive)
  return listWorlds().find(item => item.id === world.id)
}

export function renameWorld(worldId, name) {
  const worlds = listWorlds()
  const world = worlds.find(item => item.id === worldId)
  if (!world || !name.trim()) return false
  world.name = name.trim()
  world.updated = Date.now()
  return writeIndex(worlds)
}

export function deleteWorld(worldId) {
  return enqueue(worldId, async () => {
    const remaining = listWorlds().filter(world => world.id !== worldId)
    const removed = write(worldKey(worldId), null)
    writeIndex(remaining)
    if (read(activeKey) === worldId) write(activeKey, remaining[0]?.id ?? 'default')
    if (removed) await clearWorldMedia(worldId)
    return removed
  })
}
