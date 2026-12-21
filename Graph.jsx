import React, { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { archiveEntryDraft, freeSlots, syncArchive } from './graphArchive.js'
import { arrowPath, drawEdges, edgeInk, graphBounds, graphSvg, linkedGlyph, selectedInk, symbols } from './graphArtwork.js'
import { GRAPH_HEIGHT, GRAPH_WIDTH, NODE_HEIGHT, NODE_MARGIN_X, NODE_MARGIN_Y, NODE_WIDTH, layoutGraph } from './graphLayout.js'
import './graph.css'

const board = { width: GRAPH_WIDTH, height: GRAPH_HEIGHT }
const emptyGraph = { nodes: [], edges: [] }
const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const shapeDragType = 'application/x-archive-shape'
const grid = 24
const minZoom = .25
const maxZoom = 1.8
const defaultView = { x: 0, y: 0, scale: 1 }
const interactive = 'button, input, select, textarea, a, [contenteditable]:not([contenteditable="false"])'
const editing = 'input, select, textarea, [contenteditable]:not([contenteditable="false"])'
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const boardHeight = nodes => nodes.reduce((maximum, node) => Math.max(maximum, node.y + 90), board.height)

const toolPaths = {
  select: 'm5 3 14 9-7 1-3 7L5 3Z',
  pan: 'M7 12V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.6l-3-4a1.6 1.6 0 0 1 2.5-2L8 14',
  undo: 'M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-2',
  redo: 'm15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h2',
  minus: 'M6 12h12',
  plus: 'M6 12h12m-6-6v12',
  rename: 'm4 16 11-11 4 4L8 20H4Zm9-9 4 4',
  properties: 'M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-6 2v4',
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7',
  close: 'm6 6 12 12m0-12L6 18',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 12h6m-3-3v6',
  grid: 'M5 5h.01m7 0h.01m7 0h.01M5 12h.01m7 0h.01m7 0h.01M5 19h.01m7 0h.01m7 0h.01',
  tidy: 'M3 9h6V3H3Zm12 12h6v-6h-6ZM3 21h6v-6H3Zm3-12v6m3 3h6m2-13h4m-2-2v4',
  export: 'M12 3v12m-5-5 5 5 5-5M4 14v6h16v-6',
  linked: linkedGlyph,
  focus: 'M6 6h.01m12 0h.01M6 18h.01m12 0h.01M7 7l3 3m4 0 3-3M7 17l3-3m4 0 3 3m-2-5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
}

function GraphTool({ icon, label, children, className, ...props }) {
  return (
    <button type="button" className={`graph-tool${className ? ` ${className}` : ''}`}
      aria-label={label} title={label} {...props}>
      {icon && <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={toolPaths[icon]} /></svg>}
      {children}
    </button>
  )
}

function Symbol({ shape }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d={(symbols[shape] ?? symbols.note)[1]} />
    </svg>
  )
}

function InlineLabel({ item, position, commit, cancel }) {
  const dismissed = useRef(false)
  function finish(value, restoreFocus = false) {
    if (!dismissed.current) {
      dismissed.current = true
      commit(value.trim() || item.label, restoreFocus)
    }
  }
  return <input className="graph-inline-label" style={{ left: position.x, top: position.y }}
    aria-label="Edit label" defaultValue={item.label} autoFocus maxLength={160}
    onFocus={event => event.currentTarget.select()}
    onBlur={event => finish(event.currentTarget.value)}
    onKeyDown={event => {
      if (event.key === 'Enter') finish(event.currentTarget.value, true)
      if (event.key === 'Escape') {
        event.stopPropagation()
        dismissed.current = true
        cancel()
      }
    }} />
}

function clampNode(x, y, height, snap) {
  function axis(value, margin, extent) {
    if (!snap) return clamp(value, margin, extent - margin)
    return grid * clamp(Math.round(value / grid), Math.ceil(margin / grid), Math.floor((extent - margin) / grid))
  }
  return { x: axis(x, NODE_MARGIN_X, board.width), y: axis(y, NODE_MARGIN_Y, height) }
}

