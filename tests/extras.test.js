import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeArchiveHealth } from '../loreHealth.js'
import { buildAlmanacHtml } from '../almanac.js'
import { createSampleWorld } from '../sampleWorld.js'
import {
  absoluteDay,
  dayOfYear,
  daysInYear,
  moonPhaseForDay,
  normalizeCalendar,
  sampleFantasyCalendar,
  weekdayForDay,
} from '../calendar.js'

test('analyzeArchiveHealth detects links, orphans, stubs, unresolved mentions, and unlinked targets', () => {
  const archive = {
    entries: [
      {
        id: 'a',
        name: 'Vaelen Harbor',
        type: 'Places and landscape',
        status: 'Established',
        aliases: ['The Glass Port'],
        description: 'A mist-wrapped anchorage governed by @Salt Guild and watched by @Missing Spire.',
        notes: '',
        relations: [{ kind: 'Allied with', target: 'Unknown Kingdom', when: '' }],
        questions: ['Who owns the eastern lighthouse?'],
      },
      {
        id: 'b',
        name: 'Salt Guild',
        type: 'Factions',
        status: 'Draft',
        aliases: [],
        description: 'Short stub.',
        notes: '',
        relations: [],
        questions: [],
      },
      {
        id: 'c',
        name: 'Forgotten Battle',
        type: 'History',
        status: 'Idea',
        aliases: [],
        description: 'An isolated battle never referenced anywhere else in the archive records.',
        notes: '',
        relations: [],
        questions: [],
      },
    ],
  }

  const report = analyzeArchiveHealth(archive)
  assert.equal(report.totalEntries, 3)
  assert.equal(report.establishedCount, 1)
  assert.equal(report.connectedCount, 2)
  assert.equal(report.orphans.length, 1)
  assert.equal(report.orphans[0].id, 'c')
  assert.equal(report.stubs.length, 1)
  assert.equal(report.stubs[0].entry.id, 'b')
  assert.equal(report.unresolvedMentions.length, 1)
  assert.equal(report.unresolvedMentions[0].name, 'Missing Spire')
  assert.equal(report.unlinkedTargets.length, 1)
  assert.equal(report.unlinkedTargets[0].target, 'Unknown Kingdom')
  assert.equal(report.undatedHistory.length, 1)
  assert.equal(report.withQuestions.length, 1)
})

test('health resolves @ relationship targets, skips non-text profile values and counts illustrations', () => {
  const report = analyzeArchiveHealth({ entries: [
    { id: 'a', name: 'A', type: 'People', profile: { custom: [true, 4, { name: '@Unknown' }, '@C'] },
      relations: [{ target: ' @B ' }], image: 'data:image/png;base64,AAAA' },
    { id: 'b', name: 'B', image: 'idb:reach:key' },
    { id: 'c', name: 'C' },
  ] })
  assert.deepEqual(report.unlinkedTargets, [])
  assert.deepEqual(report.unresolvedMentions, [])
  assert.equal(report.totalLinks, 2)
  assert.equal(report.imageCount, 2)
})

