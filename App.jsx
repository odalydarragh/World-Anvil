import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  buildEntryMarkdown,
  exportArchiveJson,
  exportMarkdown,
  makeMentions,
  mergeArchives,
  normalizeArchive,
  normalizeEntry,
  parseArchiveJson,
  questionsFor,
  sortOrder,
} from './archive.js'
import {
  createWorld,
  deleteWorld,
  getActiveWorldId,
  hydrateWorldMedia,
  listWorlds,
  loadWorldData,
  mergeHydratedMedia,
  renameWorld,
  saveWorldData,
  setActiveWorldId,
} from './storage.js'
import { createSampleWorld } from './sampleWorld.js'
import { exportAlmanacHtml } from './almanac.js'
import { CaptureDialog, EntryEditor } from './Dialogs'
import { CommandPalette } from './CommandPalette.jsx'
import { ShortcutsDialog } from './ShortcutsDialog.jsx'
import EntryDetail from './EntryDetail'
import Graph from './Graph'
import HealthView from './HealthView.jsx'
import CalendarView from './CalendarView.jsx'
import { Encyclopedia, Inbox, Overview, Questions, Timeline, WorldMap } from './Views'

const navigation = [
  ['Explore', [
    ['overview', 'Overview'],
    ['entries', 'Encyclopedia'],
    ['timeline', 'Timeline'],
    ['calendar', 'Calendar & eras'],
    ['map', 'Map'],
    ['graph', 'Graph'],
  ]],
  ['Notes & tools', [
    ['inbox', 'Inbox'],
    ['questions', 'Open questions'],
    ['health', 'Archive health'],
  ]],
]

const validViews = new Set(['overview', 'entries', 'timeline', 'calendar', 'map', 'graph', 'inbox', 'questions', 'health'])

function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

function parseHashRoute(entries) {
  const raw = window.location.hash.replace(/^#\/?/, '')
  if (!raw) return { view: 'overview', id: null, focusEntryId: '', redirected: false }
  if (raw.startsWith('entry/')) {
    const id = safeDecode(raw.slice(6))
    if (id && entries.some(entry => entry.id === id)) return { view: 'detail', id, focusEntryId: '', redirected: false }
    return { view: 'entries', id: null, focusEntryId: '', redirected: true }
  }
  if (raw.startsWith('graph/')) {
    const focusEntryId = safeDecode(raw.slice(6))
    return { view: 'graph', id: null, focusEntryId, redirected: false }
  }
  if (raw.startsWith('map/')) {
    const focusEntryId = safeDecode(raw.slice(4))
    return { view: 'map', id: null, focusEntryId, redirected: false }
  }
  if (validViews.has(raw)) return { view: raw, id: null, focusEntryId: '', redirected: false }
  return { view: 'overview', id: null, focusEntryId: '', redirected: true }
}

function hashForPage(view, id, focusEntryId = '') {
  if (view === 'detail' && id) return `#entry/${encodeURIComponent(id)}`
  if (view === 'graph' && focusEntryId) return `#graph/${encodeURIComponent(focusEntryId)}`
  if (view === 'map' && focusEntryId) return `#map/${encodeURIComponent(focusEntryId)}`
  if (validViews.has(view)) return `#${view}`
  return ''
}

function hasAnyContent(archive) {
  return Boolean(
    archive.entries?.length ||
    archive.inbox?.length ||
    archive.maps?.length ||
    archive.graph?.nodes?.length ||
    archive.calendar?.eras?.length ||
    archive.calendar?.months?.length
  )
}

function ImportBackupDialog({ pending, worldName, onMerge, onReplace, onCancel }) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return undefined
    if (pending) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
    return undefined
  }, [pending])

  if (!pending) return null

  return (
    <dialog
      ref={ref}
      aria-labelledby="import-backup-title"
      onClose={onCancel}
      onClick={event => { if (event.target === event.currentTarget) onCancel() }}
    >
      <h2 id="import-backup-title">Import backup</h2>
      <p>
        Found <strong>{pending.archive.entries.length}</strong>{' '}
        {pending.archive.entries.length === 1 ? 'entry' : 'entries'} in{' '}
        <strong>{pending.worldName || pending.fileName}</strong>. How would you like to import into{' '}
        <strong>{worldName}</strong>?
      </p>
      <div className="dialogactions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn" onClick={onReplace}>Replace world</button>
        <button type="button" className="btn primary" onClick={onMerge}>Merge into world</button>
      </div>
    </dialog>
  )
}

