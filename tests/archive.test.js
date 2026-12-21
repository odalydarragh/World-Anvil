import test from 'node:test'
import assert from 'node:assert/strict'
import * as core from '../archive.js'
import { types } from '../data.js'

const port = { id: 'p', name: 'Érin', aliases: ['Érin Bay', 'Haven', 'R.+'] }
const bay = { id: 'b', name: 'Haven', aliases: ['港'] }
const pin = { id: 'p', x: 10, y: 25 }
const legacy = { entries: [port, bay], map: 'data:image/png;base64,AAAA', pins: [pin] }

test('mentions prefer names to aliases and the longest complete Unicode match', () => {
  const mentions = core.makeMentions([port, bay])
  assert.deepEqual(mentions.matches('@Érin Bay, @haven @ÉRIN @港 @R.+'), [
    { index: 0, text: '@Érin Bay', entry: port, matchedAlias: true },
    { index: 11, text: '@haven', entry: bay, matchedAlias: false },
    { index: 18, text: '@ÉRIN', entry: port, matchedAlias: false },
    { index: 24, text: '@港', entry: bay, matchedAlias: true },
    { index: 27, text: '@R.+', entry: port, matchedAlias: true },
  ])
  assert.deepEqual(mentions.matches('@Ériné @港口 @Haven_ @港2 @Érin\u0301'), [])
  assert.deepEqual(mentions.missing('@Érin Bay and @港. @Old Quay, @haven! @Old Quay?'), ['Old Quay'])
  assert.deepEqual(core.makeMentions([]).missing('@Nobody; @Elsewhere.'), ['Nobody', 'Elsewhere'])
})

test('missing mentions stop at punctuation and prose without truncating titles', () => {
  const mentions = core.makeMentions([{ name: 'Mara Pell' }])
  assert.deepEqual(mentions.missing('@Nowhere Town and @Mara Pell'), ['Nowhere Town'])
  assert.deepEqual(mentions.missing('@The Chapel of Small Things’s bell rang. @Mara Pell!'), ['The Chapel of Small Things'])
  for (const word of ['and', 'or', 'with', 'from', 'to', 'is', 'was', 'are', 'were', 'has', 'had']) {
    assert.deepEqual(mentions.missing(`@Old Quay ${word} another town.`), ['Old Quay'])
  }
  for (const mark of `:()[]"'’—–`) {
    assert.deepEqual(mentions.missing(`@Lost Bay${mark}more`), ['Lost Bay'])
  }
})

test('portraits are optional trimmed strings; backups reject unresolved media', () => {
  const entry = { ...port, image: ` ${legacy.map} ` }
  assert.equal(core.parseArchiveJson(JSON.stringify({ entries: [entry] })).archive.entries[0].image, legacy.map)
  for (const image of [' ', null, 23]) assert.ok(!('image' in core.normalizeEntry({ image })))
  const pending = { entries: [{ ...port, image: ' idb:a:portrait ' }] }
  assert.throws(() => core.parseArchiveJson(JSON.stringify(pending)), /image|media|portrait/i)
  assert.throws(() => core.exportArchiveJson(pending), /image|media|portrait/i)
})

test('normalizeEntry accepts legacy text, trims lists, and normalizes character fields', () => {
  const entry = core.normalizeEntry({
    name: ' Pilot ', type: 'People', updated: '123', tags: [' sail ', 'sail', null, '', 3, 'sea'],
    aliases: ' The Pilot,\n Ferryman ', questions: 'Where?\r\n\n When? ',
    relations: 'knows | @Érin | formerly | 23\n visits | Haven',
    profile: { friends: '@Érin', appearance: 'Tall', titles: [null, ' Pilot '] },
  })
  assert.equal(entry.updated, 123)
  assert.deepEqual(entry.tags, ['sail', 'sea'])
  assert.deepEqual(entry.aliases, ['The Pilot', 'Ferryman'])
  assert.deepEqual(entry.questions, ['Where?', 'When?'])
  assert.deepEqual(entry.relations, [
    { kind: 'knows', target: '@Érin', when: 'formerly | 23' },
    { kind: 'visits', target: 'Haven', when: '' },
  ])
  assert.deepEqual(entry.profile.friends, ['@Érin'])
  assert.deepEqual(entry.profile.titles, ['Pilot'])
  assert.equal(Number.isFinite(core.normalizeEntry({ updated: 'NaN' }).updated), true)
  assert.deepEqual(core.normalizeEntry({ relations: [null, {}, { target: ' Bay ' }] }).relations,
    [{ kind: '', target: 'Bay', when: '' }])
})

