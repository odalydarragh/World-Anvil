import { characterGroups, characterSections, profileValues } from './character.js'

export const storageKey = 'world-archive-v1'
export const statuses = ['Idea', 'Draft', 'Established']

// Recognize the original demo entries without keeping their text in the app.
const demoFingerprints = [
  2811317047, 688715268, 1814794202, 1155608069,
  3482075616, 374650091, 2879117393, 1657366196,
]
const demoFields = ['name', 'type', 'status', 'region', 'description', 'aliases',
  'notes', 'questions', 'relations', 'era', 'date', 'order']

function isUneditedDemo(entry) {
  const match = /^seed([0-7])$/.exec(entry.id)
  if (!match) return false
  const content = JSON.stringify(demoFields.map(field => entry[field] ?? ''))
  let hash = 2166136261
  for (const character of content) {
    hash = Math.imul(hash ^ character.codePointAt(0), 16777619)
  }
  return (hash >>> 0) === demoFingerprints[Number(match[1])]
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const array = value => Array.isArray(value) ? value : []
const text = value => typeof value === 'string' ? value.trim() : ''
const number = (value, fallback = 0) => {
  const n = typeof value === 'number' ? value : Number(text(value) || NaN)
  return Number.isFinite(n) ? n : fallback
}
const id = value => text(value) || crypto.randomUUID()

function list(value, delimiter = /\r?\n/) {
  const items = Array.isArray(value) ? value : text(value).split(delimiter)
  return items.map(text).filter(Boolean)
}

const profileFields = characterGroups.flatMap(([, fields]) => fields).concat(characterSections)
function normalizeProfile(profile) {
  const result = { ...profile }
  for (const [key, , kind] of profileFields) {
    if (key in result) result[key] = kind === 'list' ? list(result[key]) : text(result[key])
  }
  return result
}

function relation(value) {
  if (isRecord(value)) return { ...value, kind: text(value.kind), target: text(value.target), when: text(value.when) }
  const [kind, target, ...when] = text(value).split('|')
  return { kind: text(kind), target: text(target), when: text(when.join('|')) }
}

export function normalizeEntry(entry) {
  const relations = Array.isArray(entry.relations) ? entry.relations : list(entry.relations)
  const { image, ...fields } = entry
  return {
    ...fields,
    ...(text(image) && { image: text(image) }),
    id: id(entry.id),
    name: text(entry.name),
    type: text(entry.type) || 'Other lore',
    status: text(entry.status) || statuses[0],
    region: text(entry.region),
    era: text(entry.era),
    date: typeof entry.date === 'number' ? String(entry.date) : text(entry.date),
    order: typeof entry.order === 'number' ? entry.order : text(entry.order),
    description: text(entry.description),
    notes: text(entry.notes),
    aliases: list(entry.aliases, /[,\r\n]+/),
    tags: [...new Set(list(entry.tags, /[,\r\n]+/))],
    updated: number(entry.updated),
    questions: list(entry.questions),
    relations: relations.map(relation).filter(({ kind, target, when }) => kind || target || when),
    ...(entry.profile !== undefined && { profile: normalizeProfile(isRecord(entry.profile) ? entry.profile : {}) }),
  }
}

export function relationshipText({ kind, target, when }) {
  return [kind, target, when].filter(Boolean).join(' · ')
}

export function allEntryMentions(entry) {
  const normalized = normalizeEntry(entry)
  return [
    normalized.description, normalized.notes, ...normalized.relations.map(relationshipText),
    ...normalized.questions, ...(normalized.type === 'People' ? profileValues(normalized.profile) : []),
  ].filter(value => text(value))
}

function uniqueIds(items) {
  const seen = new Set()
  return items.map(item => {
    if (seen.has(item.id)) item = { ...item, id: crypto.randomUUID() }
    seen.add(item.id)
    return item
  })
}

function normalizePins(pins, entries) {
  return array(pins).filter(isRecord).flatMap(pin => {
    const entryId = text(pin.entryId) || text(pin.id)
    const x = number(pin.x, NaN)
    const y = number(pin.y, NaN)
    if (!entries.has(entryId) || !(x >= 0 && x <= 100 && y >= 0 && y <= 100)) return []
    return [{ ...pin, id: text(pin.id) || entryId, x, y, ...(pin.entryId && { entryId }) }]
  })
}

function normalizeMap(value, index, entries) {
  const map = typeof value === 'string' ? { src: value } : value
  if (!text(map?.src)) return []
  // Azgaar's raw SVG is already encoded in src; retaining both can exhaust browser storage.
  const { svg, ...metadata } = map
  return [{
    ...metadata, id: id(map.id), name: text(map.name) || `Map ${index + 1}`,
    src: text(map.src), source: text(map.source), era: text(map.era),
    year: typeof map.year === 'number' ? map.year : text(map.year),
    description: text(map.description), scaleUnit: text(map.scaleUnit),
    scalePerWidth: Math.max(0, number(map.scalePerWidth)),
    pins: normalizePins(map.pins, entries),
  }]
}

function normalizeGraph(graph, entries) {
  const item = value => ({
    ...value, id: id(value.id), label: text(value.label),
    entryId: entries.has(value.entryId) ? value.entryId : '', url: text(value.url),
  })
  const nodes = uniqueIds(array(graph?.nodes).filter(isRecord).map(node => ({
    ...item(node), shape: text(node.shape) || 'note',
    x: number(node.x, 480), y: number(node.y, 320),
  })))
  const nodeIds = new Set(nodes.map(node => node.id))
  const edges = uniqueIds(array(graph?.edges).filter(edge =>
    nodeIds.has(edge?.from) && nodeIds.has(edge?.to) && edge.from !== edge.to).map(item))
  return { ...(isRecord(graph) && graph), nodes, edges }
}

export function normalizeArchive(raw) {
  const { calendar, ...data } = isRecord(raw) ? raw : {}
  const entries = uniqueIds(array(data.entries).filter(isRecord).filter(entry => !isUneditedDemo(entry)).map(normalizeEntry))
  const entryIds = new Set(entries.map(entry => entry.id))
  const inbox = uniqueIds(array(data.inbox).flatMap(value => {
    const idea = typeof value === 'string' ? { text: value } : value
    return text(idea?.text) ? [{ ...idea, id: id(idea.id), text: text(idea.text) }] : []
  }))
  // An explicit empty array means the last map was removed, even if a legacy mirror remains.
  const legacyMap = typeof data.map === 'string' ? { src: data.map } : data.map
  const source = Array.isArray(data.maps) ? data.maps
    : legacyMap ? [{ ...legacyMap, id: legacyMap.id || 'legacy-map', pins: data.pins ?? legacyMap.pins }] : []
  const maps = uniqueIds(source.flatMap((map, index) => normalizeMap(map, index, entryIds)))
  return {
    ...data, entries, inbox, maps, map: maps[0] ?? null,
    ...(isRecord(calendar) && { calendar: { ...calendar } }),
    pins: maps[0]?.pins ?? (Array.isArray(data.maps) ? [] : normalizePins(data.pins, entryIds)),
    graph: normalizeGraph(data.graph, entryIds),
  }
}

export function loadArchive() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved?.entries)) {
      const archive = normalizeArchive(saved)
      if (Array.isArray(saved.maps)) return archive
      // Legacy callers still edit map/pins directly and stringify the result.
      const { maps, ...legacy } = archive
      return { ...legacy, map: saved.map ?? null }
    }
  } catch {
    // Start with a usable archive if browser storage cannot be read.
  }
  return { entries: [], inbox: [], map: null, pins: [] }
}