function webUrl(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

function GraphLink({ item, entries, openEntry }) {
  const entry = entries.find(entry => entry.id === item.entryId)
  const url = webUrl(item.url)
  return (
    <div className="graph-links">
      {entry && <button type="button" className="textbtn" title={entry.name}
        onClick={() => openEntry(entry.id)}>Open entry</button>}
      {url && <a href={url} target="_blank" rel="noopener noreferrer">Open web link</a>}
    </div>
  )
}

function GraphInspector({ id, selection, nodes, entries, openEntry, onQuickCreateEntry, save, close }) {
  const { item, kind } = selection
  const isNode = kind === 'node'
  const entry = isNode && entries.find(entry => entry.id === item.entryId)
  const title = useId()
  const entrySelect = useRef(null)
  const focusCreatedLink = useRef(false)
  const creating = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    if (item.entryId && focusCreatedLink.current) {
      focusCreatedLink.current = false
      entrySelect.current?.focus()
    }
  }, [item.entryId])

  async function create(event) {
    if (creating.current) return
    const button = event.currentTarget
    creating.current = true
    setPending(true)
    setError('')
    try {
      const created = await onQuickCreateEntry(archiveEntryDraft(item))
      const entryId = typeof created === 'string' ? created : created?.id
      if (typeof entryId !== 'string' || !entryId) throw new Error('No entry was created')
      focusCreatedLink.current = document.activeElement === button
      save({ entryId }, { kind, id: item.id }, current => !current.entryId)
    } catch {
      setError('Could not create an archive entry. Try again.')
    } finally {
      creating.current = false
      setPending(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const url = fields.get('url').trim()
    if (url && !webUrl(url)) {
      form.elements.url.setCustomValidity('Use an http or https address.')
      form.elements.url.reportValidity()
      return
    }
    save({ entryId: fields.get('entry'), url, ...(isNode
      ? { shape: fields.get('shape') }
      : { style: fields.get('style'), direction: fields.get('direction') }) })
  }

  return (
    <form id={id} className="graph-inspector" aria-labelledby={title} onSubmit={submit}
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        close()
      }}>
      <div className="graph-inspector-heading">
        <h2 id={title}>{isNode ? 'Node properties' : 'Connection properties'}</h2>
        <GraphTool icon="close" label="Close properties" onClick={close} />
      </div>
      {!isNode && <p>{nodes.get(item.from)?.label} {item.direction === 'bidirectional' ? '↔'
        : item.direction === 'undirected' ? '—' : '→'} {nodes.get(item.to)?.label}</p>}
      {isNode && <label>Shape<select name="shape" defaultValue={item.shape}>
        {Object.entries(symbols).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      {!isNode && <>
        <label>Line style<select name="style" defaultValue={item.style ?? 'solid'}>
          <option value="solid">Solid</option><option value="dashed">Dashed</option>
        </select></label>
        <label>Direction<select name="direction" defaultValue={item.direction ?? 'directed'}>
          <option value="directed">Directed</option><option value="bidirectional">Bidirectional</option>
          <option value="undirected">Undirected</option>
        </select></label>
      </>}
      <label>Archive entry<select ref={entrySelect} name="entry" key={item.entryId} defaultValue={item.entryId}>
        <option value="">None</option>
        {entries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select></label>
      {entry && <div className="graph-entry-peek">
        <strong>{entry.name}</strong>
        <div className="graph-entry-badges">
          {[entry.type, entry.status].filter(Boolean).map((text, index) => <span key={index}>{text}</span>)}
        </div>
        <p>{entry.description?.trim() || entry.notes?.trim() || 'No lore recorded yet.'}</p>
      </div>}
      {isNode && !item.entryId && onQuickCreateEntry && <>
        <button type="button" className="btn" aria-disabled={pending} onClick={create}>
          {pending ? 'Creating archive entry…' : '+ Create archive entry'}
        </button>
        {error && <p role="alert">{error}</p>}
      </>}
      <label>Web link<input type="url" name="url" defaultValue={item.url} placeholder="https://"
        onInput={event => event.currentTarget.setCustomValidity('')} /></label>
      <button className="btn primary">Apply properties</button>
      <GraphLink item={item} entries={entries} openEntry={openEntry} />
    </form>
  )
}

function ArchivePicker({ entries, graph, apply, close }) {
  const dialog = useRef(null)
  const search = useRef(null)
  const title = useId()
  const [query, setQuery] = useState('')
  const [checked, setChecked] = useState(new Set())
  const present = new Set(graph.nodes.map(node => node.entryId).filter(Boolean))
  const matching = entries.filter(entry => [entry.name, entry.type, ...(entry.aliases ?? [])]
    .some(text => (text ?? '').toLowerCase().includes(query.trim().toLowerCase())))
  const available = matching.filter(entry => !present.has(entry.id))
  const missing = entries.filter(entry => !present.has(entry.id))
  const selectedIds = missing.filter(entry => checked.has(entry.id)).map(entry => entry.id)
  const allChecked = available.length > 0 && available.every(entry => checked.has(entry.id))

  useEffect(() => {
    dialog.current.showModal()
    search.current.focus()
  }, [])

  function submit(ids) {
    apply(ids)
    dialog.current.close()
  }

  function toggle(ids, value) {
    setChecked(previous => {
      const next = new Set(previous)
      for (const id of ids) value ? next.add(id) : next.delete(id)
      return next
    })
  }

  return <dialog ref={dialog} className="graph-archive" aria-labelledby={title} onClose={close}>
    <div className="graph-inspector-heading">
      <h2 id={title}>From the archive</h2>
      <GraphTool icon="close" label="Close archive picker" onClick={() => dialog.current.close()} />
    </div>
    <p>Place encyclopedia entries on the graph. Recorded relationships and @mentions between graph entries are linked too.</p>
    <label>Search archive entries<input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="graph-archive-options">
      <button type="button" className="btn" disabled={!available.length}
        onClick={() => toggle(available.map(entry => entry.id), !allChecked)}>
        {allChecked ? 'Clear matching' : 'Select all matching'}
      </button>
      <p role="status">{selectedIds.length} selected · {matching.length} shown</p>
    </div>
    <ul className="graph-archive-entries">
      {matching.map(entry => <li key={entry.id}>
        <label>
          <input type="checkbox" checked={present.has(entry.id) || checked.has(entry.id)}
            disabled={present.has(entry.id)} onChange={event => toggle([entry.id], event.target.checked)} />
          <strong>{entry.name}</strong>
          <small>{present.has(entry.id) ? 'On graph' : entry.type}</small>
        </label>
      </li>)}
      {!matching.length && <li className="empty">{entries.length ? 'No entries match your search.' : 'The encyclopedia is empty.'}</li>}
    </ul>
    <div className="dialogactions">
      <button type="button" className="btn" disabled={present.size < 2} onClick={() => submit([])}>Sync links</button>
      <button type="button" className="btn" disabled={!missing.length}
        onClick={() => submit(missing.map(entry => entry.id))}>Add missing ({missing.length})</button>
      <button type="button" className="btn primary" disabled={!selectedIds.length}
        onClick={() => submit(selectedIds)}>Add selected ({selectedIds.length})</button>
    </div>
  </dialog>
}

function NodeSearch({ nodes, jump }) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const resultsId = useId()
  const matches = nodes.filter(node => node.label.toLowerCase().includes(query.trim().toLowerCase()))

  function choose(node) {
    jump(node)
    setQuery('')
    setExpanded(false)
  }

  return <form className="graph-search" role="search" aria-label="Graph nodes" onSubmit={event => {
    event.preventDefault()
    if (matches[0]) choose(matches[0])
  }} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
  }} onKeyDown={event => {
    if (event.key === 'Escape' && expanded) {
      event.stopPropagation()
      event.currentTarget.elements.nodeQuery.focus()
      setExpanded(false)
    }
  }}>
    <input type="search" name="nodeQuery" aria-label="Find a node" placeholder="Find a node…"
      aria-controls={resultsId} autoComplete="off" value={query}
      onFocus={() => setExpanded(true)} onChange={event => { setExpanded(true); setQuery(event.target.value) }} />
    <div id={resultsId} className="graph-search-results" hidden={!expanded}>
      <ul>{matches.slice(0, 20).map(node => <li key={node.id}>
        <button type="button" onClick={() => choose(node)}><Symbol shape={node.shape} />{node.label}</button>
      </li>)}</ul>
      {!matches.length && <p role="status">No matching nodes.</p>}
      {matches.length > 20 && <p role="status">Showing 20 of {matches.length} nodes. Keep typing to narrow the results.</p>}
    </div>
  </form>
}