test('backlink search includes notes, relationships, questions and profile lists', () => {
  const fields = core.allEntryMentions({ type: 'People', description: '@One', notes: '@Two',
    relations: [{ kind: 'met', target: '@Three' }], questions: ['@Four?'],
    profile: { friends: ['@Five'], background: '@Six' } })
  for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) {
    assert.ok(fields.some(text => text.includes(`@${name}`)))
  }
})

test('legacy maps and modern map arrays round-trip with their own pins and scale', () => {
  const archive = core.normalizeArchive(legacy)
  assert.equal(archive.maps[0].src, legacy.map)
  assert.deepEqual(archive.maps[0].pins, [pin])
  const second = { id: 'south', name: 'South', src: 'map.png', scaleUnit: 'mi', scalePerWidth: 25, pins: [] }
  const both = core.normalizeArchive({ ...archive, maps: [...archive.maps, second] })
  assert.equal(both.map.src, legacy.map)
  assert.deepEqual(both.pins, [pin])
  assert.equal(both.maps[1].scalePerWidth, 25)
  assert.deepEqual(core.normalizeArchive(both), both)
  assert.deepEqual(core.normalizeArchive({ ...both, maps: [] }).maps, [])
  assert.deepEqual(core.normalizeArchive(null).graph, { nodes: [], edges: [] })
})

test('backup parsing accepts legacy and versioned data, rejects invalid or incomplete backups', () => {
  assert.equal(core.parseArchiveJson(JSON.stringify(legacy)).archive.maps[0].src, legacy.map)
  const json = JSON.stringify({ version: 2, worldName: 'Reach', archive: legacy })
  const parsed = core.parseArchiveJson(json)
  assert.equal(parsed.worldName, 'Reach')
  assert.deepEqual(parsed.archive, core.normalizeArchive(legacy))
  assert.throws(() => core.parseArchiveJson('{'), /JSON/)
  assert.throws(() => core.parseArchiveJson('null'), /archive/i)
  assert.throws(() => core.parseArchiveJson('{"entries":{}}'), /entries/i)
  assert.throws(() => core.parseArchiveJson('{"entries":[null]}'), /entry/i)
  assert.throws(() => core.parseArchiveJson('{"version":42,"archive":{"entries":[]}}'), /version/i)
  assert.throws(() => core.parseArchiveJson('{"entries":[],"map":"idb:elsewhere"}'), /media|image|map/i)
})

test('malformed optional data cannot break maps, graph or inbox rendering', () => {
  const { archive } = core.parseArchiveJson(JSON.stringify({
    entries: [port], inbox: [null, 'The ferryman', { text: {} }], maps: [null, {
      src: 'shore.png', pins: [null, pin, { id: 'gone', x: 30, y: 30 }, { id: 'p', x: 'oops' }],
    }],
    graph: { nodes: [null, { id: 'a', shape: {}, entryId: 'gone', x: 'bad' }],
      edges: [null, { from: 'a', to: 'gone' }] },
  }))
  assert.deepEqual(archive.maps[0].pins, [pin])
  assert.deepEqual(archive.inbox.map(item => item.text), ['The ferryman'])
  assert.equal(archive.graph.nodes[0].shape, 'note')
  assert.equal(archive.graph.nodes[0].entryId, '')
  assert.ok(Number.isFinite(archive.graph.nodes[0].x))
  assert.deepEqual(archive.graph.edges, [])
})

