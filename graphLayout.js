// Coordinates are card centers, in paper pixels (independent of camera zoom).
export const GRAPH_WIDTH = 960
export const GRAPH_HEIGHT = 640
export const NODE_MARGIN_X = 90
export const NODE_MARGIN_Y = 53
const gapX = 168
const gapY = 82
const componentGap = 32

function connectedGroups(nodes, edges) {
  const adjacency = new Map(nodes.map(({ id }) => [id, new Set()]))
  for (const { from, to } of edges) {
    if (from === to || !adjacency.has(from) || !adjacency.has(to)) continue
    adjacency.get(from).add(to)
    adjacency.get(to).add(from)
  }
  const order = new Map(nodes.map(({ id }, index) => [id, index]))
  const seen = new Set()
  const groups = []
  for (const { id } of nodes) {
    if (seen.has(id)) continue
    const group = [id]
    seen.add(id)
    for (let cursor = 0; cursor < group.length; cursor++) {
      for (const peer of adjacency.get(group[cursor])) {
        if (seen.has(peer)) continue
        seen.add(peer)
        group.push(peer)
      }
    }
    group.sort((a, b) => order.get(a) - order.get(b))
    groups.push(group)
  }
  return { groups, adjacency }
}

function normalize(points) {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const { x, y } of points) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  return {
    points: points.map(({ id, x, y }) => ({ id, x: x - left, y: y - top })),
    width: right - left + gapX, height: bottom - top + gapY,
  }
}

function radial(ids, radius) {
  return ids.map((id, i) => {
    const angle = 2 * Math.PI * i / ids.length
    return { id, x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * .77 }
  })
}

function hasRoom(group, maxWidth) {
  return group.width <= maxWidth && group.points.every(({ x, y }, i, points) => {
    for (let j = 0; j < i; j++) {
      if (Math.abs(points[j].x - x) < gapX - 1 && Math.abs(points[j].y - y) < gapY - 1) return false
    }
    return true
  })
}

function fallback(ids, maxWidth) {
  if (ids.length <= 6) {
    const ring = normalize(radial(ids, Math.max(100, ids.length * 38)))
    if (hasRoom(ring, maxWidth)) return ring
  }
  const columns = Math.min(Math.floor(maxWidth / gapX), Math.ceil(Math.sqrt(ids.length * gapY / gapX)))
  return normalize(ids.map((id, i) => {
    const row = Math.floor(i / columns)
    const column = i % columns
    return { id, x: (row % 2 ? columns - 1 - column : column) * gapX, y: row * gapY }
  }))
}

function arrange(ids, adjacency, maxWidth) {
  if (ids.length < 2) return normalize([{ id: ids[0], x: 0, y: 0 }])
  // Bound the quadratic solver's cost for large imports; the fallback still preserves all nodes.
  if (ids.length > 72) return fallback(ids, maxWidth)
  const points = radial(ids, Math.max(100, Math.sqrt(ids.length) * 62))
  const links = points.flatMap((point, i) => points.slice(i + 1)
    .filter(peer => adjacency.get(point.id).has(peer.id)).map(peer => [point, peer]))
  for (let step = 0; step < 72; step++) {
    for (const point of points) {
      point.dx = -.012 * point.x
      point.dy = -.012 * point.y
    }
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j]
        const x = b.x - a.x || .001
        const y = b.y - a.y
        const distance = Math.hypot(x, y)
        const repel = Math.min(42, 48000 / (distance * distance))
        a.dx -= x / distance * repel
        a.dy -= y / distance * repel
        b.dx += x / distance * repel
        b.dy += y / distance * repel
        // Give the rectangular cards more side-to-side clearance than top-to-bottom.
        const overlapX = gapX + 4 - Math.abs(x)
        const overlapY = gapY + 4 - Math.abs(y)
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX <= overlapY) {
            a.dx -= Math.sign(x) * overlapX * .46
            b.dx += Math.sign(x) * overlapX * .46
          } else {
            const push = (Math.sign(y) || 1) * overlapY * .46
            a.dy -= push
            b.dy += push
          }
        }
      }
    }
    for (const [a, b] of links) {
      const x = b.x - a.x
      const y = b.y - a.y
      const distance = Math.hypot(x, y) || 1
      const spring = (distance - 164) * .052 / distance
      a.dx += x * spring
      a.dy += y * spring
      b.dx -= x * spring
      b.dy -= y * spring
    }
    const limit = 36 * (1 - step / 72) + 2
    for (const point of points) {
      point.x += Math.max(-limit, Math.min(limit, point.dx))
      point.y += Math.max(-limit, Math.min(limit, point.dy))
    }
  }
  const result = normalize(points)
  return hasRoom(result, maxWidth) ? result : fallback(ids, maxWidth)
}

/**
 * Lay out components in shelves, expanding downward if necessary. Inputs and
 * node order are preserved; returned width/height enclose every card.
 */
export function layoutGraph({ nodes, edges }, options = {}) {
  const width = Math.max(2 * NODE_MARGIN_X, options.width ?? GRAPH_WIDTH)
  const minHeight = Math.max(2 * NODE_MARGIN_Y, options.height ?? GRAPH_HEIGHT)
  const maxWidth = width - 2 * NODE_MARGIN_X + gapX
  const { groups, adjacency } = connectedGroups(nodes, edges)
  const chunks = groups.map(ids => arrange(ids, adjacency, maxWidth))
    .sort((a, b) => b.height - a.height || b.width - a.width)
  let left = 0
  let top = 0
  let shelfHeight = 0
  const positions = new Map()
  for (const chunk of chunks) {
    if (left && left + chunk.width > maxWidth) {
      left = 0
      top += shelfHeight + componentGap
      shelfHeight = 0
    }
    for (const { id, x, y } of chunk.points) {
      positions.set(id, { x: Math.round(NODE_MARGIN_X + left + x), y: Math.round(NODE_MARGIN_Y + top + y) })
    }
    left += chunk.width + componentGap
    shelfHeight = Math.max(shelfHeight, chunk.height)
  }
  const height = Math.max(minHeight, Math.ceil(2 * NODE_MARGIN_Y + top + shelfHeight - gapY))
  return { nodes: nodes.map(node => ({ ...node, ...positions.get(node.id) })), width, height }
}