function ArchiveNavigation({
  view,
  inboxCount,
  questionCount,
  navigate,
  worlds,
  activeWorldId,
  onSelectWorld,
  onNewWorld,
  onRenameWorld,
  onDeleteWorld,
  onLoadSample,
  onExportMarkdown,
  onExportObsidian,
  onExportAlmanac,
  onExportJson,
  onImportJsonClick,
  onOpenShortcuts,
}) {
  return (
    <>
      <div className="world-switcher">
        <label>
          <span className="eyebrow">Active world</span>
          <select aria-label="Switch world archive" value={activeWorldId} onChange={event => onSelectWorld(event.target.value)}>
            {worlds.map(world => (
              <option key={world.id} value={world.id}>{world.name}</option>
            ))}
          </select>
        </label>
      </div>
      <nav aria-label="Archive">
        {navigation.map(([group, destinations]) => (
          <div className="nav-group" key={group}>
            <p>{group}</p>
            {destinations.map(([id, label]) => (
              <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}>
                {label}
                {id === 'inbox' && inboxCount > 0 && <span className="nav-count"> {inboxCount}</span>}
                {id === 'questions' && questionCount > 0 && <span className="nav-count"> {questionCount}</span>}
              </button>
            ))}
          </div>
        ))}
        <details className="sidebar-tools">
          <summary>Worlds &amp; exports</summary>
          <div className="sidebar-tools-list">
            <button type="button" onClick={onNewWorld}>+ New world</button>
            <button type="button" onClick={onLoadSample}>Load sample world</button>
            <button type="button" onClick={onRenameWorld}>Rename world</button>
            {worlds.length > 1 && <button type="button" className="danger" onClick={onDeleteWorld}>Delete world</button>}
            <hr className="sidebar-rule" />
            <button type="button" onClick={onExportMarkdown}>Export Markdown</button>
            <button type="button" onClick={onExportObsidian}>Export Obsidian (.md)</button>
            <button type="button" onClick={onExportAlmanac}>Export HTML Almanac</button>
            <button type="button" onClick={onExportJson}>Export JSON backup</button>
            <button type="button" onClick={onImportJsonClick}>Import JSON backup</button>
            <hr className="sidebar-rule" />
            <button type="button" onClick={onOpenShortcuts}>Keyboard shortcuts (?)</button>
          </div>
        </details>
      </nav>
    </>
  )
}

