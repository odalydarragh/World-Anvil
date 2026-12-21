import { makeMentions, relationshipText } from './archive.js'
import { profileValues } from './character.js'

function entryTexts(entry) {
  const profile = entry.type === 'People' ? profileValues(entry.profile ?? {}) : []
  return [
    entry.description,
    entry.notes,
    ...(entry.relations ?? []).map(relationshipText),
    ...profile,
  ].filter(value => typeof value === 'string' && value)
}

export function analyzeArchiveHealth(archive) {
  const entries = archive.entries ?? []
  const mentions = makeMentions(entries)
  const byLowerName = new Map()
  for (const entry of entries) {
    if (entry.name) byLowerName.set(entry.name.toLowerCase(), entry)
    for (const alias of entry.aliases ?? []) {
      const key = alias.toLowerCase()
      if (key && !byLowerName.has(key)) byLowerName.set(key, entry)
    }
  }

  const outbound = new Map(entries.map(entry => [entry.id, new Set()]))
  const inbound = new Map(entries.map(entry => [entry.id, new Set()]))
  const unresolvedMentions = []
  const unlinkedTargets = []
  const stubs = []
  const undatedHistory = []
  const withQuestions = []

  for (const entry of entries) {
    const texts = entryTexts(entry)
    const missingSet = new Set()

    for (const text of texts) {
      for (const match of mentions.matches(text)) {
        if (match.entry.id !== entry.id) {
          outbound.get(entry.id).add(match.entry.id)
          inbound.get(match.entry.id).add(entry.id)
        }
      }
      for (const name of mentions.missing(text)) {
        missingSet.add(name)
      }
    }

    for (const name of missingSet) {
      unresolvedMentions.push({ entry, name })
    }

    for (const relation of entry.relations ?? []) {
      const targetName = relation.target?.trim().replace(/^@\s*/, '')
      if (!targetName) continue
      const linked = byLowerName.get(targetName.toLowerCase())
      if (linked && linked.id !== entry.id) {
        outbound.get(entry.id).add(linked.id)
        inbound.get(linked.id).add(entry.id)
      } else if (!linked) {
        unlinkedTargets.push({ entry, target: targetName, kind: relation.kind || '' })
      }
    }

    const descriptionLength = (entry.description ?? '').trim().length
    if (descriptionLength < 40) {
      stubs.push({ entry, length: descriptionLength })
    }

    if (entry.type === 'History' && !entry.date?.trim() && String(entry.order ?? '').trim() === '') {
      undatedHistory.push(entry)
    }

    if ((entry.questions ?? []).length > 0) {
      withQuestions.push({ entry, count: entry.questions.length })
    }
  }

  const orphans = entries.filter(entry =>
    outbound.get(entry.id).size === 0 && inbound.get(entry.id).size === 0
  )

  const linkCounts = new Map(entries.map(entry => [
    entry.id,
    {
      outbound: outbound.get(entry.id).size,
      inbound: inbound.get(entry.id).size,
      total: outbound.get(entry.id).size + inbound.get(entry.id).size,
    },
  ]))

  const byType = new Map()
  const byStatus = new Map()
  let imageCount = 0
  for (const entry of entries) {
    if (entry.image) imageCount++
    byType.set(entry.type, (byType.get(entry.type) ?? 0) + 1)
    byStatus.set(entry.status, (byStatus.get(entry.status) ?? 0) + 1)
  }

  const establishedCount = byStatus.get('Established') ?? 0
  const connectedCount = entries.length - orphans.length
  const totalLinks = [...outbound.values()].reduce((sum, set) => sum + set.size, 0)

  return {
    totalEntries: entries.length,
    imageCount,
    establishedCount,
    connectedCount,
    totalLinks,
    orphans,
    stubs,
    unresolvedMentions,
    unlinkedTargets,
    undatedHistory,
    withQuestions,
    linkCounts,
    byType,
    byStatus,
  }
}
