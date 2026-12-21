import { characterGroups, characterSections } from './character.js'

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

function list(value, delimiter) {
  const items = Array.isArray(value) ? value : (value ?? '').split(delimiter)
  return items.map(item => item.trim()).filter(Boolean)
}

function normalizeEntry(entry) {
  const relations = Array.isArray(entry.relations) ? entry.relations
    : list(entry.relations, /\r?\n/).map(line => {
      const [kind, target = '', ...when] = line.split('|')
      return { kind: kind.trim(), target: target.trim(), when: when.join('|').trim() }
    })
  return {
    ...entry,
    aliases: list(entry.aliases, /[,\r\n]+/),
    questions: list(entry.questions, /\r?\n/),
    relations,
  }
}

export function relationshipText({ kind, target, when }) {
  return [kind, target, when].filter(Boolean).join(' · ')
}

export function loadArchive() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved?.entries)) {
      const removed = new Set(saved.entries.filter(isUneditedDemo).map(entry => entry.id))
      return {
        map: null,
        ...saved,
        entries: saved.entries.filter(entry => !removed.has(entry.id)).map(normalizeEntry),
        inbox: saved.inbox ?? [],
        pins: (saved.pins ?? []).filter(pin => !removed.has(pin.id)),
      }
    }
  } catch {
    // Start with a usable archive if browser storage cannot be read.
  }
  return { entries: [], inbox: [], map: null, pins: [] }
}

export function makeMentions(entries) {
  const names = new Map()
  for (const entry of entries) {
    if (entry.name && !names.has(entry.name.toLowerCase())) {
      names.set(entry.name.toLowerCase(), entry)
    }
  }
  const alternatives = [...names.keys()]
    .sort((a, b) => b.length - a.length)
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = alternatives.length
    ? new RegExp(`@(${alternatives.join('|')})(?![\\p{L}\\p{N}_])`, 'giu')
    : null

  return {
    matches(text = '') {
      return pattern ? Array.from(text.matchAll(pattern), match => ({
        text: match[0],
        index: match.index,
        entry: names.get(match[1].toLowerCase()),
      })).filter(match => match.entry) : []
    },
    missing(text = '') {
      // Mask recognized names so nearby prose is not mistaken for a placeholder.
      const unlinked = pattern ? text.replace(pattern, '') : text
      return [...new Set(Array.from(unlinked.matchAll(/@([^@\n,.!?;]+)/g), match => match[1].trim()).filter(Boolean))]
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

export function exportMarkdown(archive) {
  const fields = ['region', 'era', 'date', 'notes']
  const checklist = (heading, items) => items.length
    ? [`**${heading}**\n\n${items.map(item => `- ${item}`).join('\n')}`] : []
  const entries = archive.entries.map(entry => [
    `## ${entry.name}`,
    `Type: ${entry.type} | Status: ${entry.status}`,
    entry.description,
    ...fields.filter(field => entry[field]).map(field => `**${field}:** ${entry[field]}`),
    ...checklist('Aliases / former names', entry.aliases),
    ...checklist('Relationships', entry.relations.map(relationshipText)),
    ...checklist('Open questions', entry.questions),
    ...(entry.type === 'People' && entry.profile ? [
      ...characterGroups.flatMap(([group, fields]) => {
        const lines = fields.filter(([key]) => entry.profile[key]?.length).flatMap(([key, label, kind]) =>
          kind === 'list' ? checklist(label, entry.profile[key]) : [`**${label}:** ${entry.profile[key]}`])
        return lines.length ? [`### ${group}`, ...lines] : []
      }),
      ...characterSections.flatMap(([key, label, kind]) => {
        const value = entry.profile[key]
        if (!value?.length) return []
        return [`### ${label}`, kind === 'list' ? value.map(item => `- ${item}`).join('\n') : value]
      }),
    ] : []),
  ].join('\n\n'))
  const inbox = archive.inbox.map(idea => `- ${idea.text}`).join('\n')
  const graph = archive.graph
  let graphMarkdown = ''
  if (graph?.nodes.length) {
    const labels = new Map(graph.nodes.map(node => [node.id, node.label]))
    const entryNames = new Map(archive.entries.map(entry => [entry.id, entry.name]))
    const links = item => [entryNames.get(item.entryId), item.url].filter(Boolean).map(value => ` · ${value}`).join('')
    const nodes = graph.nodes.map(node => `- ${node.label} (${node.shape})${links(node)}`).join('\n')
    const edges = graph.edges.map(edge =>
      `- ${labels.get(edge.from)} → ${labels.get(edge.to)}: ${edge.label}${links(edge)}`).join('\n')
    graphMarkdown = `\n\n## Graph\n\n### Nodes\n\n${nodes}${edges ? `\n\n### Connections\n\n${edges}` : ''}`
  }
  const markdown = `# World Archive\n\n${entries.join('\n\n---\n\n')}\n\n## Inbox\n\n${inbox}${graphMarkdown}`
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }))
  const download = document.createElement('a')
  download.href = url
  download.download = 'world-archive.md'
  download.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