export default function App() {
  const [worlds, setWorlds] = useState(listWorlds)
  const [activeWorldId, setActiveWorldIdState] = useState(getActiveWorldId)
  const activeWorldIdRef = useRef(activeWorldId)
  const worldGenRef = useRef(0)
  const [archive, setArchive] = useState(() => loadWorldData(getActiveWorldId()))
  const archiveRef = useRef(archive)
  const [page, setPage] = useState(() => {
    const initial = parseHashRoute(archive.entries)
    return {
      view: initial.view,
      id: initial.id,
      revision: 0,
      timelineEra: '',
      focusEntryId: initial.focusEntryId,
      focusRequestKey: initial.focusEntryId ? 1 : 0,
      redirected: initial.redirected,
    }
  })
  const [filters, setFilters] = useState({ query: '', type: '', region: '', era: '', status: '', tag: '' })
  const [capturing, setCapturing] = useState(false)
  const [captureDraft, setCaptureDraft] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [pendingImport, setPendingImport] = useState(null)
  const [toast, setToast] = useState({ message: '', undo: null })
  const [railVisible, setRailVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const menu = useRef(null)
  const contentRef = useRef(null)
  const toastTimer = useRef(null)
  const importInputRef = useRef(null)

  const activeWorld = worlds.find(world => world.id === activeWorldId) ?? worlds[0]
  const worldName = activeWorld?.name ?? 'My World'
  const questions = useMemo(() => questionsFor(archive.entries), [archive.entries])
  const mentions = useMemo(() => makeMentions(archive.entries), [archive.entries])
  const current = archive.entries.find(entry => entry.id === page.id)

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  useEffect(() => {
    let cancelled = false
    const worldId = activeWorldId
    const generation = worldGenRef.current
    hydrateWorldMedia(loadWorldData(worldId)).then(hydrated => {
      if (cancelled || activeWorldIdRef.current !== worldId || worldGenRef.current !== generation) return
      const merged = mergeHydratedMedia(archiveRef.current, hydrated)
      if (merged !== archiveRef.current) {
        archiveRef.current = merged
        setArchive(merged)
      }
    })
    return () => { cancelled = true }
  }, [activeWorldId])

  useLayoutEffect(() => {
    if (!page.revision) return
    window.scrollTo(0, 0)
    contentRef.current?.focus({ preventScroll: true })
  }, [page.revision])

  useEffect(() => {
    const nextHash = hashForPage(page.view, page.id, page.focusEntryId)
    if (nextHash && window.location.hash !== nextHash) {
      try {
        if (page.redirected) window.history.replaceState(null, '', nextHash)
        else window.history.pushState(null, '', nextHash)
      } catch {
        // Ignore restricted history environments.
      }
    }
  }, [page.view, page.id, page.focusEntryId, page.redirected])

  useEffect(() => {
    function onHashChange() {
      const next = parseHashRoute(archiveRef.current.entries)
      setPage(previous => previous.view === next.view && previous.id === next.id && previous.focusEntryId === next.focusEntryId
        ? previous
        : {
            view: next.view,
            id: next.id,
            revision: previous.revision + 1,
            timelineEra: '',
            focusEntryId: next.focusEntryId,
            focusRequestKey: next.focusEntryId ? previous.focusRequestKey + 1 : previous.focusRequestKey,
            redirected: next.redirected,
          })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const desktop = matchMedia('(min-width: 900px)')
    function closeOnDesktop(event) {
      if (event.matches) menu.current?.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  const notify = useCallback((message, undo = null) => {
    clearTimeout(toastTimer.current)
    setToast({ message, undo })
    toastTimer.current = setTimeout(() => setToast({ message: '', undo: null }), undo ? 5500 : 3200)
  }, [])

  const updateArchive = useCallback((update, message, undo = null) => {
    const worldId = activeWorldIdRef.current
    const generation = worldGenRef.current
    const next = normalizeArchive(update(archiveRef.current))
    archiveRef.current = next
    setArchive(next)
    saveWorldData(worldId, next).then(saved => {
      if (activeWorldIdRef.current !== worldId || worldGenRef.current !== generation) return
      if (!saved) {
        notify('Browser storage is full or unavailable; changes last for this session only.')
      } else if (message) {
        notify(message, undo ? () => {
          if (activeWorldIdRef.current === worldId && worldGenRef.current === generation) undo()
        } : null)
      }
      setWorlds(listWorlds())
    })
    return next
  }, [notify])

  const navigate = useCallback((view, id = null, extra = {}) => {
    menu.current?.close()
    setPage(previous => {
      const nextEra = extra.timelineEra ?? ''
      const nextFocusId = extra.focusEntryId ?? ''
      const hasExtra = Boolean(extra.timelineEra || extra.focusEntryId)
      if (!hasExtra && previous.view === view && previous.id === id && !previous.focusEntryId) return previous
      return {
        view,
        id,
        revision: previous.revision + 1,
        timelineEra: nextEra,
        focusEntryId: nextFocusId,
        focusRequestKey: nextFocusId ? previous.focusRequestKey + 1 : previous.focusRequestKey,
        redirected: false,
      }
    })
  }, [])

  const openEntry = useCallback(id => {
    navigate('detail', id)
  }, [navigate])

  const edit = useCallback((initial = {}, ideaId = null) => {
    menu.current?.close()
    setPage(previous => {
      const returnPage = previous.view === 'editor' && previous.editor?.returnPage
        ? previous.editor.returnPage
        : { view: previous.view, id: previous.id }
      return {
        view: 'editor',
        id: null,
        revision: previous.revision + 1,
        timelineEra: '',
        focusEntryId: '',
        focusRequestKey: previous.focusRequestKey,
        redirected: false,
        editor: { initial, ideaId, returnPage },
      }
    })
  }, [])

  useEffect(() => {
    function onKeyDown(event) {
      if (event.repeat) return
      const key = event.key.toLowerCase()
      if ((event.metaKey || event.ctrlKey) && key === 'k') {
        event.preventDefault()
        setPaletteOpen(open => !open)
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('dialog[open]')) return
      if (event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
      } else if (key === 'n' && page.view !== 'editor') {
        event.preventDefault()
        edit()
      } else if (key === 'c') {
        event.preventDefault()
        setCapturing(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [edit, page.view])

  function cancelEdit() {
    const { view, id } = page.editor?.returnPage ?? { view: 'overview', id: null }
    navigate(view === 'editor' ? 'overview' : view, id)
  }

  function saveEntry(values) {
    const entry = normalizeEntry({ ...values, id: values.id ?? crypto.randomUUID(), updated: Date.now() })
    updateArchive(previous => {
      const exists = previous.entries.some(item => item.id === entry.id)
      return {
        ...previous,
        entries: exists
          ? previous.entries.map(item => item.id === entry.id ? entry : item)
          : [...previous.entries, entry],
        inbox: previous.inbox.filter(idea => idea.id !== page.editor?.ideaId),
      }
    }, 'Entry saved')
    navigate('detail', entry.id)
  }

  function quickCreateEntry({ name, type = 'Other lore', region = '' }) {
    const trimmed = String(name ?? '').trim()
    if (!trimmed) return null
    const existing = archiveRef.current.entries.find(entry => entry.name.toLowerCase() === trimmed.toLowerCase())
    if (existing) return existing
    const created = normalizeEntry({
      id: crypto.randomUUID(),
      name: trimmed,
      type,
      region,
      status: 'Idea',
      updated: Date.now(),
    })
    updateArchive(previous => ({
      ...previous,
      entries: [...previous.entries, created],
    }), `Created ${created.name}`)
    return created
  }

  function saveCapture(text) {
    const idea = { id: crypto.randomUUID(), text }
    updateArchive(previous => ({ ...previous, inbox: [idea, ...previous.inbox] }), 'Saved to inbox')
    setCaptureDraft('')
    setCapturing(false)
  }

  function togglePin() {
    if (!current) return
    updateArchive(previous => ({
      ...previous,
      entries: previous.entries.map(entry => entry.id === current.id
        ? { ...entry, pinned: !entry.pinned } : entry),
    }), current.pinned ? 'Unpinned from overview' : 'Pinned to overview')
  }

  function duplicateEntry(entry) {
    const copy = normalizeEntry({
      ...entry,
      id: crypto.randomUUID(),
      name: `${entry.name} (Copy)`,
      pinned: false,
      updated: Date.now(),
    })
    updateArchive(previous => ({
      ...previous,
      entries: [...previous.entries, copy],
    }), `Duplicated ${entry.name}`)
    navigate('detail', copy.id)
  }

  function addEntryQuestion(entryId, questionText) {
    const trimmed = questionText.trim()
    if (!trimmed) return
    updateArchive(previous => ({
      ...previous,
      entries: previous.entries.map(entry => entry.id === entryId
        ? { ...entry, questions: [...entry.questions, trimmed], updated: Date.now() }
        : entry),
    }), 'Open question added')
  }

  function resolveEntryQuestion(entryId, questionIndex) {
    const targetEntry = archiveRef.current.entries.find(entry => entry.id === entryId)
    const removedQuestion = targetEntry?.questions?.[questionIndex]
    if (removedQuestion === undefined) return
    updateArchive(
      previous => ({
        ...previous,
        entries: previous.entries.map(entry => entry.id === entryId
          ? { ...entry, questions: entry.questions.filter((_, index) => index !== questionIndex), updated: Date.now() }
          : entry),
      }),
      'Question resolved',
      () => updateArchive(previous => ({
        ...previous,
        entries: previous.entries.map(entry => {
          if (entry.id !== entryId) return entry
          const restored = [...entry.questions]
          restored.splice(Math.min(questionIndex, restored.length), 0, removedQuestion)
          return { ...entry, questions: restored, updated: Date.now() }
        }),
      }), 'Restored question'),
    )
  }

  function addReciprocalRelation(linkedId, sourceEntry, relation) {
    const target = archiveRef.current.entries.find(entry => entry.id === linkedId)
    if (!target) return
    const reciprocal = {
      kind: relation.kind ? `Related (${relation.kind})` : 'Related to',
      target: sourceEntry.name,
      when: relation.when || '',
    }
    updateArchive(
      previous => ({
        ...previous,
        entries: previous.entries.map(entry => entry.id === linkedId
          ? { ...entry, relations: [...entry.relations, reciprocal], updated: Date.now() }
          : entry),
      }),
      `Added reverse link on ${target.name}`,
      () => updateArchive(previous => ({
        ...previous,
        entries: previous.entries.map(entry => {
          if (entry.id !== linkedId) return entry
          const matchIndex = entry.relations.findLastIndex(item =>
            item.kind === reciprocal.kind &&
            item.target === reciprocal.target &&
            item.when === reciprocal.when)
          if (matchIndex === -1) return entry
          return {
            ...entry,
            relations: entry.relations.filter((_, index) => index !== matchIndex),
            updated: Date.now(),
          }
        }),
      }), 'Removed reverse link'),
    )
  }

  function filterEncyclopediaBy(facet) {
    setFilters({ query: '', type: '', region: '', era: '', status: '', tag: '', ...facet })
    navigate('entries')
  }

  function nudgeTimelineOrder(eraEvents, index, delta) {
    const swapIndex = index + delta
    if (swapIndex < 0 || swapIndex >= eraEvents.length) return
    const ordered = [...eraEvents]
    const [moved] = ordered.splice(index, 1)
    ordered.splice(swapIndex, 0, moved)
    const numericOrders = ordered.map(sortOrder).filter(Number.isFinite)
    const base = numericOrders.length ? Math.floor(Math.min(...numericOrders)) : 1
    const nextOrders = new Map(ordered.map((entry, idx) => [entry.id, base + idx]))
    updateArchive(previous => ({
      ...previous,
      entries: previous.entries.map(entry => nextOrders.has(entry.id)
        ? { ...entry, order: nextOrders.get(entry.id), updated: Date.now() }
        : entry),
    }), 'Timeline order updated')
  }

  function exportSingleEntry(entry) {
    const markdown = buildEntryMarkdown(entry)
    const slug = entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'entry'
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${slug}.md`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    notify(`Exported ${entry.name}.md`)
  }

  function appendInboxToEntry(idea, entryId) {
    const target = archiveRef.current.entries.find(entry => entry.id === entryId)
    if (!target) return
    updateArchive(previous => ({
      ...previous,
      entries: previous.entries.map(entry => entry.id === entryId
        ? { ...entry, notes: entry.notes ? `${entry.notes}\n\n${idea.text}` : idea.text, updated: Date.now() }
        : entry),
      inbox: previous.inbox.filter(item => item.id !== idea.id),
    }), `Appended to ${target.name}`)
  }

  function removeEntry() {
    if (!current || !window.confirm('Delete this entry? This cannot be undone.')) return
    const id = current.id
    updateArchive(previous => {
      const maps = (previous.maps ?? []).map(map => ({
        ...map,
        pins: (map.pins ?? []).filter(pin => (pin.entryId || pin.id) !== id),
      }))
      return {
        ...previous,
        entries: previous.entries.filter(entry => entry.id !== id),
        maps,
        pins: maps[0]?.pins ?? [],
        ...(previous.graph && {
          graph: {
            ...previous.graph,
            nodes: previous.graph.nodes.map(node => node.entryId === id ? { ...node, entryId: '' } : node),
            edges: previous.graph.edges.map(edge => edge.entryId === id ? { ...edge, entryId: '' } : edge),
          },
        }),
      }
    }, 'Entry deleted')
    navigate('entries')
  }

  function updateMaps(nextMaps) {
    updateArchive(previous => ({
      ...previous,
      maps: nextMaps,
      map: nextMaps[0] ?? null,
      pins: nextMaps[0]?.pins ?? [],
    }))
  }

  function importAzgaarEntities({ entries: newEntries = [], pins: newPins = [], mapId }) {
    if (!newEntries.length && !newPins.length) return
    updateArchive(previous => {
      const existingNames = new Set(previous.entries.map(entry => entry.name.toLowerCase()))
      const addedEntries = newEntries
        .filter(entry => entry.name && !existingNames.has(entry.name.toLowerCase()))
        .map(entry => normalizeEntry({ ...entry, updated: Date.now() }))
      const mergedEntries = [...previous.entries, ...addedEntries]
      const validIds = new Set(mergedEntries.map(entry => entry.id))
      const maps = (previous.maps ?? []).map(map => map.id === mapId
        ? {
            ...map,
            pins: [...(map.pins ?? []), ...newPins.filter(pin => validIds.has(pin.entryId || pin.id))],
          }
        : map)
      return {
        ...previous,
        entries: mergedEntries,
        maps,
        map: maps[0] ?? null,
        pins: maps[0]?.pins ?? [],
      }
    }, `Imported ${newEntries.length} Azgaar ${newEntries.length === 1 ? 'entity' : 'entities'}.`)
  }

  function switchWorld(worldId) {
    worldGenRef.current += 1
    setActiveWorldId(worldId)
    activeWorldIdRef.current = worldId
    setActiveWorldIdState(worldId)
    const loaded = loadWorldData(worldId)
    archiveRef.current = loaded
    setArchive(loaded)
    setFilters({ query: '', type: '', region: '', era: '', status: '', tag: '' })
    setCaptureDraft('')
    setPendingImport(null)
    navigate('overview')
    const chosen = listWorlds().find(world => world.id === worldId)
    if (chosen) notify(`Switched to ${chosen.name}`)
  }

  async function handleNewWorld() {
    const name = window.prompt('Name your new world archive:', 'New World')
    if (!name?.trim()) return
    const created = await createWorld(name.trim(), {})
    setWorlds(listWorlds())
    switchWorld(created.id)
  }

  async function handleLoadSampleWorld() {
    const sample = createSampleWorld()
    if (!hasAnyContent(archiveRef.current) && worldName === 'My World') {
      renameWorld(activeWorldIdRef.current, sample.worldName || 'The Glass-Tide Reach')
      setWorlds(listWorlds())
      updateArchive(() => sample, 'Loaded The Glass-Tide Reach sample world')
      return
    }
    const created = await createWorld(sample.worldName || 'The Glass-Tide Reach', sample)
    setWorlds(listWorlds())
    switchWorld(created.id)
  }

  function handleRenameWorld() {
    const next = window.prompt('Rename this world archive:', worldName)
    if (!next?.trim()) return
    renameWorld(activeWorldIdRef.current, next.trim())
    setWorlds(listWorlds())
    notify(`Renamed world to ${next.trim()}`)
  }

  async function handleDeleteWorld() {
    if (worlds.length <= 1) return
    if (!window.confirm(`Delete "${worldName}" and all its entries, maps, and graph data? This cannot be undone.`)) return
    const deletingId = activeWorldIdRef.current
    const deletedName = worldName
    worldGenRef.current += 1
    await deleteWorld(deletingId)
    const remaining = listWorlds()
    setWorlds(remaining)
    const nextId = getActiveWorldId()
    activeWorldIdRef.current = nextId
    setActiveWorldIdState(nextId)
    const loaded = loadWorldData(nextId)
    archiveRef.current = loaded
    setArchive(loaded)
    setFilters({ query: '', type: '', region: '', era: '', status: '', tag: '' })
    setCaptureDraft('')
    setPendingImport(null)
    navigate('overview')
    notify(`Deleted ${deletedName}`)
  }

  async function handleImportJson(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const originWorldId = activeWorldIdRef.current
    const originGen = worldGenRef.current
    try {
      const parsed = parseArchiveJson(await file.text())
      if (activeWorldIdRef.current !== originWorldId || worldGenRef.current !== originGen) return
      if (!hasAnyContent(archiveRef.current)) {
        updateArchive(() => parsed.archive, `Restored ${parsed.archive.entries.length} entries from backup.`)
        return
      }
      setPendingImport({ ...parsed, fileName: file.name })
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not import that backup file.')
    }
  }

  function applyPendingImport(mode) {
    if (!pendingImport) return
    const { archive: incoming } = pendingImport
    setPendingImport(null)
    if (mode === 'merge') {
      updateArchive(
        previous => mergeArchives(previous, incoming),
        `Merged ${incoming.entries.length} entries from backup.`,
      )
    } else {
      updateArchive(
        () => incoming,
        `Replaced world with ${incoming.entries.length} entries from backup.`,
      )
      navigate('overview')
    }
  }

  function handleExportJson() {
    try {
      exportArchiveJson(archiveRef.current, worldName)
      notify('Exported JSON backup')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export JSON backup.')
    }
    menu.current?.close()
  }

  function handleExportMarkdown(wikilinks = false) {
    exportMarkdown(archiveRef.current, worldName, { wikilinks })
    notify(wikilinks ? 'Exported Obsidian Markdown' : 'Exported Markdown')
    menu.current?.close()
  }

  function handleExportAlmanac() {
    exportAlmanacHtml(archiveRef.current, worldName)
    notify('Exported HTML World Almanac')
    menu.current?.close()
  }

  const isPinnedOnMap = id => (archive.maps ?? []).some(map =>
    (map.pins ?? []).some(pin => (pin.entryId || pin.id) === id))
  const isLinkedOnGraph = id => (archive.graph?.nodes ?? []).some(node => node.entryId === id)

  let content
  switch (page.view) {
    case 'editor':
      content = <EntryEditor
        initial={page.editor.initial}
        entries={archive.entries}
        calendarEras={archive.calendar?.eras ?? []}
        onCancel={cancelEdit}
        onSave={saveEntry}
      />
      break
    case 'entries':
      content = <Encyclopedia entries={archive.entries} filters={filters} setFilters={setFilters} openEntry={openEntry} />
      break
    case 'detail':
      content = current ? (
        <EntryDetail
          entry={current}
          entries={archive.entries}
          mentions={mentions}
          openEntry={openEntry}
          browse={() => navigate('entries')}
          edit={edit}
          togglePin={togglePin}
          remove={removeEntry}
          duplicate={duplicateEntry}
          addQuestion={text => addEntryQuestion(current.id, text)}
          resolveQuestion={index => resolveEntryQuestion(current.id, index)}
          exportEntry={exportSingleEntry}
          pinnedOnMap={isPinnedOnMap(current.id)}
          openOnMap={entryId => navigate('map', null, { focusEntryId: entryId })}
          linkedOnGraph={isLinkedOnGraph(current.id)}
          openOnGraph={entryId => navigate('graph', null, { focusEntryId: entryId })}
          onFilterBy={filterEncyclopediaBy}
          onAddReciprocal={addReciprocalRelation}
        />
      ) : (
        <Encyclopedia entries={archive.entries} filters={filters} setFilters={setFilters} openEntry={openEntry} />
      )
      break
    case 'timeline':
      content = <Timeline
        entries={archive.entries}
        calendar={archive.calendar}
        initialEra={page.timelineEra}
        openEntry={openEntry}
        onAddEvent={initial => edit(initial)}
        onOpenCalendar={() => navigate('calendar')}
        onNudgeOrder={nudgeTimelineOrder}
      />
      break
    case 'calendar':
      content = <CalendarView
        calendar={archive.calendar}
        notify={notify}
        onJumpEra={era => navigate('timeline', null, { timelineEra: era })}
        onSave={calendar => updateArchive(previous => ({ ...previous, calendar }), 'Calendar saved')}
      />
      break
    case 'health':
      content = <HealthView
        archive={archive}
        openEntry={openEntry}
        createPlaceholder={name => edit({ name, type: 'Other lore', status: 'Idea' })}
      />
      break
    case 'questions':
      content = <Questions
        questions={questions}
        openEntry={openEntry}
        onResolve={resolveEntryQuestion}
      />
      break
    case 'inbox':
      content = <Inbox
        ideas={archive.inbox}
        entries={archive.entries}
        capture={() => setCapturing(true)}
        quickAdd={text => updateArchive(previous => ({
          ...previous,
          inbox: [{ id: crypto.randomUUID(), text }, ...previous.inbox],
        }), 'Saved to inbox')}
        convert={idea => edit({ description: idea.text, status: 'Idea' }, idea.id)}
        appendToEntry={appendInboxToEntry}
        remove={id => {
          const removedIdea = archiveRef.current.inbox.find(item => item.id === id)
          if (!removedIdea) return
          updateArchive(
            previous => ({ ...previous, inbox: previous.inbox.filter(idea => idea.id !== id) }),
            'Removed from inbox',
            () => updateArchive(previous => ({
              ...previous,
              inbox: previous.inbox.some(item => item.id === removedIdea.id)
                ? previous.inbox
                : [removedIdea, ...previous.inbox],
            }), 'Restored idea'),
          )
        }}
      />
      break
    case 'map':
      content = <WorldMap
        archive={archive}
        openEntry={openEntry}
        notify={notify}
        focusEntryId={page.focusEntryId}
        focusRequestKey={page.focusRequestKey}
        onUpdateMaps={updateMaps}
        onImportAzgaarEntities={importAzgaarEntities}
        onQuickCreateEntry={quickCreateEntry}
      />
      break
    case 'graph':
      content = <Graph
        graph={archive.graph}
        entries={archive.entries}
        openEntry={openEntry}
        focusEntryId={page.focusEntryId}
        focusRequestKey={page.focusRequestKey}
        onQuickCreateEntry={quickCreateEntry}
        update={change => updateArchive(previous => ({
          ...previous,
          graph: change(previous.graph ?? { nodes: [], edges: [] }),
        }))}
      />
      break
    default:
      content = <Overview
        archive={archive}
        worldName={worldName}
        questions={questions}
        navigate={navigate}
        openEntry={openEntry}
        newEntry={initial => edit(initial ?? {})}
        onLoadSample={handleLoadSampleWorld}
        onResolveQuestion={resolveEntryQuestion}
        onCapturePrompt={text => updateArchive(previous => ({
          ...previous,
          inbox: [{ id: crypto.randomUUID(), text }, ...previous.inbox],
        }), 'Prompt saved to inbox')}
      />
  }

  const navView = page.editor?.returnPage.view ?? page.view
  const navProps = {
    view: navView === 'detail' ? 'entries' : navView,
    inboxCount: archive.inbox.length,
    questionCount: questions.length,
    navigate,
    worlds,
    activeWorldId,
    onSelectWorld: switchWorld,
    onNewWorld: handleNewWorld,
    onRenameWorld: handleRenameWorld,
    onDeleteWorld: handleDeleteWorld,
    onLoadSample: handleLoadSampleWorld,
    onExportMarkdown: () => handleExportMarkdown(false),
    onExportObsidian: () => handleExportMarkdown(true),
    onExportAlmanac: handleExportAlmanac,
    onExportJson: handleExportJson,
    onImportJsonClick: () => {
      menu.current?.close()
      importInputRef.current?.click()
    },
    onOpenShortcuts: () => {
      menu.current?.close()
      setShortcutsOpen(true)
    },
  }

  return (
    <>
      <input
        type="file"
        accept="application/json,.json"
        hidden
        ref={importInputRef}
        onChange={handleImportJson}
      />
      <div className={railVisible ? 'app' : 'app rail-hidden'}>
        <aside className="sidebar" id="archive-sidebar" hidden={!railVisible}>
          <div className="sidebar-inner">
            <div className="brand">The World<br />Archive</div>
            <ArchiveNavigation {...navProps} />
            <p className="sidefoot">Saved locally in this browser</p>
          </div>
        </aside>
        <main className="main">
          <header className="top">
            <div className="top-navigation">
              <button className="btn rail-toggle" aria-expanded={railVisible} aria-controls="archive-sidebar"
                onClick={() => setRailVisible(!railVisible)}>{railVisible ? 'Hide navigation' : 'Show navigation'}</button>
              <button className="btn menu-trigger" aria-expanded={menuOpen} aria-controls="archive-menu"
                onClick={() => { menu.current.showModal(); setMenuOpen(true) }}>Menu</button>
              <span>The World Archive</span>
            </div>
            <div className="actions">
              <button className="btn search-trigger" onClick={() => setPaletteOpen(true)} title="Open command palette (Ctrl+K / ⌘K)">
                Search <kbd>⌘K</kbd>
              </button>
              <button className="btn" onClick={() => setCapturing(true)}>+ Quick capture</button>
              {page.view !== 'editor' && <button className="btn primary" onClick={() => edit()}>+ New entry</button>}
            </div>
          </header>
          <div className={`content${page.revision ? ' page-arrive' : ''}${page.view === 'graph' ? ' graph-content' : ''}`} key={page.revision}
            ref={contentRef} tabIndex={-1}>{content}</div>
        </main>
      </div>
      <dialog className="menu-dialog" id="archive-menu" ref={menu}
        aria-labelledby="archive-menu-title" onClose={() => setMenuOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) menu.current.close() }}>
        <div className="menu-heading">
          <h2 id="archive-menu-title">The World Archive</h2>
          <button className="btn" onClick={() => menu.current.close()} autoFocus>Close</button>
        </div>
        <ArchiveNavigation {...navProps} />
      </dialog>
      {capturing && <CaptureDialog draft={captureDraft} setDraft={setCaptureDraft}
        onClose={() => setCapturing(false)} onSave={saveCapture} />}
      <ImportBackupDialog
        pending={pendingImport}
        worldName={worldName}
        onMerge={() => applyPendingImport('merge')}
        onReplace={() => applyPendingImport('replace')}
        onCancel={() => setPendingImport(null)}
      />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        archive={archive}
        questions={questions}
        navigate={navigate}
        openEntry={openEntry}
        onNewEntry={() => edit()}
        onCapture={() => setCapturing(true)}
        onExportMarkdown={() => handleExportMarkdown(false)}
        onExportObsidian={() => handleExportMarkdown(true)}
        onExportAlmanac={handleExportAlmanac}
        onExportJson={handleExportJson}
      />
      <div className="toast" role="status" hidden={!toast.message}>
        <span>{toast.message}</span>
        {toast.undo && (
          <button type="button" className="textbtn toast-undo" onClick={() => {
            const action = toast.undo
            setToast({ message: '', undo: null })
            action()
          }}>Undo</button>
        )}
      </div>
    </>
  )
}
