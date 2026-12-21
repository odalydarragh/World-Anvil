import assert from 'node:assert/strict'
import test from 'node:test'
import { GRAPH_HEIGHT, GRAPH_WIDTH, layoutGraph } from '../graphLayout.js'
import { createSampleWorld } from '../sampleWorld.js'

const makeNodes = count => Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `Node ${i}`, x: 90, y: 80 }))
const edge = (a, b) => ({ from: `n${a}`, to: `n${b}` })

function assertFits({ nodes, width, height }) {
  for (const [i, node] of nodes.entries()) {
    assert.ok(node.x >= 90 && node.x <= width - 90, `horizontal bounds: ${node.id}`)
    assert.ok(node.y >= 53 && node.y <= height - 53, `vertical bounds: ${node.id}`)
    for (const other of nodes.slice(0, i)) {
      assert.ok(Math.abs(other.x - node.x) >= 180 || Math.abs(other.y - node.y) >= 95,
        `${other.id} touches ${node.id}`)
    }
  }
}

test('gives every Glass-Tide Reach card breathing room within the original board', () => {
  const { graph } = createSampleWorld()
  assert.equal(graph.nodes.length, 8)
  const result = layoutGraph(graph)
  assert.equal(result.width, GRAPH_WIDTH)
  assert.equal(result.height, GRAPH_HEIGHT)
  assertFits(result)
})

test('lays out coincident nodes deterministically without mutating graph data', () => {
  const graph = { nodes: makeNodes(10), edges: Array.from({ length: 9 }, (_, i) => edge(i, i + 1)) }
  const before = structuredClone(graph)
  const first = layoutGraph(graph)
  assert.deepEqual(layoutGraph(graph), first)
  assert.deepEqual(graph, before)
  assert.deepEqual(first.nodes.map(({ id, label }) => ({ id, label })), before.nodes.map(({ id, label }) => ({ id, label })))
  assertFits(first)
})

test('packs connected groups together and ignores dangling and duplicate edges', () => {
  const graph = { nodes: makeNodes(7), edges: [edge(0, 3), edge(3, 5), edge(1, 4), edge(2, 6)] }
  const result = layoutGraph(graph)
  assert.deepEqual(layoutGraph({ ...graph, edges: [...graph.edges, edge(0, 10), edge(3, 0), edge(2, 2)] }), result)
  assertFits(result)
  const distance = (a, b) => Math.hypot(result.nodes[a].x - result.nodes[b].x, result.nodes[a].y - result.nodes[b].y)
  assert.ok(distance(1, 4) <= 250)
  assert.ok(distance(2, 6) <= 250)
})

test('uses a compact fallback and grows the board for a large dense component', () => {
  const nodes = makeNodes(140)
  const edges = nodes.flatMap((_, a) => nodes.slice(a + 1).map((_, b) => edge(a, a + b + 1)))
  const result = layoutGraph({ nodes, edges }, { width: 540, height: 330 })
  assert.equal(result.width, 540)
  // The available center-to-center width fits two cards at 205px spacing.
  assert.ok(result.height > 330 && result.height <= 106 + 69 * 115)
  assertFits(result)
})

test('handles empty graphs and narrow boards', () => {
  assert.deepEqual(layoutGraph({ nodes: [], edges: [] }), { nodes: [], width: 960, height: 640 })
  assertFits(layoutGraph({ nodes: makeNodes(4), edges: [edge(0, 1)] }, { width: 240, height: 200 }))
})