export default function Graph({ graph = emptyGraph, entries, openEntry, update: updateGraph,
  focusEntryId, focusRequestKey, onQuickCreateEntry }) {
  const [selected, setSelected] = useState(null)
  const [connecting, setConnecting] = useState(null)
  const [placing, setPlacing] = useState(null)
  const [hand, setHand] = useState(false)
  const [space, setSpace] = useState(false)
  const [renaming, setRenaming] = useState(null)
  const [properties, setProperties] = useState(false)
  const [wire, setWire] = useState(null)
  const [panning, setPanning] = useState(false)
  const [view, setView] = useState(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [dragging, setDragging] = useState(null)
  const [snap, setSnap] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [focusNeighbors, setFocusNeighbors] = useState(false)
  const [notice, setNotice] = useState('')
  const lastShape = useRef('note')
  const drag = useRef(null)
  const wireDrag = useRef(null)
  const pan = useRef(null)
  const suppressClick = useRef(false)
  const boardRef = useRef(null)
  const ignoreClick = useRef(null)
  const viewport = useRef(null)
  const page = useRef(null)
  const propertiesButton = useRef(null)
  const initialized = useRef(false)
  const handledFocus = useRef(null)
  const mounted = useRef(false)
  const history = useRef({ undo: [], redo: [] })
  const markerId = useId()
  const inspectorId = useId()
  // Store offsets from the viewport center so resizing keeps the same point in view.
  const centerCamera = value => value ? { ...value, x: value.x + size.width / 2, y: value.y + size.height / 2 } : defaultView
  const camera = centerCamera(view)
  const { scale } = camera
  const panMode = hand || space
  const nodes = useMemo(() => new Map(graph.nodes.map(node => [
    node.id, node.id === dragging?.id ? { ...node, ...dragging } : node,
  ])), [graph.nodes, dragging])
  const height = boardHeight(graph.nodes)
  const edges = useMemo(() => drawEdges(graph.edges, nodes, height), [graph.edges, nodes, height])
  const validEntryIds = useMemo(() => new Set(entries.map(entry => entry.id)), [entries])
  const inspected = selected?.kind === 'node' ? nodes.get(selected.id) : graph.edges.find(edge => edge.id === selected?.id)
  const selection = inspected && { kind: selected.kind, item: inspected }
  const inspectorOpen = Boolean(selection && properties)
  const hasEntry = selection?.item.entryId && validEntryIds.has(selection.item.entryId)
  const focusedNode = focusNeighbors && selection?.kind === 'node' ? selection.item.id : null
  const neighbors = new Set(focusedNode ? [focusedNode] : [])
  if (focusedNode) for (const { from, to } of graph.edges) {
    if (from === focusedNode) neighbors.add(to)
    if (to === focusedNode) neighbors.add(from)
  }

  useLayoutEffect(() => {
    mounted.current = true
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setSize({ width: contentRect.width, height: contentRect.height }))
    observer.observe(viewport.current)
    return () => {
      mounted.current = false
      observer.disconnect()
    }
  }, [])

  useLayoutEffect(() => {
    if (inspectorOpen) page.current.querySelector('.graph-inspector button')?.focus()
  }, [inspectorOpen])

  const applyInitialView = useEffectEvent((node, initial) => {
    if (node) jump(node)
    else if (initial && window.matchMedia('(max-width: 760px)').matches) fit(graph, false)
  })

  useLayoutEffect(() => {
    if (!size.width || !size.height) return
    const initial = !initialized.current && graph.nodes.length > 0
    initialized.current = true
    if (!focusEntryId) handledFocus.current = null
    const previous = handledFocus.current
    const requested = focusEntryId && (!previous || previous.id !== focusEntryId ||
      !Object.is(previous.key, focusRequestKey))
    const node = requested && graph.nodes.find(node => node.entryId === focusEntryId)
    if (node) handledFocus.current = { id: focusEntryId, key: focusRequestKey }
    if (node || initial) applyInitialView(node, initial)
  }, [size.width, size.height, graph.nodes, focusEntryId, focusRequestKey])

  const wheel = useEffectEvent(event => {
    if (!event.deltaY || event.target.closest(editing)) return
    event.preventDefault()
    const rect = viewport.current.getBoundingClientRect()
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1)
    magnify(Math.exp(-clamp(pixels, -300, 300) * .0024), { x: event.clientX - rect.left, y: event.clientY - rect.top })
  })

  const shortcuts = useEffectEvent(event => {
    const target = event.target
    if (!(target instanceof Element) || target.closest(`dialog, ${editing}`) ||
      (!page.current.contains(target) && !target.contains(page.current))) return
    const command = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (key === 'escape' && !event.defaultPrevented) cancelTool()
    if (event.code === 'Space' && !command && !event.altKey &&
      (!target.closest(interactive) || target.matches('.graph-node, .graph-edge'))) {
      if (!target.matches('button')) event.preventDefault()
      setSpace(true)
    }
    if (event.defaultPrevented || archiveOpen) return
    if (!command && (key === 'delete' || key === 'backspace') && selection) {
      event.preventDefault()
      if (!event.repeat) remove()
    } else if (command && !event.altKey && ['0', 'z', 'y', 'd'].includes(key)) {
      if (key === 'd' && !inspected) return
      if (key === 'd' && selected.kind !== 'node') return
      event.preventDefault()
      if (key === '0') fit()
      if (key === 'd' && !event.repeat) duplicate(inspected)
      if (key === 'z' || key === 'y') replay(key === 'y' || event.shiftKey ? 'redo' : 'undo')
    }
  })

  useEffect(() => {
    const canvas = viewport.current
    const onWheel = event => wheel(event)
    const onKeyDown = event => shortcuts(event)
    const releaseSpace = event => { if (event.type === 'blur' || event.code === 'Space') setSpace(false) }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', releaseSpace)
    window.addEventListener('blur', releaseSpace)
    return () => {
      canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', releaseSpace)
      window.removeEventListener('blur', releaseSpace)
    }
  }, [])

  function update(change) {
    updateGraph(previous => {
      const next = change(previous)
      if (next === previous) return previous
      history.current.undo = [...history.current.undo.slice(-39), previous]
      history.current.redo = []
      return next
    })
  }

  function replay(direction) {
    const next = history.current[direction].pop()
    if (!next) return
    const reverse = direction === 'undo' ? 'redo' : 'undo'
    history.current[reverse].push(graph)
    setSelected(null)
    setProperties(false)
    setRenaming(null)
    setWire(null)
    setNotice('')
    cancelTool()
    updateGraph(() => next)
  }

  function point(event) {
    const rect = boardRef.current.getBoundingClientRect()
    const renderedScale = rect.width / board.width || scale
    return { x: (event.clientX - rect.left) / renderedScale, y: (event.clientY - rect.top) / renderedScale }
  }

  function addNode(shape, at) {
    const position = at ? clampNode(at.x, at.y, height, snap) : freeSlots(graph.nodes)()
    const node = { id: crypto.randomUUID(), label: symbols[shape][0], shape, ...position, entryId: '', url: '' }
    update(previous => ({ ...previous, nodes: [...previous.nodes, node] }))
    lastShape.current = shape
    setSelected({ kind: 'node', id: node.id })
    setRenaming(node.id)
    setPlacing(null)
    setConnecting(null)
    if (!at) reveal(position)
  }

  function duplicate(node) {
    const next = { ...node, ...freeSlots(graph.nodes)(), id: crypto.randomUUID(), label: `${node.label.slice(0, 153)} (copy)` }
    update(previous => ({ ...previous, nodes: [...previous.nodes, next] }))
    setRenaming(null)
    jump(next)
    setNotice('Node duplicated.')
  }

  function importArchive(ids) {
    const next = syncArchive(graph, entries, ids)
    if (next === graph) {
      setNotice('Archive links are already up to date.')
      return
    }
    update(() => next)
    const added = next.nodes.length - graph.nodes.length
    const linked = next.edges.length - graph.edges.length
    setNotice(`Added ${added} ${added === 1 ? 'entry' : 'entries'} and ${linked} ${linked === 1 ? 'link' : 'links'}.`)
    if (added) fit(next)
  }

  function tidy() {
    const arranged = layoutGraph(graph)
    const next = { ...graph, nodes: arranged.nodes }
    if (graph.nodes.some((node, index) => node.x !== next.nodes[index].x || node.y !== next.nodes[index].y)) {
      update(() => next)
      setNotice('Graph tidied. Use Undo to restore the previous layout.')
    }
    fit(next)
  }

  function downloadSvg() {
    const url = URL.createObjectURL(new Blob([graphSvg(graph)], { type: 'image/svg+xml;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'world-archive-graph.svg'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function connect(from, to) {
    if (!from || !to || from === to) return
    const edge = { id: crypto.randomUUID(), from, to, label: 'Connection', entryId: '', url: '',
      style: 'solid', direction: 'directed' }
    update(previous => ({ ...previous, edges: [...previous.edges, edge] }))
    setSelected({ kind: 'edge', id: edge.id })
    setRenaming(edge.id)
    setConnecting(null)
  }

  function selectNode(id) {
    if (ignoreClick.current === id) {
      ignoreClick.current = null
      return
    }
    if (connecting === null) {
      setSelected({ kind: 'node', id })
    } else if (!connecting) {
      setConnecting(id)
    } else if (id !== connecting) {
      connect(connecting, id)
    }
  }

  function startWire(event, id) {
    if (panMode || event.button !== 0) return
    wireDrag.current = { id, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveWire(event) {
    const current = wireDrag.current
    if (!current || (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5)) return
    current.moved = true
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-node-id]')?.dataset.nodeId
    setWire({ from: current.id, target, ...point(event) })
  }

  function endWire(event) {
    const current = wireDrag.current
    wireDrag.current = null
    setWire(null)
    if (event.type === 'pointercancel' || !current) return
    if (!current.moved) {
      setConnecting(current.id)
      return
    }
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-node-id]')?.dataset.nodeId
    connect(current.id, target)
  }

  function startPan(event) {
    suppressClick.current = false
    const middleButton = event.button === 1
    const blankPress = event.button === 0 && (panMode || (!placing && !connecting)) &&
      !event.target.closest(interactive) && (panMode || event.pointerType !== 'touch')
    if (!middleButton && !blankPress) return
    if (middleButton) event.preventDefault()
    pan.current = { x: event.clientX, y: event.clientY, camera: renderedCamera(), pointerId: event.pointerId }
  }

  function movePan(event) {
    const gesture = pan.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    const dx = event.clientX - gesture.x
    const dy = event.clientY - gesture.y
    if (!gesture.active && Math.hypot(dx, dy) < 5) return
    if (!gesture.active) {
      gesture.active = true
      viewport.current.setPointerCapture(event.pointerId)
      setPanning(true)
    }
    const magnification = gesture.camera.scale
    setCamera({
      x: clamp(gesture.camera.x + dx, size.width / 2 - board.width * magnification, size.width / 2),
      y: clamp(gesture.camera.y + dy, size.height / 2 - height * magnification, size.height / 2),
      scale: magnification,
    })
  }

  function endPan(event) {
    if (pan.current?.pointerId !== event.pointerId) return
    suppressClick.current = Boolean(pan.current?.active)
    pan.current = null
    setPanning(false)
  }

  function renderedCamera() {
    const paper = viewport.current.getBoundingClientRect()
    const rect = boardRef.current.getBoundingClientRect()
    return { x: rect.left - paper.left, y: rect.top - paper.top, scale: rect.width / board.width || scale }
  }

  function setCamera(value) {
    setView({ ...value, x: value.x - size.width / 2, y: value.y - size.height / 2 })
  }

  function magnify(factor, anchor = { x: size.width / 2, y: size.height / 2 }) {
    const rendered = camera.travel && renderedCamera()
    setView(previous => {
      const current = previous?.travel && rendered ? rendered : centerCamera(previous)
      // Exact Fit may show a very large graph below the manual zoom floor.
      if (factor < 1 && current.scale <= minZoom) return previous
      const next = clamp(current.scale * factor, minZoom, maxZoom)
      const ratio = next / current.scale
      return {
        x: anchor.x - (anchor.x - current.x) * ratio - size.width / 2,
        y: anchor.y - (anchor.y - current.y) * ratio - size.height / 2,
        scale: next,
      }
    })
  }

  function fit(target = graph, travel = true) {
    const drawn = target === graph ? edges : drawEdges(target.edges,
      new Map(target.nodes.map(node => [node.id, node])), boardHeight(target.nodes))
    const bounds = graphBounds(target.nodes, drawn)
    if (!bounds) { setView(null); return }
    const margin = Math.min(24, size.width * .1, size.height * .1)
    const next = Math.min(1.25, (size.width - 2 * margin) / (bounds.right - bounds.left),
      (size.height - 2 * margin) / (bounds.bottom - bounds.top))
    if (next <= 0) return
    setCamera({
      x: size.width / 2 - (bounds.left + bounds.right) / 2 * next,
      y: size.height / 2 - (bounds.top + bounds.bottom) / 2 * next,
      scale: next, travel,
    })
  }

  function jump(node) {
    cancelTool()
    setRenaming(null)
    setSelected({ kind: 'node', id: node.id })
    const next = Math.max(scale, Math.min(1, size.width / 330))
    setCamera({ x: size.width / 2 - node.x * next, y: size.height / 2 - node.y * next, scale: next, travel: true })
  }

  function reveal(position) {
    const x = position.x * scale + camera.x
    const y = position.y * scale + camera.y
    const margin = { x: Math.min(size.width / 2, (NODE_WIDTH / 2 + 18) * scale), y: Math.min(size.height / 2, 52 * scale) }
    const dx = Math.max(margin.x - x, 0) - Math.max(x - (size.width - margin.x), 0)
    const dy = Math.max(margin.y - y, 0) - Math.max(y - (size.height - margin.y), 0)
    if (dx || dy) setCamera({ x: camera.x + dx, y: camera.y + dy, scale })
  }

  function updateNode(id, position) {
    update(previous => {
      const current = previous.nodes.find(item => item.id === id)
      return !current || (current.x === position.x && current.y === position.y) ? previous
        : { ...previous, nodes: previous.nodes.map(item => item.id === id ? { ...item, ...position } : item) }
    })
  }

  function startDrag(event, node) {
    if (connecting !== null || panMode || event.button !== 0) return
    ignoreClick.current = null
    drag.current = { id: node.id, x: node.x, y: node.y, startX: event.clientX, startY: event.clientY,
      scale: renderedCamera().scale, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.position && Math.hypot(dx, dy) < 4) return
    current.position = clampNode(current.x + dx / current.scale, current.y + dy / current.scale, height, snap)
    setDragging({ id: current.id, ...current.position })
  }

  function endDrag(event) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    setDragging(null)
    if (event.type === 'pointercancel') return
    if (current.position) {
      updateNode(current.id, current.position)
      ignoreClick.current = current.id
    }
  }

  function save(changes, target = selected, canSave = () => true) {
    if (!mounted.current) return
    const list = target.kind === 'node' ? 'nodes' : 'edges'
    update(previous => {
      const current = previous[list].find(item => item.id === target.id)
      return !current || !canSave(current) ? previous : { ...previous, [list]: previous[list].map(item =>
        item === current ? { ...item, ...changes } : item) }
    })
  }

  function renderLabel(kind, item, position) {
    function focusItem() {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          boardRef.current?.querySelector(`[data-item-id="${CSS.escape(item.id)}"]`)?.focus({ preventScroll: true })
        }
      })
    }
    return renaming === item.id && <InlineLabel key={item.id} item={item} position={position}
      cancel={() => { setRenaming(null); focusItem() }} commit={(label, restoreFocus) => {
        if (label !== item.label) save({ label }, { kind, id: item.id })
        setRenaming(null)
        if (restoreFocus) focusItem()
      }} />
  }

  function remove() {
    if (!selected) return
    const { id, kind } = selected
    const isNode = kind === 'node'
    const hasConnections = graph.edges.some(edge => edge.from === id || edge.to === id)
    if (isNode && hasConnections && !window.confirm('Delete this node and its connections?')) return
    update(previous => ({
      ...previous,
      nodes: isNode ? previous.nodes.filter(node => node.id !== id) : previous.nodes,
      edges: previous.edges.filter(edge => isNode ? edge.from !== id && edge.to !== id : edge.id !== id),
    }))
    setSelected(null)
    setProperties(false)
    setConnecting(null)
    setRenaming(null)
    setNotice(isNode ? 'Node deleted.' : 'Connection deleted.')
    viewport.current?.focus({ preventScroll: true })
  }

  function cancelTool() {
    setPlacing(null)
    setConnecting(null)
    setHand(false)
  }

  function closeProperties() {
    setProperties(false)
    propertiesButton.current?.focus()
  }

  const hint = placing ? `Click the canvas to place a ${symbols[placing][0].toLowerCase()}.`
    : connecting ? `Select a destination for ${nodes.get(connecting)?.label}.`
      : panMode ? 'Drag the canvas to pan.' : ''
  const wireSource = wire && nodes.get(wire.from)
  const dimEdge = edge => Boolean(focusedNode && edge.from !== focusedNode && edge.to !== focusedNode)

  return (
    <div className="graph-page" ref={page}>
      <header className="graph-header">
        <h1>Graph</h1>
        <div className="graph-tools">
          <div className="graph-tool-group" role="group" aria-label="Canvas tools">
            <GraphTool icon="select" label="Select" aria-pressed={!hand && !placing && !connecting} onClick={cancelTool} />
            <GraphTool icon="pan" label="Pan" aria-pressed={hand} onClick={() => {
              cancelTool()
              setHand(!hand)
            }} />
            <GraphTool icon="grid" label="Snap to grid" aria-pressed={snap} onClick={() => setSnap(!snap)} />
          </div>
          <div className="graph-tool-group" role="group" aria-label="Edit history">
            <GraphTool icon="undo" label="Undo" disabled={!history.current.undo.length} onClick={() => replay('undo')} />
            <GraphTool icon="redo" label="Redo" disabled={!history.current.redo.length} onClick={() => replay('redo')} />
          </div>
        </div>
        <div className="graph-tool-group graph-zoom" aria-label="Canvas zoom" role="group">
          <GraphTool icon="minus" label="Zoom out" disabled={scale <= minZoom} onClick={() => magnify(1 / 1.2)} />
          <GraphTool label="Reset view" className="graph-zoom-value" onClick={() => setView(null)}>
            {scale >= .01 ? Math.round(scale * 100) : (scale * 100).toFixed(1)}%
          </GraphTool>
          <GraphTool icon="plus" label="Zoom in" disabled={scale >= maxZoom} onClick={() => magnify(1.2)} />
          <GraphTool icon="fit" label="Fit to view" aria-keyshortcuts="Control+0 Meta+0"
            disabled={!nodes.size} onClick={() => fit()} />
        </div>
      </header>
      <div className="graph-layout" data-inspecting={inspectorOpen || undefined}>
        <div className="graph-workbench">
          <div className="graph-tool-group" role="group" aria-label="Graph actions">
            <GraphTool label="From archive" icon="plus" aria-haspopup="dialog"
              onClick={() => { cancelTool(); setNotice(''); setArchiveOpen(true) }}>From archive</GraphTool>
            <GraphTool label="Tidy layout" icon="tidy" disabled={nodes.size < 2}
              onClick={tidy}>Tidy layout</GraphTool>
            <GraphTool label="Export SVG" icon="export" disabled={!nodes.size} onClick={downloadSvg}>Export SVG</GraphTool>
          </div>
          {nodes.size > 0 && <NodeSearch nodes={graph.nodes} jump={node => {
            jump(node)
            viewport.current.focus({ preventScroll: true })
          }} />}
        </div>
        <aside className="graph-palette" aria-label="Shapes">
          <h2>Shapes</h2>
          {Object.entries(symbols).map(([id, [label]]) => (
            <button key={id} type="button" className="btn" draggable
              aria-pressed={placing === id} title={`Drag or place a ${label.toLowerCase()}`}
              onDragStart={event => {
                cancelTool()
                lastShape.current = id
                event.dataTransfer.setData(shapeDragType, id)
                event.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={event => {
                cancelTool()
                lastShape.current = id
                if (event.detail === 0) addNode(id)
                else setPlacing(placing === id ? null : id)
              }}>
              <Symbol shape={id} /><span>{label}</span>
            </button>
          ))}
        </aside>
        <div className="graph-context">
          <p role="status">{hint || notice}</p>
          {selection && <div className="graph-tool-group graph-selection-tools" role="group" aria-label="Selected item tools">
            {hasEntry && <GraphTool icon="linked" label="Open entry"
              onClick={() => openEntry(selection.item.entryId)}>Open entry</GraphTool>}
            {selected.kind === 'node' && <GraphTool icon="focus" label="Focus neighbors" aria-pressed={focusNeighbors}
              onClick={() => setFocusNeighbors(!focusNeighbors)}>Focus neighbors</GraphTool>}
            <GraphTool icon="rename" label="Rename" onClick={() => {
              const position = selected.kind === 'node' ? inspected : edges.find(({ edge }) => edge.id === selected.id)
              if (position) reveal(position)
              setRenaming(selected.id)
            }}>Rename</GraphTool>
            <GraphTool ref={propertiesButton} icon="properties" label="Properties" aria-expanded={inspectorOpen}
              aria-controls={inspectorOpen ? inspectorId : undefined}
              onClick={() => inspectorOpen ? closeProperties() : setProperties(true)}>Properties</GraphTool>
            <GraphTool icon="delete" label={selected.kind === 'node' ? 'Delete node' : 'Delete connection'}
              aria-keyshortcuts="Delete Backspace" className="graph-delete" onClick={remove} />
          </div>}
        </div>
        <div className="graph-desk" style={{ '--node-width': `${NODE_WIDTH}px`, '--node-height': `${NODE_HEIGHT}px` }}>
          <img className="graph-scene" src={`${import.meta.env.BASE_URL}archive-desk.webp`}
            width="1500" height="1000" alt="" draggable={false} />
          <div className="graph-canvas" ref={viewport} tabIndex={0} role="region" aria-label="Graph canvas"
            data-tool={panMode ? 'pan' : placing ? 'place' : connecting ? 'connect' : undefined}
            data-panning={panning || undefined} onPointerDown={startPan} onPointerMove={movePan}
            onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={event => {
              if (event.target === event.currentTarget) endPan(event)
            }} onPointerLeave={event => {
              if (pan.current && !event.currentTarget.hasPointerCapture(event.pointerId)) endPan(event)
            }}
            onClick={event => {
              if (suppressClick.current) return
              if (event.target.closest(interactive) || panMode) return
              if (placing) addNode(placing, point(event))
              else { setSelected(null); setProperties(false); setConnecting(null); setNotice('') }
            }}
            onDoubleClick={event => {
              if (suppressClick.current || panMode || placing || connecting || event.target.closest(interactive)) return
              addNode(lastShape.current, point(event))
            }}
            onDragOver={event => {
              if (!event.dataTransfer.types.includes(shapeDragType)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'copy'
            }}
            onDrop={event => {
              const shape = event.dataTransfer.getData(shapeDragType)
              if (!Object.hasOwn(symbols, shape)) return
              event.preventDefault()
              addNode(shape, point(event))
            }}>
            {!graph.nodes.length && <div className="graph-empty">
              <p>Drag in a shape, double-click the paper, or add entries from the archive.</p></div>}
              <div className="graph-board" ref={boardRef} data-travel={camera.travel || undefined}
                data-grid={snap || undefined} style={{ width: board.width, height,
                transform: `translate(${camera.x}px, ${camera.y}px) scale(${scale})`,
                '--camera-x': camera.x, '--camera-y': camera.y, '--graph-scale': scale,
                '--graph-grid': `${grid}px`,
                '--paper-width': size.width, '--paper-height': size.height }}>
                <svg className="graph-lines" width={board.width} height={height} aria-hidden="true">
                  <defs>{[edgeInk, selectedInk].map((ink, i) =>
                    <marker key={ink} id={`${markerId}-${i}`} markerWidth="8" markerHeight="8"
                      refX="8" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                      <path fill={ink} d={arrowPath} />
                    </marker>)}</defs>
                  {edges.map(({ edge, path, dashed, arrowStart, arrowEnd }) => {
                    const active = selected?.kind === 'edge' && selected.id === edge.id
                    const arrow = `url(#${markerId}-${active ? 1 : 0})`
                    return <path key={edge.id} d={path} markerStart={arrowStart ? arrow : undefined}
                      markerEnd={arrowEnd ? arrow : undefined} strokeDasharray={dashed ? '7 5' : undefined}
                      data-dim={dimEdge(edge) || undefined} className={active ? 'active' : undefined} />
                  })}
                  {wireSource && <path className="graph-wire" d={`M${wireSource.x + NODE_WIDTH / 2},${wireSource.y} L${wire.x},${wire.y}`} />}
                </svg>
                {edges.map(({ edge, x, y }) => (
                  <React.Fragment key={edge.id}>
                    <button type="button" className="graph-edge" data-item-id={edge.id} data-dim={dimEdge(edge) || undefined}
                      style={{ left: x, top: y, '--object-x': x, '--object-y': y }} title={edge.label}
                      aria-label={`${edge.label}: ${nodes.get(edge.from).label} ${edge.direction === 'undirected'
                        ? 'and' : edge.direction === 'bidirectional' ? 'both ways with' : 'to'} ${nodes.get(edge.to).label}`}
                      aria-pressed={selected?.id === edge.id} onClick={() => {
                        setConnecting(null)
                        setSelected({ kind: 'edge', id: edge.id })
                      }}
                      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) reveal({ x, y }) }}
                      onDoubleClick={() => setRenaming(edge.id)} onKeyDown={event => {
                        if (event.key === 'F2') { event.preventDefault(); setRenaming(edge.id) }
                      }}>{edge.label}</button>
                    {renderLabel('edge', edge, { x, y })}
                  </React.Fragment>
                ))}
                {[...nodes.values()].map(node => (
                  <div className="graph-item" key={node.id} data-node-id={node.id}
                    data-target={wire?.target === node.id && wire.from !== node.id || undefined}
                    data-selected={selected?.id === node.id || connecting === node.id || undefined}
                    data-dragging={dragging?.id === node.id || undefined}
                    data-dim={focusedNode && !neighbors.has(node.id) || undefined}
                    style={{ left: node.x, top: node.y, '--object-x': node.x, '--object-y': node.y }}>
                    <button type="button" className="graph-node" title={node.label} data-item-id={node.id}
                      aria-label={validEntryIds.has(node.entryId) ? `${node.label}, linked archive entry` : undefined}
                      aria-pressed={selected?.id === node.id || connecting === node.id} onClick={event => {
                        if (event.detail === 0) ignoreClick.current = null
                        selectNode(node.id)
                      }} onDoubleClick={() => setRenaming(node.id)}
                      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) reveal(node) }}
                      onPointerDown={event => startDrag(event, node)} onPointerMove={moveDrag}
                      onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} onKeyDown={event => {
                        if (event.key === 'F2') { event.preventDefault(); setRenaming(node.id) }
                        const direction = moves[event.key]
                        if (!direction || connecting !== null) return
                        event.preventDefault()
                        const step = snap ? grid : 12
                        const next = clampNode(node.x + step * direction[0], node.y + step * direction[1], height, snap)
                        updateNode(node.id, next)
                        reveal(next)
                      }}>
                      <Symbol shape={node.shape} /><span>{node.label}</span>
                      {validEntryIds.has(node.entryId) && <svg className="graph-linked-badge" viewBox="0 0 24 24" aria-hidden="true">
                        <path d={linkedGlyph} />
                      </svg>}
                    </button>
                    <button type="button" className="graph-port" aria-label={`Connect from ${node.label}`}
                      title="Drag to another node" onPointerDown={event => startWire(event, node.id)}
                      onPointerMove={moveWire} onPointerUp={endWire} onPointerCancel={endWire}
                      onClick={event => { if (event.detail === 0) setConnecting(node.id) }} />
                  </div>
                ))}
                {[...nodes.values()].map(node => renderLabel('node', node, node))}
              </div>
          </div>
        </div>
        {inspectorOpen && <GraphInspector id={inspectorId} key={`${selection.kind}:${selection.item.id}`}
          selection={selection} nodes={nodes} entries={entries} openEntry={openEntry}
          onQuickCreateEntry={onQuickCreateEntry} save={save} close={closeProperties} />}
      </div>
      {archiveOpen && <ArchivePicker entries={entries} graph={graph} apply={importArchive} close={() => setArchiveOpen(false)} />}
    </div>
  )
}
