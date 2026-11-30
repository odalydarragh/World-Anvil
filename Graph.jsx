import React, { useEffect, useRef, useState } from 'react'
import './graph.css'

const board = { width: 960, height: 640 }
const emptyGraph = { nodes: [], edges: [] }
const symbols = {
  person: ['Person', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a8 8 0 0 1 16 0v2Z'],
  book: ['Book', 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14'],
  weapon: ['Weapon', 'm8 16 9-12 4-1-1 4-12 9Zm-3-2 5 5m-3-2-4 4'],
  heart: ['Heart', 'M12 20 4.5 13a4.8 4.8 0 1 1 7.5-6 4.8 4.8 0 1 1 7.5 6Z'],
  place: ['Place', 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  note: ['Note', 'M5 3h10l4 4v14H5Zm10 0v5h4M8 12h8m-8 4h8'],
}
const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const shapeDragType = 'application/x-archive-shape'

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
      <path d={symbols[shape][1]} />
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

function clampNode(x, y, height) {
  return {
    x: Math.max(90, Math.min(board.width - 90, x)),
    y: Math.max(53, Math.min(height - 53, y)),
  }
}

function connectionPath(source, target, offset, label, height) {
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy) || 1
  const center = { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }
  const halfWidth = Math.min(88, 14 + label.length * 4)
  const candidates = [offset, -offset, offset * 1.5, -offset * 1.5, offset * 2, -offset * 2].map(distance => ({
    x: center.x - dy / length * distance / 2,
    y: center.y + dx / length * distance / 2,
  }))
  const labelPoint = candidates.find(({ x, y }) =>
    x >= halfWidth && x <= board.width - halfWidth && y >= 24 && y <= height - 24 &&
    [source, target].every(node => Math.abs(x - node.x) > 78 + halfWidth || Math.abs(y - node.y) > 56)
  ) ?? candidates[0]
  const middle = { x: 2 * labelPoint.x - center.x, y: 2 * labelPoint.y - center.y }
  function endpoint(node, fallback) {
    const x = middle.x - node.x || fallback.x - node.x
    const y = middle.y - node.y || fallback.y - node.y
    const inset = Math.min(.8, 1 / Math.max(Math.abs(x) / 75, Math.abs(y) / 31))
    return `${node.x + x * inset},${node.y + y * inset}`
  }
  return {
    path: `M${endpoint(source, target)} Q${middle.x},${middle.y} ${endpoint(target, source)}`,
    x: Math.max(halfWidth, Math.min(board.width - halfWidth, labelPoint.x)),
    y: Math.max(24, Math.min(height - 24, labelPoint.y)),
  }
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
      {entry && <button type="button" className="textbtn" onClick={() => openEntry(entry.id)}>Open {entry.name}</button>}
      {url && <a href={url} target="_blank" rel="noopener noreferrer">Open web link</a>}
    </div>
  )
}

function GraphInspector({ selection, nodes, entries, openEntry, save, close }) {
  const { item, kind } = selection
  const isNode = kind === 'node'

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
    save({ entryId: fields.get('entry'), url, ...(isNode && { shape: fields.get('shape') }) })
  }

  return (
    <form className="graph-inspector" onSubmit={submit}>
      <div className="graph-inspector-heading">
        <h2>{isNode ? 'Node properties' : 'Connection properties'}</h2>
        <GraphTool icon="close" label="Close properties" onClick={close} />
      </div>
      {!isNode && <p>{nodes.get(item.from)?.label} → {nodes.get(item.to)?.label}</p>}
      {isNode && <label>Shape<select name="shape" defaultValue={item.shape}>
        {Object.entries(symbols).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
      <label>Archive entry<select name="entry" defaultValue={item.entryId}>
        <option value="">None</option>
        {entries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select></label>
      <label>Web link<input type="url" name="url" defaultValue={item.url} placeholder="https://"
        onInput={event => event.currentTarget.setCustomValidity('')} /></label>
      <button className="btn primary">Apply properties</button>
      <GraphLink item={item} entries={entries} openEntry={openEntry} />
    </form>
  )
}

export default function Graph({ graph = emptyGraph, entries, openEntry, update: updateGraph }) {
  const [selected, setSelected] = useState(null)
  const [connecting, setConnecting] = useState(null)
  const [placing, setPlacing] = useState(null)
  const [hand, setHand] = useState(false)
  const [renaming, setRenaming] = useState(null)
  const [properties, setProperties] = useState(false)
  const [wire, setWire] = useState(null)
  const [panning, setPanning] = useState(false)
  const [zoom, setZoom] = useState(null)
  const [size, setSize] = useState(board)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(null)
  const drag = useRef(null)
  const wireDrag = useRef(null)
  const pan = useRef(null)
  const suppressClick = useRef(false)
  const boardRef = useRef(null)
  const ignoreClick = useRef(null)
  const viewport = useRef(null)
  const history = useRef({ undo: [], redo: [] })
  const scale = zoom ?? Math.min(1, Math.max(.78, size.width / board.width))
  const nodes = new Map(graph.nodes.map(node => [node.id, node.id === dragging?.id ? { ...node, ...dragging } : node]))
  const height = graph.nodes.reduce((maximum, node) => Math.max(maximum, node.y + 90), board.height)
  const constrain = (position, magnification = scale) => ({
    x: Math.min(0, Math.max(size.width - board.width * magnification, position.x)),
    y: Math.min(0, Math.max(size.height - height * magnification, position.y)),
  })
  const camera = constrain(offset)
  const inspected = selected?.kind === 'node' ? nodes.get(selected.id) : graph.edges.find(edge => edge.id === selected?.id)
  const selection = inspected && { kind: selected.kind, item: inspected }

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setSize({ width: contentRect.width, height: contentRect.height }))
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])

  function update(change) {
    updateGraph(previous => {
      history.current.undo = [...history.current.undo.slice(-39), previous]
      history.current.redo = []
      return change(previous)
    })
  }

  function replay(direction) {
    const next = history.current[direction].pop()
    if (!next) return
    const reverse = direction === 'undo' ? 'redo' : 'undo'
    history.current[reverse].push(graph)
    setSelected(null)
    setRenaming(null)
    cancelTool()
    updateGraph(() => next)
  }

  function point(event) {
    const rect = boardRef.current.getBoundingClientRect()
    return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale }
  }

  function addNode(shape, at) {
    const slots = Array.from({ length: (Math.ceil(height / 101) + 1) * 5 },
      (_, i) => ({ x: 98 + (i % 5) * 188, y: 92 + Math.floor(i / 5) * 101 }))
    const position = at ? clampNode(at.x, at.y, height) : slots.find(slot => graph.nodes.every(node =>
      Math.abs(node.x - slot.x) >= 165 || Math.abs(node.y - slot.y) >= 82))
    const node = { id: crypto.randomUUID(), label: symbols[shape][0], shape, ...position, entryId: '', url: '' }
    update(previous => ({ ...previous, nodes: [...previous.nodes, node] }))
    setSelected({ kind: 'node', id: node.id })
    setRenaming(node.id)
    setPlacing(null)
    setConnecting(null)
    if (!at) setOffset(constrain({
      x: size.width / 2 - position.x * scale,
      y: size.height / 2 - position.y * scale,
    }))
  }

  function connect(from, to) {
    if (!from || !to || from === to) return
    const edge = { id: crypto.randomUUID(), from, to, label: 'Connection', entryId: '', url: '' }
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
    if (event.button !== 0) return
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
    const blankPress = event.button === 0 && !placing && !connecting &&
      !event.target.closest('button, input') && (hand || event.pointerType !== 'touch')
    if (!middleButton && !blankPress) return
    if (middleButton) event.preventDefault()
    pan.current = { x: event.clientX, y: event.clientY, camera, pointerId: event.pointerId }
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
    setOffset(constrain({ x: gesture.camera.x + dx, y: gesture.camera.y + dy }))
  }

  function endPan() {
    suppressClick.current = Boolean(pan.current?.active)
    pan.current = null
    setPanning(false)
  }

  function magnify(next) {
    const center = { x: size.width / 2, y: size.height / 2 }
    const ratio = next / scale
    setZoom(next)
    setOffset(constrain({
      x: center.x - (center.x - camera.x) * ratio,
      y: center.y - (center.y - camera.y) * ratio,
    }, next))
  }

  function reveal(position) {
    const x = position.x * scale + camera.x
    const y = position.y * scale + camera.y
    const margin = { x: Math.min(size.width / 2, 96 * scale), y: Math.min(size.height / 2, 52 * scale) }
    const dx = Math.max(margin.x - x, 0) - Math.max(x - (size.width - margin.x), 0)
    const dy = Math.max(margin.y - y, 0) - Math.max(y - (size.height - margin.y), 0)
    if (dx || dy) setOffset(constrain({ x: camera.x + dx, y: camera.y + dy }))
  }

  function updateNode(id, position) {
    update(previous => ({ ...previous, nodes: previous.nodes.map(node => node.id === id ? { ...node, ...position } : node) }))
  }

  function startDrag(event, node) {
    if (connecting !== null || hand || event.button !== 0) return
    ignoreClick.current = null
    drag.current = { id: node.id, x: node.x, y: node.y, startX: event.clientX, startY: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event) {
    const current = drag.current
    if (!current) return
    const dx = (event.clientX - current.startX) / scale
    const dy = (event.clientY - current.startY) / scale
    if (!current.position && Math.hypot(dx, dy) < 4) return
    current.position = clampNode(current.x + dx, current.y + dy, height)
    setDragging({ id: current.id, ...current.position })
  }

  function endDrag(event) {
    const current = drag.current
    if (!current) return
    drag.current = null
    setDragging(null)
    if (event.type === 'pointercancel') return
    if (current.position) {
      updateNode(current.id, current.position)
      ignoreClick.current = current.id
    }
  }

  function save(changes, target = selected) {
    const list = target.kind === 'node' ? 'nodes' : 'edges'
    update(previous => ({ ...previous, [list]: previous[list].map(item =>
      item.id === target.id ? { ...item, ...changes } : item) }))
  }

  function renderLabel(kind, item, position) {
    function focusItem() {
      requestAnimationFrame(() => {
        boardRef.current?.querySelector(`[data-item-id="${CSS.escape(item.id)}"]`)?.focus({ preventScroll: true })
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
    const { id, kind } = selected
    const isNode = kind === 'node'
    const hasConnections = graph.edges.some(edge => edge.from === id || edge.to === id)
    if (isNode && hasConnections && !window.confirm('Delete this node and its connections?')) return
    update(previous => ({
      nodes: isNode ? previous.nodes.filter(node => node.id !== id) : previous.nodes,
      edges: previous.edges.filter(edge => isNode ? edge.from !== id && edge.to !== id : edge.id !== id),
    }))
    setSelected(null)
    setConnecting(null)
  }

  const peerCounts = new Map()
  const edges = graph.edges.flatMap(edge => {
    const source = nodes.get(edge.from)
    const target = nodes.get(edge.to)
    if (!source || !target) return []
    const key = [source.id, target.id].sort().join(':')
    const slot = peerCounts.get(key) ?? 0
    peerCounts.set(key, slot + 1)
    const offset = (88 + Math.floor(slot / 2) * 72) * (slot % 2 ? -1 : 1) * (source.id < target.id ? 1 : -1)
    return [{ edge, ...connectionPath(source, target, offset, edge.label, height) }]
  })

  function cancelTool() {
    setPlacing(null)
    setConnecting(null)
    setHand(false)
  }

  const hint = placing ? `Click the canvas to place a ${symbols[placing][0].toLowerCase()}.`
    : connecting ? `Select a destination for ${nodes.get(connecting)?.label}.`
      : hand ? 'Drag the canvas to pan.' : ''

  return (
    <div className="graph-page" onKeyDown={event => {
      if (event.key === 'Escape') cancelTool()
      const key = event.key.toLowerCase()
      if ((!event.ctrlKey && !event.metaKey) || !['z', 'y'].includes(key) ||
        event.target.closest('input, select, textarea')) return
      event.preventDefault()
      replay(key === 'y' || event.shiftKey ? 'redo' : 'undo')
    }}>
      <header className="graph-header">
        <h1>Graph</h1>
        <div className="graph-tools">
          <div className="graph-tool-group" role="group" aria-label="Canvas tools">
            <GraphTool icon="select" label="Select" aria-pressed={!hand && !placing && !connecting} onClick={cancelTool} />
            <GraphTool icon="pan" label="Pan" aria-pressed={hand} onClick={() => {
              cancelTool()
              setHand(!hand)
            }} />
          </div>
          <div className="graph-tool-group" role="group" aria-label="Edit history">
            <GraphTool icon="undo" label="Undo" disabled={!history.current.undo.length} onClick={() => replay('undo')} />
            <GraphTool icon="redo" label="Redo" disabled={!history.current.redo.length} onClick={() => replay('redo')} />
          </div>
        </div>
        <div className="graph-tool-group graph-zoom" aria-label="Canvas zoom" role="group">
          <GraphTool icon="minus" label="Zoom out" disabled={scale <= .3} onClick={() => magnify(Math.max(.3, scale - .15))} />
          <GraphTool label="Reset view" className="graph-zoom-value" onClick={() => { setZoom(null); setOffset({ x: 0, y: 0 }) }}>
            {Math.round(scale * 100)}%
          </GraphTool>
          <GraphTool icon="plus" label="Zoom in" disabled={scale >= 1.8} onClick={() => magnify(Math.min(1.8, scale + .15))} />
        </div>
      </header>
      <div className="graph-layout">
        <aside className="graph-palette" aria-label="Shapes">
          <h2>Shapes</h2>
          {Object.entries(symbols).map(([id, [label]]) => (
            <button key={id} type="button" className="btn" draggable
              aria-pressed={placing === id} title={`Drag or place a ${label.toLowerCase()}`}
              onDragStart={event => {
                cancelTool()
                event.dataTransfer.setData(shapeDragType, id)
                event.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={event => {
                cancelTool()
                if (event.detail === 0) addNode(id)
                else setPlacing(placing === id ? null : id)
              }}>
              <Symbol shape={id} /><span>{label}</span>
            </button>
          ))}
        </aside>
        <div className="graph-desk">
          <img className="graph-scene" src={`${import.meta.env.BASE_URL}archive-desk.webp`}
            width="1500" height="1000" alt="" draggable={false} />
          <div className="graph-canvas" ref={viewport} tabIndex={0} role="region" aria-label="Graph canvas"
            data-tool={hand ? 'pan' : placing ? 'place' : connecting ? 'connect' : undefined}
            data-panning={panning || undefined} onPointerDown={startPan} onPointerMove={movePan}
            onPointerUp={endPan} onPointerCancel={endPan} onPointerLeave={event => {
              if (pan.current && !event.currentTarget.hasPointerCapture(event.pointerId)) endPan()
            }}
            onClick={event => {
              if (suppressClick.current) return
              if (event.target.closest('button, input') || hand) return
              if (placing) addNode(placing, point(event))
              else { setSelected(null); setConnecting(null) }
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
              <p>Drag in a shape, or select one and tap the canvas.</p></div>}
              <div className="graph-board" ref={boardRef} style={{ width: board.width, height,
                transform: `translate(${camera.x}px, ${camera.y}px) scale(${scale})`,
                '--camera-x': camera.x, '--camera-y': camera.y, '--graph-scale': scale,
                '--paper-width': size.width, '--paper-height': size.height }}>
                <svg className="graph-lines" width={board.width} height={height} aria-hidden="true">
                  <defs><marker id="graph-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                    <path d="M0 0 8 4 0 8Z" />
                  </marker></defs>
                  {edges.map(({ edge, path }) => <path key={edge.id} d={path} markerEnd="url(#graph-arrow)"
                    className={selected?.id === edge.id ? 'active' : undefined} />)}
                  {wire && <path className="graph-wire" d={`M${nodes.get(wire.from).x + 72},${nodes.get(wire.from).y} L${wire.x},${wire.y}`} />}
                </svg>
                {edges.map(({ edge, x, y }) => (
                  <React.Fragment key={edge.id}>
                    <button type="button" className="graph-edge" data-item-id={edge.id}
                      style={{ left: x, top: y, '--object-x': x, '--object-y': y }} title={edge.label}
                      aria-label={`${edge.label}: ${nodes.get(edge.from).label} to ${nodes.get(edge.to).label}`}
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
                    style={{ left: node.x, top: node.y, '--object-x': node.x, '--object-y': node.y }}>
                    <button type="button" className="graph-node" title={node.label} data-item-id={node.id}
                      aria-pressed={selected?.id === node.id || connecting === node.id} onClick={event => {
                        if (event.detail === 0) ignoreClick.current = null
                        selectNode(node.id)
                      }} onDoubleClick={() => setRenaming(node.id)}
                      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) reveal(node) }}
                      onPointerDown={event => startDrag(event, node)} onPointerMove={moveDrag}
                      onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={event => {
                        if (event.key === 'F2') { event.preventDefault(); setRenaming(node.id) }
                        const direction = moves[event.key]
                        if (!direction || connecting !== null) return
                        event.preventDefault()
                        const next = clampNode(node.x + 12 * direction[0], node.y + 12 * direction[1], height)
                        updateNode(node.id, next)
                        reveal(next)
                      }}>
                      <Symbol shape={node.shape} /><span>{node.label}</span>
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
        {selection && properties && <GraphInspector key={selection.item.id} selection={selection} nodes={nodes}
          entries={entries} openEntry={openEntry} save={save} close={() => setProperties(false)} />}
      </div>
      <footer className="graph-context">
        <p role="status">{hint}</p>
        {selection && <div className="graph-tool-group graph-selection-tools" role="group" aria-label="Selected item tools">
          <GraphTool icon="rename" label="Rename" onClick={() => setRenaming(selected.id)}>Rename</GraphTool>
          <GraphTool icon="properties" label="Properties" aria-expanded={properties}
            onClick={() => setProperties(!properties)}>Properties</GraphTool>
          <GraphTool icon="delete" label={selected.kind === 'node' ? 'Delete node' : 'Delete connection'}
            className="graph-delete" onClick={remove} />
        </div>}
      </footer>
    </div>
  )
}