test('almanac includes custom types and only resolved, escaped portraits', () => {
  const html = buildAlmanacHtml({ entries: [
    { id: 'a', name: 'Sea <Bell>', type: 'Relics & Icons', image: 'data:image/png;base64,AAAA' },
    { id: 'b', name: 'Old Quay', type: 'History', image: 'idb:reach:key' },
    { id: 'c', name: 'Pilot', type: 'People', image: 'x" onerror="oops' },
  ] })
  assert.match(html, /<h2>Relics &amp; Icons<\/h2>/)
  assert.match(html, /href="#entry-a">Sea &lt;Bell&gt;<\/a>/)
  assert.match(html, /<img [^>]*src="data:image\/png;base64,AAAA"/)
  assert.doesNotMatch(html, /idb:| onerror="/)
})

test('almanac anchors uniquely resolve punctuation and Unicode IDs in links and chronology', () => {
  const entries = ['ab', 'a!b', 'a_21_b', '港', '海'].map((id, i) => ({
    id, name: `Port ${i}`, type: 'History', description: `@Port ${i}`,
  }))
  const html = buildAlmanacHtml({ entries })
  const ids = [...html.matchAll(/<article class="entry" id="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(ids).size, entries.length)
  ids.forEach((id, i) => {
    assert.ok(html.includes(`href="#${id}">Port ${i}</a>`))
    assert.ok(html.includes(`href="#${id}">@Port ${i}</a>`))
    assert.ok(html.includes(`href="#${id}"><strong>Port ${i}</strong>`))
  })
})

test('buildAlmanacHtml escapes HTML and links mentions safely', () => {
  const html = buildAlmanacHtml({
    entries: [
      {
        id: 'e1',
        name: 'Iron <Crown>',
        type: 'Factions',
        status: 'Established',
        aliases: [],
        description: 'Rivals of @Red Tower & <script>alert(1)</script>.',
        notes: '',
        relations: [],
        questions: [],
      },
      {
        id: 'e2',
        name: 'Red Tower',
        type: 'Places and landscape',
        status: 'Draft',
        aliases: [],
        description: 'A watchtower.',
        notes: '',
        relations: [],
        questions: [],
      },
    ],
  }, 'Test World')

  assert.match(html, /Iron &lt;Crown&gt;/)
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
  assert.match(html, /href="#entry-e2">\@Red Tower<\/a>/)
})

test('sample calendar matches both dated events and includes the orchard and clear-glass eras', () => {
  const { calendar, entries } = createSampleWorld()
  assert.deepEqual(calendar, sampleFantasyCalendar())
  assert.equal(calendar.epochName, 'Years of the Soundings')
  const eras = calendar.eras.map(era => era.name)
  for (const name of ['The Orchard Years', 'The Soundings', 'The Clear-Glass Tide']) assert.ok(eras.includes(name))
  for (const event of entries.filter(entry => entry.type === 'History')) assert.ok(eras.includes(event.era))
  assert.ok(calendar.months.some(month => month.name === 'Pearfall' && month.days >= 14))
  assert.notEqual(calendar.months, createSampleWorld().calendar.months)
})

test('sample chart is a portable SVG with a working scale and both landmarks pinned', () => {
  const sample = createSampleWorld()
  const [chart] = sample.maps
  assert.ok(chart)
  assert.equal(chart.scalePerWidth, 42)
  assert.equal(chart.scaleUnit, 'leagues')
  assert.deepEqual(chart.pins.map(pin => pin.entryId || pin.id), ['wren', 'chapel'])
  assert.ok(chart.pins.every(pin => pin.x > 0 && pin.x < 100 && pin.y > 0 && pin.y < 100))
  assert.notEqual(chart.pins[0], createSampleWorld().maps[0].pins[0])
  assert.match(chart.src, /^data:image\/svg\+xml;charset=utf-8,%3Csvg/)
  const svg = decodeURIComponent(chart.src.slice(chart.src.indexOf(',') + 1))
  assert.match(svg, /<\/svg>$/)
  assert.doesNotMatch(svg, /<script|<foreignObject|href="https?:/i)
  for (const label of ['Wrenmouth', 'East stair', 'Old ferry stakes', '42 leagues', 'compass', 'rhumb', 'grain']) {
    assert.ok(svg.includes(label), label)
  }
})

test('calendar helpers compute year length, weekdays, and moon phases deterministically', () => {
  const cal = sampleFantasyCalendar()
  assert.equal(daysInYear(cal), 300)
  assert.equal(dayOfYear(cal, 0, 1), 1)
  assert.equal(dayOfYear(cal, 1, 5), 35)
  const day = absoluteDay(cal, 3, 1, 5)
  assert.equal(day, 934)
  assert.equal(weekdayForDay(cal, day), cal.weekdays[934 % cal.weekdays.length])
  const phase = moonPhaseForDay(cal.moons[0], day)
  assert.equal(phase.name, 'Marrow')
  assert.ok(phase.dayInCycle >= 1 && phase.dayInCycle <= cal.moons[0].cycle)
  const normalized = normalizeCalendar({ months: [{ name: 'Sol', days: 40 }] })
  assert.equal(daysInYear(normalized), 40)
})