export function makeMentions(entries) {
  const names = new Map()
  function add(value, entry, matchedAlias) {
    const key = text(value).toLowerCase()
    if (key && !names.has(key)) names.set(key, { entry, matchedAlias })
  }
  for (const entry of entries) add(entry.name, entry, false)
  for (const entry of entries) {
    for (const alias of list(entry.aliases, /[,\r\n]+/)) add(alias, entry, true)
  }
  const alternatives = [...names.keys()]
    .sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = alternatives.length
    ? new RegExp(`@(${alternatives.join('|')})(?![\\p{L}\\p{M}\\p{N}_])`, 'giu')
    : null

  return {
    matches(text = '') {
      return pattern ? Array.from(text.matchAll(pattern), match => ({
        text: match[0],
        index: match.index,
        ...names.get(match[1].toLowerCase()),
      })).filter(match => match.entry) : []
    },
    missing(text = '') {
      // Mask recognized names so nearby prose is not mistaken for a placeholder.
      const unlinked = pattern ? text.replace(pattern, ';') : text
      const stop = /\s+(?:and|or|with|from|to|is|was|are|were|has|had)(?=\s|$)/
      const names = Array.from(unlinked.matchAll(/@([^@\n,.!?;:()[\]"'’—–]+)/g),
        match => match[1].trim().split(stop, 1)[0])
      return [...new Set(names.filter(Boolean))]
    },
  }
}

export function sortOrder(entry) {
  const order = String(entry.order ?? '').trim()
  return order && Number.isFinite(Number(order)) ? Number(order) : Infinity
}

export function questionsFor(entries) {
  return entries.flatMap(entry => entry.questions
    .map((question, index) => ({ entry, question, id: `${entry.id}-${index}` })))
}

function requirePortableMedia(archive) {
  if (archive.maps.some(map => map.src.startsWith('idb:')) ||
      archive.entries.some(entry => entry.image?.startsWith('idb:'))) {
    throw new Error('An image is missing from this backup. Load all maps and portraits before exporting.')
  }
}

export function parseArchiveJson(input) {
  let value
  try {
    value = JSON.parse(input)
  } catch {
    throw new Error('This file is not valid JSON. Choose a World Archive backup.')
  }
  if (!isRecord(value)) throw new Error('This file does not contain a World Archive.')
  if (value.version !== undefined && ![1, 2].includes(value.version)) {
    throw new Error('This backup version is not supported. Try a newer version of World Archive.')
  }
  const data = 'archive' in value ? value.archive : value
  if (!Array.isArray(data?.entries)) throw new Error('The archive must contain a list of entries.')
  const invalid = data.entries.findIndex(entry => !text(entry?.name))
  if (invalid !== -1) throw new Error(`Entry ${invalid + 1} is missing a name.`)
  const archive = normalizeArchive(data)
  requirePortableMedia(archive)
  return { archive, worldName: text(value.worldName) }
}

// Keep both items when unrelated archives reused an id. A stable suffix also
// lets a repeated import find its own items without overwriting local changes.
function mergeItem(items, item, same) {
  let key = item.id
  let suffix = 2
  while (items.has(key)) {
    const existing = items.get(key)
    if (same(existing)) {
      // Fill missing metadata from newer backups, preserving local values.
      const merged = { ...item, ...existing }
      items.set(key, merged)
      return merged
    }
    key = `${item.id}-${suffix++}`
  }
  const added = { ...item, id: key }
  items.set(key, added)
  return added
}

const byId = items => new Map(items.map(item => [item.id, item]))

export function mergeArchives(current, incoming) {
  const result = normalizeArchive(current)
  const added = normalizeArchive(incoming)
  if (added.calendar) result.calendar = { ...added.calendar, ...result.calendar }
  const entries = byId(result.entries)
  const names = new Map(result.entries.map(entry => [entry.name.toLowerCase(), entry]))
  const remap = new Map()
  for (const entry of added.entries) {
    const key = entry.name.toLowerCase()
    const duplicate = entries.get(entry.id) ?? names.get(key)
    remap.set(entry.id, duplicate?.id ?? entry.id)
    if (duplicate) continue
    entries.set(entry.id, entry)
    names.set(key, entry)
  }
  const inbox = byId(result.inbox)
  const ideas = new Set(result.inbox.map(idea => idea.text))
  for (const idea of added.inbox) {
    if (!ideas.has(idea.text)) mergeItem(inbox, idea, existing => existing.text === idea.text)
    ideas.add(idea.text)
  }

  const maps = byId(result.maps)
  for (const map of added.maps) {
    const target = mergeItem(maps, { ...map, pins: [] }, existing => existing.src === map.src)
    target.scaleUnit ||= map.scaleUnit
    target.scalePerWidth ||= map.scalePerWidth
    for (const pin of map.pins) {
      const entryId = remap.get(pin.entryId || pin.id)
      const mapped = pin.entryId ? { ...pin, entryId } : { ...pin, id: entryId }
      const index = target.pins.findIndex(p => (p.entryId || p.id) === entryId &&
        (p.pinId && pin.pinId ? p.pinId === pin.pinId : p.x === pin.x && p.y === pin.y))
      if (index === -1) target.pins.push(mapped)
      else target.pins[index] = { ...mapped, ...target.pins[index] }
    }
  }

  const nodes = byId(result.graph.nodes)
  const edges = byId(result.graph.edges)
  const nodeIds = new Map()
  for (const node of added.graph.nodes) {
    const entryId = remap.get(node.entryId) ?? ''
    const target = mergeItem(nodes, { ...node, entryId }, existing =>
      existing.label === node.label && existing.entryId === entryId && existing.shape === node.shape)
    nodeIds.set(node.id, target.id)
  }
  for (const edge of added.graph.edges) {
    const from = nodeIds.get(edge.from)
    const to = nodeIds.get(edge.to)
    const entryId = remap.get(edge.entryId) ?? ''
    mergeItem(edges, { ...edge, from, to, entryId }, existing =>
      existing.from === from && existing.to === to && existing.label === edge.label && existing.entryId === entryId)
  }
  return normalizeArchive({
    ...result, entries: [...entries.values()], inbox: [...inbox.values()], maps: [...maps.values()],
    graph: { ...result.graph, nodes: [...nodes.values()], edges: [...edges.values()] },
  })
}

function entryMarkdown(entry, heading) {
  const fields = ['region', 'era', 'date', 'notes']
  const checklist = (heading, items) => items.length
    ? [`**${heading}**\n\n${items.map(item => `- ${item}`).join('\n')}`] : []
  return [
    `${heading} ${entry.name}`,
    `Type: ${entry.type} | Status: ${entry.status}`,
    ...(entry.tags.length ? [entry.tags.map(tag => `#${tag.replace(/\s+/g, '-')}`).join(' ')] : []),
    entry.description,
    ...fields.filter(field => entry[field]).map(field => `**${field}:** ${entry[field]}`),
    ...checklist('Aliases / former names', entry.aliases),
    ...checklist('Relationships', entry.relations.map(relationshipText)),
    ...checklist('Open questions', entry.questions),
    ...(entry.type === 'People' && entry.profile ? [
      ...characterGroups.flatMap(([group, fields]) => {
        const lines = fields.filter(([key]) => entry.profile[key]?.length).flatMap(([key, label, kind]) =>
          kind === 'list' ? checklist(label, entry.profile[key]) : [`**${label}:** ${entry.profile[key]}`])
        return lines.length ? [`${heading}# ${group}`, ...lines] : []
      }),
      ...characterSections.flatMap(([key, label, kind]) => {
        const value = entry.profile[key]
        if (!value?.length) return []
        return [`${heading}# ${label}`, kind === 'list' ? value.map(item => `- ${item}`).join('\n') : value]
      }),
    ] : []),
  ].join('\n\n')
}

export function buildEntryMarkdown(entry) {
  return entryMarkdown(normalizeEntry(entry), '#')
}

export function buildMarkdown(raw, worldName, { wikilinks = false } = {}) {
  const archive = normalizeArchive(raw)
  const entries = archive.entries.map(entry => entryMarkdown(entry, '##'))
  const inbox = archive.inbox.map(idea => `- ${idea.text}`).join('\n')
  const entryNames = new Map(archive.entries.map(entry => [entry.id, entry.name]))
  const maps = archive.maps.map(map => {
    const width = number(map.scaleWidth) || map.scalePerWidth
    const details = [map.source, map.era, map.year, width && `${width} ${map.scaleUnit} across`]
      .filter(Boolean).join(' · ')
    const pins = map.pins.map(pin => `- ${entryNames.get(pin.entryId || pin.id)} (${pin.x}%, ${pin.y}%)`).join('\n')
    return [`### ${map.name}`, details, map.description, pins].filter(Boolean).join('\n\n')
  })
  const graph = archive.graph
  let graphMarkdown = ''
  if (graph.nodes.length) {
    const labels = new Map(graph.nodes.map(node => [node.id, node.label]))
    const links = item => [entryNames.get(item.entryId), item.url].filter(Boolean).map(value => ` · ${value}`).join('')
    const nodes = graph.nodes.map(node => `- ${node.label} (${node.shape})${links(node)}`).join('\n')
    const edges = graph.edges.map(edge =>
      `- ${labels.get(edge.from)} → ${labels.get(edge.to)}: ${edge.label}${links(edge)}`).join('\n')
    graphMarkdown = `\n\n## Graph\n\n### Nodes\n\n${nodes}${edges ? `\n\n### Connections\n\n${edges}` : ''}`
  }
  const mapsMarkdown = maps.length ? `\n\n## Maps\n\n${maps.join('\n\n')}` : ''
  const markdown = `# ${text(worldName) || 'World Archive'}\n\n${entries.join('\n\n---\n\n')}\n\n## Inbox\n\n${inbox}${mapsMarkdown}${graphMarkdown}`
  if (!wikilinks) return markdown
  let start = 0
  let linked = ''
  for (const match of makeMentions(archive.entries).matches(markdown)) {
    linked += markdown.slice(start, match.index) + `[[${match.entry.name}]]`
    start = match.index + match.text.length
  }
  return linked + markdown.slice(start)
}

function downloadFile(contents, type, worldName, extension) {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const download = document.createElement('a')
  download.href = url
  const filename = text(worldName).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  download.download = `${filename || 'world-archive'}.${extension}`
  download.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportMarkdown(archive, worldName, options) {
  downloadFile(buildMarkdown(archive, worldName, options), 'text/markdown', worldName, 'md')
}

export function exportArchiveJson(raw, worldName) {
  const archive = normalizeArchive(raw)
  requirePortableMedia(archive)
  // Omit legacy mirrors so a large map is only present once.
  const { map, pins, ...data } = archive
  const backup = {
    version: 2, exportedAt: new Date().toISOString(),
    worldName: text(worldName) || 'World Archive', archive: data,
  }
  downloadFile(JSON.stringify(backup, null, 2), 'application/json', worldName, 'json')
}
