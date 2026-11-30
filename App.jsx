import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { exportMarkdown, loadArchive, makeMentions, questionsFor, storageKey } from './archive'
import { CaptureDialog, EntryEditor } from './Dialogs'
import EntryDetail from './EntryDetail'
import Graph from './Graph'
import { Encyclopedia, Inbox, Overview, Questions, Timeline, WorldMap } from './Views'

const navigation = [
  ['Explore', [['overview', 'Overview'], ['entries', 'Encyclopedia'], ['timeline', 'Timeline'], ['map', 'Map'], ['graph', 'Graph']]],
  ['Notes', [['inbox', 'Inbox'], ['questions', 'Open questions']]],
]

function ArchiveNavigation({ view, inboxCount, navigate, onExport }) {
  return (
    <nav aria-label="Archive">
      {navigation.map(([group, destinations]) => (
        <div className="nav-group" key={group}>
          <p>{group}</p>
          {destinations.map(([id, label]) => (
            <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}>
              {label}{id === 'inbox' && inboxCount > 0 && <span className="nav-count"> {inboxCount}</span>}
            </button>
          ))}
        </div>
      ))}
      <button className="export" onClick={onExport}>Export Markdown</button>
    </nav>
  )
}

export default function App() {
  const [archive, setArchive] = useState(loadArchive)
  const archiveRef = useRef(archive)
  const [page, setPage] = useState({ view: 'overview', id: null, revision: 0 })
  const [filters, setFilters] = useState({ query: '', type: '', region: '', era: '', status: '' })
  const [capturing, setCapturing] = useState(false)
  const [captureDraft, setCaptureDraft] = useState('')
  const [toast, setToast] = useState('')
  const [railVisible, setRailVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const menu = useRef(null)
  const contentRef = useRef(null)
  const toastTimer = useRef(null)
  const questions = questionsFor(archive.entries)
  const mentions = useMemo(() => makeMentions(archive.entries), [archive.entries])
  const current = archive.entries.find(entry => entry.id === page.id)

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  useLayoutEffect(() => {
    if (!page.revision) return
    window.scrollTo(0, 0)
    contentRef.current.focus({ preventScroll: true })
  }, [page.revision])

  useEffect(() => {
    const desktop = matchMedia('(min-width: 900px)')
    function closeOnDesktop(event) {
      if (event.matches) menu.current.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function notify(message) {
    clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = setTimeout(() => setToast(''), 3000)
  }

  function updateArchive(update, message) {
    const next = update(archiveRef.current)
    archiveRef.current = next
    setArchive(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      if (message) notify(message)
    } catch {
      notify('Browser storage unavailable; changes last for this session only.')
    }
  }

  function navigate(view, id = null) {
    menu.current?.close()
    setPage(previous => previous.view === view && previous.id === id ? previous
      : { view, id, revision: previous.revision + 1 })
  }

  function openEntry(id) {
    navigate('detail', id)
  }

  function edit(initial = {}, ideaId = null) {
    setPage(({ view, id, revision }) => ({
      view: 'editor', id: null, revision: revision + 1,
      editor: { initial, ideaId, returnPage: { view, id } },
    }))
  }

  function cancelEdit() {
    const { view, id } = page.editor.returnPage
    navigate(view, id)
  }

  function saveEntry(values) {
    const entry = { ...values, id: values.id ?? crypto.randomUUID(), updated: Date.now() }
    updateArchive(previous => ({
      ...previous,
      entries: values.id ? previous.entries.map(item => item.id === values.id ? entry : item)
        : [...previous.entries, entry],
      inbox: previous.inbox.filter(idea => idea.id !== page.editor.ideaId),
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
    updateArchive(previous => ({
      ...previous, entries: previous.entries.map(entry => entry.id === current.id
        ? { ...entry, pinned: !entry.pinned } : entry),
    }))
  }

  function removeEntry() {
    if (!window.confirm('Delete this entry? This cannot be undone.')) return
    updateArchive(previous => ({
      ...previous,
      entries: previous.entries.filter(entry => entry.id !== current.id),
      pins: previous.pins.filter(pin => pin.id !== current.id),
      ...(previous.graph && { graph: {
        nodes: previous.graph.nodes.map(node => node.entryId === current.id ? { ...node, entryId: '' } : node),
        edges: previous.graph.edges.map(edge => edge.entryId === current.id ? { ...edge, entryId: '' } : edge),
      } }),
    }))
    navigate('entries')
  }

  function setMap(map) {
    updateArchive(previous => ({ ...previous, map, pins: [] }), map
      ? map.source === 'Azgaar' ? `Imported ${map.name || 'Azgaar map'}.` : 'Map image uploaded.'
      : undefined)
  }

  function showCapture() {
    setCapturing(true)
  }

  let content
  switch (page.view) {
    case 'editor':
      content = <EntryEditor initial={page.editor.initial} onCancel={cancelEdit} onSave={saveEntry} />
      break
    case 'entries':
      content = <Encyclopedia entries={archive.entries} filters={filters} setFilters={setFilters} openEntry={openEntry} />
      break
    case 'detail':
      content = <EntryDetail entry={current} entries={archive.entries} mentions={mentions} openEntry={openEntry}
        browse={() => navigate('entries')} edit={edit} togglePin={togglePin} remove={removeEntry} />
      break
    case 'timeline':
      content = <Timeline entries={archive.entries} openEntry={openEntry} />
      break
    case 'questions':
      content = <Questions questions={questions} openEntry={openEntry} />
      break
    case 'inbox':
      content = <Inbox ideas={archive.inbox} capture={showCapture}
        convert={idea => edit({ description: idea.text, status: 'Idea' }, idea.id)}
        remove={id => updateArchive(previous => ({ ...previous, inbox: previous.inbox.filter(idea => idea.id !== id) }))} />
      break
    case 'map':
      content = <WorldMap archive={archive} openEntry={openEntry} onUpload={setMap} notify={notify}
        onRemove={() => { if (window.confirm('Remove the map and its pins?')) setMap(null) }}
        onPin={pin => updateArchive(previous => ({ ...previous, pins: [...previous.pins, pin] }))} />
      break
    case 'graph':
      content = <Graph graph={archive.graph} entries={archive.entries} openEntry={openEntry}
        update={change => updateArchive(previous => ({
          ...previous, graph: change(previous.graph ?? { nodes: [], edges: [] }),
        }))} />
      break
    default:
      content = <Overview archive={archive} questions={questions} navigate={navigate} openEntry={openEntry}
        newEntry={() => edit()} />
  }

  const navView = page.editor?.returnPage.view ?? page.view
  const navProps = {
    view: navView === 'detail' ? 'entries' : navView,
    inboxCount: archive.inbox.length,
    navigate,
    onExport: () => {
      exportMarkdown(archive)
      menu.current?.close()
    },
  }

  return (
    <>
      <div className={railVisible ? 'app' : 'app rail-hidden'}>
        <aside className="sidebar" id="archive-sidebar" hidden={!railVisible}>
          <div className="sidebar-inner">
            <div className="brand">The World<br />Archive</div>
            <ArchiveNavigation {...navProps} />
            <p className="sidefoot">Saved in this browser</p>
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
              <button className="btn" onClick={showCapture}>+ Quick capture</button>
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
      <div className="toast" role="status" hidden={!toast}>{toast}</div>
    </>
  )
}
