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
} from './archive.js'
import {
  createWorld,
  deleteWorld,
  getActiveWorldId,
  hydrateWorldMedia,
  listWorlds,
  loadWorldData,
  renameWorld,
  saveWorldData,
  setActiveWorldId,
} from './storage.js'
import { createSampleWorld } from './sampleWorld.js'
import { exportAlmanacHtml } from './almanac.js'
import { sampleFantasyCalendar } from './calendar.js'
import { CaptureDialog, EntryEditor } from './Dialogs'
import { CommandPalette } from './CommandPalette.jsx'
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

function parseHashRoute(entries) {
  const raw = window.location.hash.replace(/^#\/?/, '')
  if (!raw) return { view: 'overview', id: null }
  if (raw.startsWith('entry/')) {
    const id = decodeURIComponent(raw.slice(6))
    if (entries.some(entry => entry.id === id)) return { view: 'detail', id }
    return { view: 'entries', id: null }
  }
  if (validViews.has(raw)) return { view: raw, id: null }
  return { view: 'overview', id: null }
}

function hashForPage(view, id) {
  if (view === 'detail' && id) return `#entry/${encodeURIComponent(id)}`
  if (validViews.has(view)) return `#${view}`
  return ''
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
  const [archive, setArchive] = useState(() => loadWorldData(getActiveWorldId()))
  const archiveRef = useRef(archive)
  const [page, setPage] = useState(() => ({ ...parseHashRoute(archive.entries), revision: 0, timelineEra: '' }))
  const [filters, setFilters] = useState({ query: '', type: '', region: '', era: '', status: '', tag: '' })
  const [capturing, setCapturing] = useState(false)
  const [captureDraft, setCaptureDraft] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(false)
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
    hydrateWorldMedia(loadWorldData(worldId)).then(hydrated => {
      if (cancelled || activeWorldIdRef.current !== worldId) return
      archiveRef.current = hydrated
      setArchive(hydrated)
    })
    return () => { cancelled = true }
  }, [activeWorldId])

  useLayoutEffect(() => {
    if (!page.revision) return
    window.scrollTo(0, 0)
    contentRef.current?.focus({ preventScroll: true })
  }, [page.revision])

  useEffect(() => {
    const nextHash = hashForPage(page.view, page.id)
    if (nextHash && window.location.hash !== nextHash) {
      try {
        window.history.pushState(null, '', nextHash)
      } catch {
        // Ignore restricted history environments.
      }
    }
  }, [page.view, page.id])

  useEffect(() => {
    function onHashChange() {
      const next = parseHashRoute(archiveRef.current.entries)
      setPage(previous => previous.view === next.view && previous.id === next.id
        ? previous
        : { ...next, revision: previous.revision + 1, timelineEra: '' })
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

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(open => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const notify = useCallback((message, undo = null) => {
    clearTimeout(toastTimer.current)
    setToast({ message, undo })
    toastTimer.current = setTimeout(() => setToast({ message: '', undo: null }), undo ? 5500 : 3200)
  }, [])

  const updateArchive = useCallback((update, message, undo = null) => {
    const previous = archiveRef.current
    const next = normalizeArchive(update(previous))
    archiveRef.current = next
    setArchive(next)
    const worldId = activeWorldIdRef.current
    saveWorldData(worldId, next).then(saved => {
      if (!saved) {
        notify('Browser storage is full or unavailable; changes last for this session only.')
      } else if (message) {
        notify(message, undo ? () => undo(previous) : null)
      }
      setWorlds(listWorlds())
    })
  }, [notify])

  const navigate = useCallback((view, id = null, extra = {}) => {
    menu.current?.close()
    setPage(previous => previous.view === view && previous.id === id && !extra.timelineEra ? previous
      : { view, id, revision: previous.revision + 1, timelineEra: extra.timelineEra ?? '' })
  }, [])

  const openEntry = useCallback(id => {
    navigate('detail', id)
  }, [navigate])

  const edit = useCallback((initial = {}, ideaId = null) => {
    menu.current?.close()
    setPage(({ view, id, revision }) => ({
      view: 'editor', id: null, revision: revision + 1,
      editor: { initial, ideaId, returnPage: { view, id } },
    }))
  }, [])

  function cancelEdit() {
    const { view, id } = page.editor.returnPage
    navigate(view, id)
  }

  function saveEntry(values) {
    const entry = normalizeEntry({ ...values, id: values.id ?? crypto.randomUUID(), updated: Date.now() })
    updateArchive(previous => ({
      ...previous,
      entries: values.id
        ? previous.entries.map(item => item.id === values.id ? entry : item)
        : [...previous.entries, entry],
      inbox: previous.inbox.filter(idea => idea.id !== page.editor?.ideaId),
    }), 'Entry saved')
    navigate('detail', entry.id)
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
    updateArchive(
      previous => ({
        ...previous,
        entries: previous.entries.map(entry => entry.id === entryId
          ? { ...entry, questions: entry.questions.filter((_, index) => index !== questionIndex), updated: Date.now() }
          : entry),
      }),
      'Question resolved',
      snapshot => updateArchive(() => snapshot, 'Restored question'),
    )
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
    setActiveWorldId(worldId)
    activeWorldIdRef.current = worldId
    setActiveWorldIdState(worldId)
    const loaded = loadWorldData(worldId)
    archiveRef.current = loaded
    setArchive(loaded)
    setFilters({ query: '', type: '', region: '', era: '', status: '', tag: '' })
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
    sample.calendar = sampleFantasyCalendar()
    if (archiveRef.current.entries.length === 0) {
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
    await deleteWorld(deletingId)
    const remaining = listWorlds()
    setWorlds(remaining)
    const nextId = getActiveWorldId()
    activeWorldIdRef.current = nextId
    setActiveWorldIdState(nextId)
    const loaded = loadWorldData(nextId)
    archiveRef.current = loaded
    setArchive(loaded)
    navigate('overview')
    notify(`Deleted ${worldName}`)
  }

  async function handleImportJson(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const { archive: incoming, worldName: importedName } = parseArchiveJson(await file.text())
      const hasExisting = archiveRef.current.entries.length > 0
      const shouldMerge = hasExisting
        ? window.confirm(`Merge "${importedName || file.name}" into ${worldName}?\n\nOK = Merge with existing entries\nCancel = Replace this world completely`)
        : false
      updateArchive(
        previous => shouldMerge ? mergeArchives(previous, incoming) : incoming,
        shouldMerge
          ? `Merged ${incoming.entries.length} entries from backup.`
          : `Restored ${incoming.entries.length} entries from backup.`,
      )
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not import that backup file.')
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
          openOnMap={() => navigate('map')}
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
        remove={id => updateArchive(
          previous => ({ ...previous, inbox: previous.inbox.filter(idea => idea.id !== id) }),
          'Removed from inbox',
          snapshot => updateArchive(() => snapshot, 'Restored idea'),
        )}
      />
      break
    case 'map':
      content = <WorldMap
        archive={archive}
        openEntry={openEntry}
        notify={notify}
        onUpdateMaps={updateMaps}
        onImportAzgaarEntities={importAzgaarEntities}
      />
      break
    case 'graph':
      content = <Graph
        graph={archive.graph}
        entries={archive.entries}
        openEntry={openEntry}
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
        aria-labelledby="archive-menu-title" onClose={() => setMenuOpen(false)}>
        <div className="menu-heading">
          <h2 id="archive-menu-title">The World Archive</h2>
          <button className="btn" onClick={() => menu.current.close()} autoFocus>Close</button>
        </div>
        <ArchiveNavigation {...navProps} />
      </dialog>
      {capturing && <CaptureDialog draft={captureDraft} setDraft={setCaptureDraft}
        onClose={() => setCapturing(false)} onSave={saveCapture} />}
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
