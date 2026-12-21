import assert from 'node:assert/strict'
import test from 'node:test'
import { syncArchive } from '../graphArchive.js'
import { graphSvg } from '../graphArtwork.js'

test('imports missing archive entries and adds relations and mentions exactly once', () => {
  const entries = [
    { id: 'a', name: 'Arda', type: 'People', description: '@East Gate and @The Council',
      relations: [{ target: 'Gate', kind: 'Guards' }, { target: 'Gate', kind: 'Guards' }] },
    { id: 'b', name: 'East Gate', type: 'Places and landscape', aliases: ['Gate'] },
    { id: 'c', name: 'The Council', type: 'Factions', notes: '@Arda', profile: { enemies: ['@East Gate'] } },
    { id: 'd', name: 'Draft', type: 'Other lore' },
  ]
  const original = { nodes: [{ id: 'manual', entryId: 'b', label: 'My gate', x: 96, y: 76 }], edges: [] }
  const graph = syncArchive(original, entries, ['a', 'b', 'c'], (() => {
    let id = 0
    return () => `new${id++}`
  })())
  assert.deepEqual(graph.nodes.map(({ entryId }) => entryId), ['b', 'a', 'c'])
  assert.deepEqual(graph.nodes.slice(1).map(({ shape }) => shape), ['person', 'faction'])
  assert.equal(graph.nodes[0], original.nodes[0])
  assert.notEqual(graph.nodes[0].x, graph.nodes[1].x)
  assert.deepEqual(graph.edges.map(({ from, to, label, style }) => [from, to, label, style]), [
    ['new0', 'manual', 'Guards', 'solid'],
    ['new0', 'new1', 'Mentions', 'dashed'],
    ['new1', 'manual', 'Mentions', 'dashed'],
  ])
  assert.equal(graph.edges[1].direction, 'bidirectional')
  assert.strictEqual(syncArchive(graph, entries, ['a', 'b', 'c']), graph)
  const edited = { ...graph, edges: [{ ...graph.edges[0], label: 'My relationship' }, ...graph.edges.slice(1)] }
  assert.strictEqual(syncArchive(edited, entries, []), edited)
})

test('standalone SVG safely writes card labels and edge appearances', () => {
  const nodes = [
    { id: 'a', shape: 'book', label: 'A & <B>', x: 100, y: 80, entryId: 'entry' },
    { id: 'b', shape: 'note', label: 'End', x: 390, y: 80 },
    { id: 'c', shape: 'note', label: 'Elsewhere', x: 680, y: 80 },
  ]
  const svg = graphSvg({ nodes, edges: [
    { id: 'i', from: 'a', to: 'b', label: 'Link <1>', direction: 'bidirectional', style: 'dashed' },
    { id: 'j', from: 'b', to: 'c', label: 'No arrows', direction: 'undirected' },
  ] })
  assert.match(svg, /<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
  assert.match(svg, /A &amp; &lt;B&gt;/)
  assert.match(svg, /Link &lt;1&gt;/)
  assert.match(svg, /stroke-dasharray="7 5" marker-start="url\(#arrow\)" marker-end="url\(#arrow\)"/)
  assert.equal(svg.match(/marker-end=/g)?.length, 1)
  assert.doesNotMatch(svg, /<B>/)
})