test('calendar, custom graph shapes, edge styling and pin metadata survive import and merge', () => {
  const calendar = {
    epochName: 'Soundings', eras: [{ name: 'Before' }], weekdays: ['High', 'Low'],
    months: [{ name: 'Pearfall', days: 30 }], moons: [{ name: 'Amber', cycle: 12 }],
  }
  const annotated = { ...pin, pinId: 'quay', note: 'East stair', category: 'port' }
  const map = { id: 'east', src: 'east.png', scaleWidth: 500, scaleUnit: 'leagues', pins: [annotated] }
  const shapes = ['faction', 'event', 'custom-symbol']
  const nodes = shapes.map(shape => ({ id: shape, shape }))
  const edge = { id: 'link', from: 'faction', to: 'event', style: 'dashed', direction: 'both' }
  const raw = { entries: [port], calendar, maps: [map], graph: { nodes, edges: [edge] } }
  const { archive } = core.parseArchiveJson(JSON.stringify({ version: 2, archive: raw }))
  const current = { entries: [port], maps: [{ id: map.id, src: map.src, pins: [pin] }] }
  const merged = core.mergeArchives(current, archive)
  for (const value of [core.normalizeArchive(raw), archive, merged]) {
    assert.deepEqual(value.calendar, calendar)
    assert.deepEqual(value.graph.nodes.map(node => node.shape), shapes)
    assert.equal(value.graph.edges[0].style, edge.style)
    assert.equal(value.graph.edges[0].direction, edge.direction)
    assert.equal(value.map.scaleWidth, map.scaleWidth)
    assert.equal(value.map.scaleUnit, map.scaleUnit)
    assert.deepEqual(value.pins, [annotated])
  }
  assert.deepEqual(core.mergeArchives(merged, archive), merged)
  assert.equal(core.mergeArchives({ calendar: { epochName: 'Local' } }, archive).calendar.epochName, 'Local')
})

test('merge keeps local entries, remaps duplicate names in pins and graph, and is repeatable', () => {
  const current = { entries: [port], inbox: [{ id: 'a', text: 'Write' }],
    maps: [{ id: 'map', src: 'north.png', pins: [pin] }],
    graph: { nodes: [{ id: 'n', label: 'Local' }] } }
  const incoming = {
    entries: [{ id: 'other', name: ' éRIN ' }, { id: 'p', name: 'Discard' }, bay],
    inbox: [{ id: 'a', text: 'Write' }, { id: 'b', text: 'Read' }],
    maps: [{ id: 'map', src: 'north.png', pins: [{ ...pin, id: 'other' }, { ...pin, id: 'b' }] },
      { id: 'two', src: 'south.png', pins: [{ ...pin, id: 'other' }] }],
    graph: { nodes: [{ id: 'n', label: 'Imported', entryId: 'other' }, { id: 'b', label: 'Bay' }],
      edges: [{ id: 'e', from: 'n', to: 'b', entryId: 'other' }] },
  }
  const before = structuredClone([current, incoming])
  const merged = core.mergeArchives(current, incoming)
  assert.deepEqual([current, incoming], before)
  assert.deepEqual(merged.entries.map(entry => entry.name), ['Érin', 'Haven'])
  assert.deepEqual(merged.inbox.map(idea => idea.text), ['Write', 'Read'])
  assert.deepEqual(merged.maps.map(map => map.pins.map(item => item.id)), [['p', 'b'], ['p']])
  const { nodes, edges } = merged.graph
  assert.equal(nodes.length, 3)
  assert.equal(nodes.find(node => node.id === edges[0].from).label, 'Imported')
  assert.equal(nodes.find(node => node.id === edges[0].from).entryId, 'p')
  assert.equal(edges[0].entryId, 'p')
  assert.deepEqual(core.mergeArchives(merged, incoming), merged)
})

