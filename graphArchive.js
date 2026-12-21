import { makeMentions, relationshipText } from './archive.js'
import { profileValues } from './character.js'
import { GRAPH_WIDTH } from './graphLayout.js'

const shapeForType = {
  People: 'person',
  'Places and landscape': 'place',
  History: 'book',
  Culture: 'book',
  Religion: 'book',
  'Other lore': 'book',
  Factions: 'faction',
  'Politics and law': 'weapon',
}

const typeForShape = new Map([
  ['person', 'People'], ['place', 'Places and landscape'], ['faction', 'Factions'], ['event', 'History'],
])

export function archiveEntryDraft({ label, shape }) {
  return { name: label, type: typeForShape.get(shape) ?? 'Other lore' }
}

export function freeSlots(nodes) {
  const left = 96
  const top = 76
  const stepX = 192
  const stepY = 96
  const columns = Math.floor((GRAPH_WIDTH - 2 * left) / stepX) + 1
  const occupied = new Set()
  for (const { x, y } of nodes) {
    for (let column = 0; column < columns; column++) {
      if (Math.abs(x - (left + column * stepX)) >= 164) continue
      const nearestRow = Math.round((y - top) / stepY)
      for (let row = Math.max(0, nearestRow - 1); row <= nearestRow + 1; row++) {
        if (Math.abs(y - (top + row * stepY)) < 78) occupied.add(row * columns + column)
      }
    }
  }
  let slot = 0
  return () => {
    while (occupied.has(slot)) slot++
    const position = { x: left + (slot % columns) * stepX, y: top + Math.floor(slot / columns) * stepY }
    slot++
    return position
  }
}

const normalize = name => name.trim().toLowerCase()
const pairKey = (from, to) => JSON.stringify([from, to].sort())
const relationKey = (from, to, label) => JSON.stringify([from, to, normalize(label)])

export function syncArchive(graph, entries, entryIds, createId = () => crypto.randomUUID()) {
  const requested = new Set(entryIds)
  const nodeByEntry = new Map()
  const entryByName = new Map()
  const addedNodes = []
  const addedEdges = []
  const nextSlot = freeSlots(graph.nodes)
  for (const node of graph.nodes) {
    if (node.entryId && !nodeByEntry.has(node.entryId)) nodeByEntry.set(node.entryId, node.id)
  }
  for (const entry of entries) {
    const name = normalize(entry.name)
    if (!entryByName.has(name)) entryByName.set(name, entry.id)
    if (!requested.has(entry.id) || nodeByEntry.has(entry.id)) continue
    const node = {
      id: createId(), label: entry.name, shape: Object.hasOwn(shapeForType, entry.type) ? shapeForType[entry.type] : 'note',
      entryId: entry.id, url: '', ...nextSlot(),
    }
    nodeByEntry.set(entry.id, node.id)
    addedNodes.push(node)
  }
  // Exact names win over an alias used by more than one entry.
  for (const entry of entries) {
    for (const alias of entry.aliases ?? []) {
      const name = normalize(alias)
      if (!entryByName.has(name)) entryByName.set(name, entry.id)
    }
  }
  if (nodeByEntry.size < 2) {
    return addedNodes.length ? { ...graph, nodes: [...graph.nodes, ...addedNodes] } : graph
  }

  const pairs = new Set()
  const relations = new Set()
  const entryByNode = new Map(graph.nodes.filter(node => node.entryId).map(node => [node.id, node.entryId]))
  for (const { id, entryId } of addedNodes) entryByNode.set(id, entryId)
  for (const edge of graph.edges) {
    const from = entryByNode.get(edge.from)
    const to = entryByNode.get(edge.to)
    if (!from || !to) continue
    pairs.add(pairKey(from, to))
    relations.add(relationKey(from, to, edge.label))
    if (edge.archiveRelation) relations.add(relationKey(from, to, edge.archiveRelation))
    if (edge.direction === 'bidirectional' || edge.direction === 'undirected') {
      relations.add(relationKey(to, from, edge.label))
    }
  }
  const { matches } = makeMentions(entries)
  const linkedEntries = entries.filter(entry => nodeByEntry.has(entry.id))
  function add(from, to, label, style, direction = 'directed') {
    if (!to || from === to || !nodeByEntry.has(to)) return
    const pair = pairKey(from, to)
    const key = relationKey(from, to, label)
    if (style === 'dashed' ? pairs.has(pair) : relations.has(key)) return
    pairs.add(pair)
    relations.add(key)
    addedEdges.push({
      id: createId(), from: nodeByEntry.get(from), to: nodeByEntry.get(to),
      label, style, direction, entryId: '', url: '',
      ...(style === 'solid' && { archiveRelation: label }),
    })
  }
  // Recorded relationships carry more information than mention-only links.
  for (const entry of linkedEntries) {
    for (const relation of entry.relations ?? []) {
      const target = (relation.target ?? '').trim().replace(/^@/, '')
      const to = entryByName.get(normalize(target)) ?? (nodeByEntry.has(target) ? target : undefined)
      add(entry.id, relation.targetId || to, relation.kind?.trim() || 'Related to', 'solid')
    }
  }
  const mentioned = new Map()
  for (const entry of linkedEntries) {
    const fields = [entry.description, entry.notes, ...(entry.questions ?? []),
      ...(entry.relations ?? []).map(relationshipText), ...profileValues(entry.profile ?? {})]
    const targets = new Set()
    for (const field of fields) {
      if (typeof field !== 'string' || !field.includes('@')) continue
      for (const match of matches(field)) targets.add(match.entry.id)
    }
    mentioned.set(entry.id, targets)
  }
  for (const [from, targets] of mentioned) {
    for (const to of targets) {
      add(from, to, 'Mentions', 'dashed', mentioned.get(to)?.has(from) ? 'bidirectional' : 'directed')
    }
  }
  if (!addedNodes.length && !addedEdges.length) return graph
  return { ...graph, nodes: [...graph.nodes, ...addedNodes], edges: [...graph.edges, ...addedEdges] }
}
