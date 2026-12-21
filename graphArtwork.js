import { GRAPH_WIDTH, NODE_HEIGHT, NODE_WIDTH } from './graphLayout.js'

export const symbols = {
  person: ['Person', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a8 8 0 0 1 16 0v2Z'],
  book: ['Book', 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14'],
  weapon: ['Weapon', 'm8 16 9-12 4-1-1 4-12 9Zm-3-2 5 5m-3-2-4 4'],
  heart: ['Heart', 'M12 20 4.5 13a4.8 4.8 0 1 1 7.5-6 4.8 4.8 0 1 1 7.5 6Z'],
  place: ['Place', 'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  note: ['Note', 'M5 3h10l4 4v14H5Zm10 0v5h4M8 12h8m-8 4h8'],
  faction: ['Faction', 'M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6Zm0 4v9m-4-5h8'],
  event: ['Event', 'M4 6h16v15H4ZM4 10h16M8 3v6m8-6v6m-7 6 2 2 4-4'],
}
export const linkedGlyph = 'M10 8l2-2a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0m5 2-2 2a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0'
export const arrowPath = 'M0 0 8 4 0 8Z'
export const edgeInk = '#725436'
export const selectedInk = '#28443b'
const edgeLabelWidth = label => Math.max(44, Math.min(175, 20 + label.length * 7.2))
const clip = (value, min, max) => Math.min(max, Math.max(min, value))
const labelHalfHeight = 24
const bends = [1, -1, 1.5, -1.5, 2, -2, .5, -.5, 0, 3, -3]
const nudges = [0, -.2, .2, -.36, .36]

// Keep label placement local even when a graph has hundreds of connections.
function collisionIndex() {
  const cells = new Map()
  function* keys({ x, y, w, h }) {
    for (let row = Math.floor((y - h) / 128); row <= Math.floor((y + h) / 128); row++) {
      for (let column = Math.floor((x - w) / 128); column <= Math.floor((x + w) / 128); column++) {
        yield `${row}:${column}`
      }
    }
  }
  return {
    add(box) {
      for (const key of keys(box)) {
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(box)
      }
    },
    overlaps(box) {
      for (const key of keys(box)) {
        if (cells.get(key)?.some(other => Math.abs(box.x - other.x) < box.w + other.w &&
          Math.abs(box.y - other.y) < box.h + other.h)) return true
      }
      return false
    },
  }
}

export function edgeAppearance(edge) {
  return {
    dashed: edge.style === 'dashed',
    arrowStart: edge.direction === 'bidirectional',
    arrowEnd: edge.direction !== 'undirected',
  }
}

export function drawEdges(edges, nodes, height) {
  const peerCounts = new Map()
  if (!edges.length) return []
  const cards = collisionIndex()
  const labels = collisionIndex()
  for (const { x, y } of nodes.values()) cards.add({ x, y, w: NODE_WIDTH / 2 + 4, h: NODE_HEIGHT / 2 + 4 })
  return edges.flatMap(edge => {
    const source = nodes.get(edge.from)
    const target = nodes.get(edge.to)
    if (!source || !target || source === target) return []
    const key = JSON.stringify([source.id, target.id].sort())
    const slot = peerCounts.get(key) ?? 0
    peerCounts.set(key, slot + 1)
    const dx = target.x - source.x
    const dy = target.y - source.y
    const length = Math.hypot(dx, dy)
    const center = { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 }
    const halfWidth = edgeLabelWidth(edge.label) / 2
    const bend = (88 + Math.floor(slot / 2) * 92) * (slot % 2 ? -1 : 1) * (source.id < target.id ? 1 : -1)
    const candidate = (factor, nudge = 0) => ({
      x: center.x - (length ? dy / length : 0) * bend * factor / 2 + dx * nudge,
      y: center.y + (length ? dx / length : -1) * bend * factor / 2 + dy * nudge,
      w: halfWidth + 4, h: labelHalfHeight + 2,
    })
    let label
    let clearOfCards
    search: for (const nudge of nudges) {
      for (const factor of bends) {
        const box = candidate(factor, nudge)
        if (box.x < box.w || box.x > GRAPH_WIDTH - box.w || box.y < box.h || box.y > height - box.h ||
          cards.overlaps(box)) continue
        clearOfCards ??= box
        if (!labels.overlaps(box)) {
          label = box
          break search
        }
      }
    }
    label ??= clearOfCards ?? candidate(1)
    label.x = clip(label.x, halfWidth, GRAPH_WIDTH - halfWidth)
    label.y = clip(label.y, labelHalfHeight, height - labelHalfHeight)
    labels.add(label)
    const control = { x: 2 * label.x - center.x, y: 2 * label.y - center.y }
    function endpoint(node, opposite, side) {
      const x = control.x - node.x || opposite.x - node.x || (length ? 0 : side * NODE_WIDTH / 2)
      const y = control.y - node.y || opposite.y - node.y
      const inset = Math.min(.9, 1 / Math.max(Math.abs(x) / (NODE_WIDTH / 2 + 5), Math.abs(y) / (NODE_HEIGHT / 2 + 5)))
      return `${node.x + x * inset},${node.y + y * inset}`
    }
    return [{
      edge, ...edgeAppearance(edge), control, halfWidth,
      path: `M${endpoint(source, target, -1)} Q${control.x},${control.y} ${endpoint(target, source, 1)}`,
      x: label.x, y: label.y,
    }]
  })
}

export function graphBounds(nodes, edges = []) {
  if (!nodes.length) return null
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  function include(x, y, marginX, marginY) {
    bounds.left = Math.min(bounds.left, x - marginX)
    bounds.top = Math.min(bounds.top, y - marginY)
    bounds.right = Math.max(bounds.right, x + marginX)
    bounds.bottom = Math.max(bounds.bottom, y + marginY)
  }
  for (const { x, y } of nodes) include(x, y, NODE_WIDTH / 2 + 18, NODE_HEIGHT / 2 + 14)
  for (const { x, y, halfWidth, control } of edges) {
    include(x, y, halfWidth + 8, 29)
    include(control.x, control.y, 2, 2)
  }
  return bounds
}

const xml = value => String(value)
  .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\uFFFD')
  .replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char])
const shorten = (value, max) => {
  const characters = [...value]
  return characters.length <= max ? value : `${characters.slice(0, max - 1).join('')}…`
}

export function graphSvg(graph) {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]))
  const height = graph.nodes.reduce((maximum, node) => Math.max(maximum, node.y + 90), 640)
  const edges = drawEdges(graph.edges, nodes, height)
  const { left, top, right, bottom } = graphBounds(graph.nodes, edges) ?? { left: 0, top: 0, right: 320, bottom: 200 }
  const pad = 30
  const width = Math.ceil(right - left + 2 * pad)
  const paperHeight = Math.ceil(bottom - top + 2 * pad)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${paperHeight}" viewBox="${left - pad} ${top - pad} ${width} ${paperHeight}" role="img" aria-labelledby="graph-title">
  <title id="graph-title">World Archive knowledge graph</title>
  <defs>
    <linearGradient id="vellum" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#f8e9c9"/><stop offset="1" stop-color="#e7cda5"/></linearGradient>
    <filter id="shadow" x="-25%" y="-50%" width="150%" height="220%"><feDropShadow dx="-3" dy="4" stdDeviation="3" flood-color="#4a2e19" flood-opacity=".28"/></filter>
    <marker id="arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path fill="${edgeInk}" d="${arrowPath}"/></marker>
  </defs>
  <rect x="${left - pad}" y="${top - pad}" width="${width}" height="${paperHeight}" fill="url(#vellum)"/>
  <rect x="${left - pad + 8}" y="${top - pad + 8}" width="${width - 16}" height="${paperHeight - 16}" rx="7" fill="none" stroke="#b6956d"/>
  <g fill="none" stroke="${edgeInk}" stroke-width="2">${edges.map(({ path, dashed, arrowStart, arrowEnd }) =>
    `<path d="${path}"${dashed ? ' stroke-dasharray="7 5"' : ''}${arrowStart ? ' marker-start="url(#arrow)"' : ''}${arrowEnd ? ' marker-end="url(#arrow)"' : ''}/>`).join('')}</g>
  <g font-family="Georgia, serif" fill="#35261b">${edges.map(({ edge, x, y, halfWidth }, i) => `
    <g transform="translate(${x} ${y})"><title>${xml(edge.label)}</title><rect x="${-halfWidth}" y="-18" width="${halfWidth * 2}" height="36" rx="3" fill="#fbebcf" stroke="#896845" filter="url(#shadow)"/>
      <clipPath id="edge-label-${i}"><rect x="${8 - halfWidth}" y="-18" width="${halfWidth * 2 - 16}" height="36"/></clipPath>
      <text y="4.5" text-anchor="middle" font-size="13" clip-path="url(#edge-label-${i})">${xml(shorten(edge.label, 25))}</text></g>`).join('')}
  ${graph.nodes.map((node, i) => `
    <g transform="translate(${node.x} ${node.y})"><title>${xml(node.label)}</title><rect x="${-NODE_WIDTH / 2}" y="${-NODE_HEIGHT / 2}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="3" fill="#fbebcf" stroke="#896845" filter="url(#shadow)"/>
      <path d="${(symbols[node.shape] ?? symbols.note)[1]}" transform="translate(-60 -10) scale(.85)" fill="none" stroke="${selectedInk}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>
      ${node.entryId ? `<path d="${linkedGlyph}" transform="translate(53 -25) scale(.6)" fill="none" stroke="${selectedInk}" stroke-width="1.8"/>` : ''}
      <clipPath id="node-label-${i}"><rect x="-32" y="-20" width="96" height="42"/></clipPath>
      <text x="-32" y="5" font-size="14" clip-path="url(#node-label-${i})">${xml(shorten(node.label, 15))}</text></g>`).join('')}
  </g>
</svg>`
}