test('Markdown includes profiles, tags, map pins, graph and optional canonical wikilinks', () => {
  const person = { name: 'Pilot', type: 'People', tags: ['boats'], description: '@Érin Bay and @Unknown',
    profile: { friends: ['@港'], background: 'From @Haven' } }
  const archive = { ...legacy, entries: [...legacy.entries, person], inbox: ['Ask @Haven'],
    graph: { nodes: [{ id: 'n', label: 'Port', entryId: 'p' }] } }
  const markdown = core.buildMarkdown(archive, 'Reach')
  assert.match(markdown, /^# Reach/)
  for (const fragment of ['@Érin Bay', '#boats', '## Maps', 'Érin', '10%', '## Graph', 'From @Haven']) {
    assert.ok(markdown.includes(fragment), fragment)
  }
  assert.doesNotMatch(markdown, /data:image/)
  const wiki = core.buildMarkdown(archive, 'Reach', { wikilinks: true })
  assert.match(wiki, /\[\[Érin\]\] and @Unknown/)
  assert.match(wiki, /Ask \[\[Haven\]\]/)
  assert.doesNotMatch(wiki, /@港|@Haven/)
  const single = core.buildEntryMarkdown(person)
  assert.match(single, /^# Pilot/)
  assert.doesNotMatch(single, /## Inbox/)
})

test('timeline order and per-entry question identities remain stable', () => {
  assert.equal(core.sortOrder({ order: '-2.5' }), -2.5)
  for (const order of ['', null, 'abc', Infinity]) assert.equal(core.sortOrder({ order }), Infinity)
  const entry = { id: 'x', questions: ['Why?', 'When?'] }
  assert.deepEqual(core.questionsFor([entry]), [
    { entry, question: 'Why?', id: 'x-0' }, { entry, question: 'When?', id: 'x-1' },
  ])
})

test('sample world is independent, with resolved mentions, relations and graph links', async () => {
  const { createSampleWorld } = await import('../sampleWorld.js')
  const sample = createSampleWorld()
  const { entries, inbox, graph } = sample
  const mentions = core.makeMentions(entries)
  assert.equal(inbox.length, 2)
  assert.ok(entries.length >= 8 && new Set(entries.map(entry => entry.type)).size >= 7)
  assert.notEqual(entries[0], createSampleWorld().entries[0])
  const ids = new Set(entries.map(entry => entry.id))
  assert.equal(ids.size, entries.length)
  const fields = [...entries.flatMap(core.allEntryMentions), ...inbox.map(item => item.text)]
  for (const field of fields) assert.deepEqual(mentions.missing(field), [], field)
  assert.ok(fields.flatMap(mentions.matches).some(match => match.matchedAlias))
  for (const entry of entries) {
    assert.ok(types.includes(entry.type) && entry.tags.length && entry.relations.length)
    for (const relation of entry.relations) assert.ok(entries.some(other => other.name === relation.target))
  }
  const nodes = new Set(graph.nodes.map(node => node.id))
  assert.ok(graph.edges.length && graph.nodes.every(node => ids.has(node.entryId)))
  for (const edge of graph.edges) {
    assert.ok(nodes.has(edge.from) && nodes.has(edge.to))
    if (edge.entryId) assert.ok(ids.has(edge.entryId))
  }
})

test('JSON download is portable and includes a single copy of a legacy map', async t => {
  let anchor, blob
  globalThis.document = { createElement: () => (anchor = { click() {} }) }
  t.after(() => { delete globalThis.document })
  t.mock.method(URL, 'createObjectURL', value => { blob = value; return 'blob:test' })
  core.exportArchiveJson(legacy, 'Érin Bay')
  assert.equal(anchor.download, 'érin-bay.json')
  const json = await blob.text()
  const backup = JSON.parse(json)
  assert.equal(backup.version, 2)
  assert.ok(Number.isFinite(Date.parse(backup.exportedAt)))
  assert.equal(json.split('data:image').length, 2)
  assert.deepEqual(core.parseArchiveJson(json), { archive: core.normalizeArchive(legacy), worldName: 'Érin Bay' })
})

function localStore(t) {
  const values = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  return store
}

test('world registry preserves the original legacy save, isolates worlds and repairs active selection', async t => {
  const store = localStore(t)
  const storage = await import('../storage.js')
  store.setItem(core.storageKey, JSON.stringify(legacy))
  assert.deepEqual(storage.listWorlds().map(world => world.id), ['default'])
  assert.equal(store.getItem(core.storageKey), JSON.stringify(legacy))
  assert.equal(core.loadArchive().map, legacy.map)
  assert.equal(storage.loadWorldData('default').maps[0].src, legacy.map)
  const world = await storage.createWorld('Second', { entries: [bay] })
  storage.setActiveWorldId(world.id)
  assert.equal(storage.getActiveWorldId(), world.id)
  storage.renameWorld(world.id, 'Harbour')
  assert.equal(storage.listWorlds().find(item => item.id === world.id).name, 'Harbour')
  assert.equal(storage.loadWorldData(world.id).entries.length, 1)
  assert.equal(await storage.saveWorldData('default', legacy), true)
  assert.equal(JSON.parse(store.getItem(core.storageKey)).entries.length, 2)
  assert.equal((await storage.hydrateWorldMedia(storage.loadWorldData('default'))).maps[0].src, legacy.map)
  await storage.deleteWorld(world.id)
  assert.equal(storage.getActiveWorldId(), 'default')
  assert.equal(storage.listWorlds().length, 1)
  assert.equal(storage.loadWorldData(world.id).entries.length, 0)
})

test('media fallback hydrates references without mutating input, scoped by world prefix', async () => {
  const storage = await import('../storage.js')
  await storage.saveMediaBlob('a:map', legacy.map)
  await storage.saveMediaBlob('aa:map', legacy.map)
  const archive = core.normalizeArchive({ ...legacy, map: 'idb:a:map' })
  const hydrated = await storage.hydrateWorldMedia(archive)
  assert.equal(archive.map.src, 'idb:a:map')
  assert.equal(hydrated.map.src, legacy.map)
  assert.equal(hydrated.maps[0].src, legacy.map)
  await storage.clearWorldMedia('a')
  assert.equal(await storage.loadMediaBlob('a:map'), null)
  assert.equal(await storage.loadMediaBlob('aa:map'), legacy.map)
  await storage.deleteMediaBlob('aa:map')
  assert.equal(await storage.loadMediaBlob('aa:map'), null)
})

test('world switches see the newest queued snapshot until all media writes finish', async t => {
  localStore(t)
  const storage = await import('../storage.js')
  const { id } = await storage.createWorld('Quay')
  const first = storage.saveWorldData(id, legacy)
  const latest = { entries: [{ ...bay, image: legacy.map }] }
  const second = storage.saveWorldData(id, latest)
  storage.setActiveWorldId('default')
  assert.equal(storage.loadWorldData('default').entries.length, 0)
  storage.setActiveWorldId(id)
  assert.deepEqual(storage.loadWorldData(id), core.normalizeArchive(latest))
  await first
  assert.deepEqual(storage.loadWorldData(id), core.normalizeArchive(latest))
  await second
  assert.deepEqual(storage.loadWorldData(id), core.normalizeArchive(latest))
})

test('deleting a world cancels queued and late saves until its ID is created anew', async t => {
  const store = localStore(t)
  const storage = await import('../storage.js')
  const { id } = await storage.createWorld('Quay')
  const uploading = storage.saveWorldData(id, legacy)
  const queued = storage.saveWorldData(id, { entries: [port] })
  const deletion = storage.deleteWorld(id)
  const late = storage.saveWorldData(id, { entries: [bay] })
  assert.deepEqual(await Promise.all([uploading, queued, deletion, late]), [false, false, true, false])
  assert.equal(await storage.saveWorldData(id, legacy), false)
  assert.equal(store.getItem(`${core.storageKey}:${id}`), null)
  assert.deepEqual(storage.listWorlds().map(world => world.id), ['default'])
  assert.equal(storage.loadWorldData(id).entries.length, 0)
  t.mock.method(crypto, 'randomUUID', () => id)
  await storage.createWorld('Reborn', { entries: [port] })
  assert.equal(storage.loadWorldData(id).entries[0].name, port.name)
})

test('hydration merges only unchanged references without restoring deleted items or overwriting edits', async () => {
  const storage = await import('../storage.js')
  await storage.saveMediaBlob('merge:key', legacy.map)
  const ref = 'idb:merge:key'
  const ids = ['keep', 'replace', 'other-key', 'remove', 'clear']
  const original = core.normalizeArchive({
    maps: ids.map(id => ({ id, src: ref })),
    entries: ids.map(id => ({ id, name: id, image: ref })),
  })
  const loading = storage.hydrateWorldMedia(original)
  const current = core.normalizeArchive({
    maps: [{ id: 'keep', src: ref, name: 'New map', pins: [{ id: 'keep', x: 5, y: 9 }] },
      { id: 'replace', src: 'new.png' }, { id: 'other-key', src: 'idb:merge:other' }],
    entries: [{ id: 'replace', image: 'local.png' }, { id: 'keep', name: 'New name', image: ref },
      { id: 'other-key', image: 'idb:merge:other' }, { id: 'clear' }, { id: 'new' }],
    inbox: ['A new idea'],
  })
  const hydrated = await loading
  const merged = storage.mergeHydratedMedia(current, hydrated)
  const expected = structuredClone(current)
  expected.maps[0].src = legacy.map
  expected.entries[1].image = legacy.map
  assert.deepEqual(merged, expected)
  assert.equal(merged.map, merged.maps[0])
  assert.equal(merged.pins, merged.map.pins)
  assert.equal(current.map.src, ref)
  assert.equal(current.entries[1].image, ref)
  assert.equal(storage.mergeHydratedMedia(merged, hydrated), merged)
  await storage.clearWorldMedia('merge')
})

// Node has no IndexedDB. Complete transactions asynchronously, just like the browser.
function mediaStore(t) {
  const blobs = new Map()
  const store = {
    put(value, key) { blobs.set(key, value); return { result: key } },
    get(key) { return { result: blobs.get(key) } },
    delete(key) { blobs.delete(key); return {} },
  }
  globalThis.indexedDB = {
    open() {
      const request = { result: {
        close() {},
        transaction() {
          const transaction = { objectStore: () => store }
          queueMicrotask(() => transaction.oncomplete())
          return transaction
        },
      } }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  }
  t.after(() => { delete globalThis.indexedDB })
  return blobs
}

test('maps and portraits offload, reuse hydrated keys, and clean up removed blobs', async t => {
  localStore(t)
  const blobs = mediaStore(t)
  const storage = await import('../storage.js')
  const portrait = 'data:image/png;base64,BBBB'
  const raw = { ...legacy, entries: [{ ...port, image: portrait }, { ...bay, image: 'remote.png' }] }
  const { id } = await storage.createWorld('Reach', raw)
  const disk = storage.loadWorldData(id)
  for (const [ref, source] of [[disk.map.src, legacy.map], [disk.entries[0].image, portrait]]) {
    assert.match(ref, new RegExp(`^idb:${id}:[0-9a-f-]{36}$`))
    assert.equal(blobs.get(ref.slice(4)), source)
  }
  assert.equal(blobs.size, 2)
  assert.equal(disk.entries[1].image, 'remote.png')
  const hydrated = await storage.hydrateWorldMedia(disk)
  assert.deepEqual(hydrated, core.normalizeArchive(raw))
  const merged = storage.mergeHydratedMedia(disk, hydrated)
  await storage.saveWorldData(id, { ...merged, inbox: ['Another idea'] })
  assert.equal(storage.loadWorldData(id).entries[0].image, disk.entries[0].image)
  assert.equal(storage.loadWorldData(id).map.src, disk.map.src)
  await storage.saveWorldData(id, { ...merged, entries: [port] })
  assert.deepEqual([...blobs.keys()], [disk.map.src.slice(4)])
  await storage.saveWorldData(id, { entries: [] })
  assert.equal(blobs.size, 0)
})

test('quota errors preserve the last durable save and make the latest edit available for this session', async t => {
  const store = localStore(t)
  const storage = await import('../storage.js')
  store.setItem(core.storageKey, JSON.stringify(legacy))
  store.setItem = () => { throw new Error('Quota exceeded') }
  assert.equal(await storage.saveWorldData('default', { entries: [bay] }), false)
  assert.equal(store.getItem(core.storageKey), JSON.stringify(legacy))
  assert.equal(storage.loadWorldData('default').entries.length, 1)
})
