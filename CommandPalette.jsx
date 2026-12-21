import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

const actions = [
  { id: 'nav-overview', category: 'Navigate', label: 'Overview', run: navigate => navigate('overview') },
  { id: 'nav-entries', category: 'Navigate', label: 'Encyclopedia', run: navigate => navigate('entries') },
  { id: 'nav-timeline', category: 'Navigate', label: 'Timeline', run: navigate => navigate('timeline') },
  { id: 'nav-calendar', category: 'Navigate', label: 'Calendar & eras', run: navigate => navigate('calendar') },
  { id: 'nav-map', category: 'Navigate', label: 'Map', run: navigate => navigate('map') },
  { id: 'nav-graph', category: 'Navigate', label: 'Graph', run: navigate => navigate('graph') },
  { id: 'nav-health', category: 'Navigate', label: 'Archive health', run: navigate => navigate('health') },
  { id: 'nav-inbox', category: 'Navigate', label: 'Inbox', run: navigate => navigate('inbox') },
  { id: 'nav-questions', category: 'Navigate', label: 'Open questions', run: navigate => navigate('questions') },
  { id: 'act-new', category: 'Actions', label: 'New entry', hint: 'Create', run: (_n, handlers) => handlers.onNewEntry() },
  { id: 'act-capture', category: 'Actions', label: 'Quick capture', run: (_n, handlers) => handlers.onCapture() },
  { id: 'act-md', category: 'Actions', label: 'Export Markdown', run: (_n, handlers) => handlers.onExportMarkdown() },
  { id: 'act-obsidian', category: 'Actions', label: 'Export Obsidian Markdown ([[wikilinks]])', run: (_n, handlers) => handlers.onExportObsidian?.() },
  { id: 'act-almanac', category: 'Actions', label: 'Export HTML World Almanac', run: (_n, handlers) => handlers.onExportAlmanac?.() },
  { id: 'act-json', category: 'Actions', label: 'Export JSON Backup', run: (_n, handlers) => handlers.onExportJson() },
]

const resultsListId = 'command-palette-results'

function searchableEntry(entry) {
  return [entry.name, entry.type, entry.status, entry.region, entry.era, entry.description,
    ...(entry.aliases ?? []), ...(entry.tags ?? [])].filter(Boolean).join('\n').toLowerCase()
}

function rankMatch(haystack, query) {
  if (!query) return 1
  const index = haystack.indexOf(query)
  if (index === -1) return 0
  return 1000 - index + (haystack.startsWith(query) ? 500 : 0)
}

export function CommandPalette({
  open,
  onClose,
  archive,
  questions,
  navigate,
  openEntry,
  onNewEntry,
  onCapture,
  onExportMarkdown,
  onExportObsidian,
  onExportAlmanac,
  onExportJson,
}) {
  const dialogRef = useRef(null)
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined
    if (open) {
      if (!dialog.open) dialog.showModal()
      setQuery('')
      setActive(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    } else if (dialog.open) {
      dialog.close()
    }
    return undefined
  }, [open])

  const handlers = useMemo(() => ({
    onNewEntry, onCapture, onExportMarkdown, onExportObsidian, onExportAlmanac, onExportJson,
  }), [onNewEntry, onCapture, onExportMarkdown, onExportObsidian, onExportAlmanac, onExportJson])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const items = []

    for (const entry of archive.entries) {
      const haystack = searchableEntry(entry)
      const score = rankMatch(haystack, q)
      if (score) {
        items.push({
          id: `entry-${entry.id}`,
          category: 'Entries',
          label: entry.name,
          meta: [entry.type, entry.region].filter(Boolean).join(' · '),
          score,
          run: () => openEntry(entry.id),
        })
      }
    }

    for (const item of questions) {
      const haystack = `${item.question} ${item.entry.name}`.toLowerCase()
      const score = rankMatch(haystack, q)
      if (score) {
        items.push({
          id: item.id,
          category: 'Open questions',
          label: item.question,
          meta: item.entry.name,
          score,
          run: () => openEntry(item.entry.id),
        })
      }
    }

    for (const idea of archive.inbox ?? []) {
      const haystack = idea.text.toLowerCase()
      const score = rankMatch(haystack, q)
      if (score) {
        items.push({
          id: `inbox-${idea.id}`,
          category: 'Inbox',
          label: idea.text,
          meta: 'Inbox idea',
          score,
          run: () => navigate('inbox'),
        })
      }
    }

    for (const action of actions) {
      const haystack = action.label.toLowerCase()
      const score = q ? rankMatch(haystack, q) : 1
      if (score) {
        items.push({
          id: action.id,
          category: action.category,
          label: action.label,
          meta: action.hint,
          score: score + 50,
          run: () => action.run(navigate, handlers),
        })
      }
    }

    return items.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
  }, [archive.entries, archive.inbox, questions, query, openEntry, navigate, handlers])

  useEffect(() => {
    setActive(previous => Math.min(previous, Math.max(0, results.length - 1)))
  }, [results.length])

  useEffect(() => {
    if (!open) return
    const item = results[active]
    if (!item) return
    document.getElementById(`cmd-${item.id}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, results, open])

  function choose(index) {
    const item = results[index]
    if (!item) return
    onClose()
    item.run()
  }

  function onKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(previous => (previous + 1) % Math.max(results.length, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(previous => (previous - 1 + Math.max(results.length, 1)) % Math.max(results.length, 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(active)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }

  const activeDescendant = results[active] ? `cmd-${results[active].id}` : undefined

  return (
    <dialog
      className="command-palette"
      ref={dialogRef}
      aria-label="Command palette"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="command-palette-head">
        <div className="command-palette-title-row">
          <span className="eyebrow">Command palette</span>
          <button type="button" className="btn command-close" onClick={onClose}>Close</button>
        </div>
        <input
          ref={inputRef}
          className="command-search"
          value={query}
          role="combobox"
          aria-expanded={open}
          aria-controls={resultsListId}
          aria-activedescendant={activeDescendant}
          aria-autocomplete="list"
          onChange={event => { setQuery(event.target.value); setActive(0) }}
          onKeyDown={onKeyDown}
          placeholder="Search entries, questions, inbox, and actions…"
          aria-label="Search"
          autoComplete="off"
        />
        <span className="command-kbd-hint" aria-hidden="true">↑↓ navigate · Enter open · Esc close</span>
      </div>
      <ul className="command-results" id={resultsListId} role="listbox">
        {results.length === 0 && <li className="command-empty subtle">No matches.</li>}
        {results.map((item, index) => (
          <li
            key={item.id}
            id={`cmd-${item.id}`}
            role="option"
            aria-selected={index === active}
            className={index === active ? 'command-item active' : 'command-item'}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
          >
            <span className="eyebrow">{item.category}</span>
            <span className="command-label">{item.label}</span>
            {item.meta && <span className="command-meta subtle">{item.meta}</span>}
          </li>
        ))}
      </ul>
    </dialog>
  )
}