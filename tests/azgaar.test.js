import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  extractAzgaarEntities,
  parseAzgaarMap,
  readAzgaarMap,
  sanitizeSvg,
  splitAzgaarRecords,
} from '../azgaar.js'

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="#224"/>
  <text x="20" y="40">Atlas</text>
</svg>`

const cultures = [
  { i: 0, name: 'Wildlands', code: 'Wi', expansionism: 1, shield: 'round' },
  { i: 1, name: 'Highlanders', code: 'Hi', expansionism: 2, shield: 'heater' },
]
const states = [
  { i: 0, name: 'Neutrals', form: 'Anarchy' },
  { i: 1, name: 'Lorwyn', fullName: 'Kingdom of Lorwyn', form: 'Monarchy', color: '#c45c26', burgs: [1] },
  { i: 2, name: 'Sable', fullName: 'Sable Republic', form: 'Republic', color: '#3d6b8a' },
]
const burgs = [
  0,
  { i: 1, name: 'Highcairn', x: 240, y: 135, population: 12.4, capital: 1, state: 1, culture: 1, port: 0, citadel: 1, walls: 1 },
  { i: 2, name: 'Saltmere', x: 720, y: 405, population: 4.2, capital: 0, state: 2, culture: 1, port: 3, citadel: 0, walls: 1 },
  { i: 3, name: 'Lostford', x: 10, y: 10, population: 1, capital: 0, state: 1, culture: 1, removed: true },
]
const religions = [
  { i: 0, name: 'No religion', type: 'Folk', expansion: 'culture' },
  { i: 1, name: 'Dawn Faith', type: 'Organized', expansion: 'global' },
]
const markers = [
  { i: 1, name: 'Old Barrow', type: 'ruins', icon: 'castle', x: 480, y: 270 },
  { i: 2, type: 'volcanoes', icon: 'mountain', x: 96, y: 54 },
]

function jsonSettingsMap() {
  const settings = JSON.stringify({
    lore: { name: 'The Amber Marches', year: 812, era: 'Third Era', description: 'A rain-shadow kingdom.' },
    graphWidth: 960,
    graphHeight: 540,
    distanceUnit: 'mi',
    distanceScale: 3,
  })
  return [
    '1.9|custom|date|seed|960|540|id',
    settings,
    '{}',
    'biomes',
    '[]',
    svg,
    '{}',
    '1,2,3',
    '1,2,3',
    '1,2,3',
    '1,2,3',
    '1,2,3',
    '[]',
    JSON.stringify(cultures),
    JSON.stringify(states),
    JSON.stringify(burgs),
    ...Array.from({ length: 13 }, () => '0'),
    JSON.stringify(religions),
    '[]',
    '',
    '[]',
    '',
    '[]',
    JSON.stringify(markers),
  ].join('\n')
}

function pipeDelimitedMap() {
  const options = JSON.stringify({ year: 1204, era: 'Ashen Age', military: [] })
  const settings = [
    'km', '2', 'square', 'm', '2', '°C',
    '2', '', '#fff', '0.2', '99', '99', '1',
    '1000', '1', '57', '45', '27', '-10', '-20', '100',
    options, 'Northreach', 'false', 'default', 'true', '10', '0', '1', 'auto',
    '1204', 'Ashen Age', 'AA',
  ].join('|')
  const records = [
    '1.87.00|File can be loaded in azgaar.github.io/Fantasy-Map-Generator|2024-1-1|123456|960|540|42',
    settings,
    '{}',
    '#fff|#000',
    '[]',
    svg,
    '{}',
    '1,2,3',
    '1,2,3',
    '1,2,3',
    '1,2,3',
    '1,2,3',
    '[]',
    JSON.stringify(cultures),
    JSON.stringify(states),
    JSON.stringify(burgs),
    ...Array.from({ length: 13 }, () => '0'),
    JSON.stringify(religions),
    '[]',
    '',
    '[]',
    '',
    '[]',
    JSON.stringify(markers),
  ]
  return records.join('\r\n')
}

describe('splitAzgaarRecords', () => {
  it('keeps a multiline SVG as a single record when the file uses CRLF separators', () => {
    const records = splitAzgaarRecords(pipeDelimitedMap())
    assert.equal(records[0].startsWith('1.87.00|'), true)
    assert.match(records[5], /^<svg\b/)
    assert.equal(JSON.parse(records[15])[1].name, 'Highcairn')
    assert.equal(JSON.parse(records[35])[0].name, 'Old Barrow')
  })
})

describe('parseAzgaarMap', () => {
  it('reads lore from the existing JSON settings record', () => {
    const parsed = parseAzgaarMap(jsonSettingsMap())
    assert.equal(parsed.name, 'The Amber Marches')
    assert.equal(parsed.year, 812)
    assert.equal(parsed.era, 'Third Era')
    assert.equal(parsed.description, 'A rain-shadow kingdom.')
    assert.match(parsed.svg, /<svg\b/)
    assert.equal(parsed.extracted.width, 960)
    assert.equal(parsed.extracted.height, 540)
    assert.equal(parsed.extracted.distanceUnit, 'mi')
    assert.equal(parsed.extracted.distanceScale, 3)
  })

  it('reads standard pipe-delimited Azgaar params and UI settings', () => {
    const parsed = parseAzgaarMap(pipeDelimitedMap())
    assert.equal(parsed.name, 'Northreach')
    assert.equal(String(parsed.year), '1204')
    assert.equal(parsed.era, 'Ashen Age')
    assert.equal(parsed.extracted.width, 960)
    assert.equal(parsed.extracted.height, 540)
    assert.equal(parsed.extracted.distanceUnit, 'km')
    assert.equal(parsed.extracted.distanceScale, 2)
  })

  it('extracts burgs, states, and markers with percentage coordinates', () => {
    const { extracted } = parseAzgaarMap(pipeDelimitedMap())
    assert.equal(extracted.burgs.length, 2)
    assert.deepEqual(extracted.burgs[0], {
      name: 'Highcairn',
      xPct: 25,
      yPct: 25,
      population: 12400,
      capital: true,
      stateName: 'Lorwyn',
      cultureName: 'Highlanders',
      port: false,
      citadel: true,
      walls: true,
    })
    assert.equal(extracted.burgs[1].name, 'Saltmere')
    assert.equal(extracted.burgs[1].port, true)
    assert.equal(extracted.burgs[1].xPct, 75)
    assert.equal(extracted.states.length, 2)
    assert.deepEqual(extracted.states[0], {
      name: 'Lorwyn',
      fullName: 'Kingdom of Lorwyn',
      form: 'Monarchy',
      color: '#c45c26',
      burgsCount: 1,
    })
    assert.equal(extracted.markers[0].name, 'Old Barrow')
    assert.equal(extracted.markers[0].type, 'ruins')
    assert.equal(extracted.markers[0].xPct, 50)
    assert.equal(extracted.markers[1].name, 'volcanoes')
  })

  it('returns empty entity arrays when optional records are missing or malformed', () => {
    const damaged = [
      '1.0|license|date|seed|800|600|id',
      JSON.stringify({ lore: { name: 'Bare' } }),
      '{}',
      'biomes',
      '[]',
      svg,
      'not-json',
      '{bad',
    ].join('\n')
    const parsed = parseAzgaarMap(damaged)
    assert.deepEqual(parsed.extracted.burgs, [])
    assert.deepEqual(parsed.extracted.states, [])
    assert.deepEqual(parsed.extracted.markers, [])
  })

  it('still throws when the settings record is neither JSON nor pipe-delimited', () => {
    const broken = ['params', 'not-settings', '{}', 'biomes', '[]', svg].join('\n')
    assert.throws(() => parseAzgaarMap(broken), /unsupported or damaged settings/)
  })
})

describe('extractAzgaarEntities', () => {
  it('finds burg, state, and marker arrays when record indices drift', () => {
    const records = [
      'params', 'settings', '{}', 'biomes', '[]', svg,
      JSON.stringify(cultures),
      JSON.stringify(states),
      JSON.stringify(burgs),
      JSON.stringify(markers),
    ]
    const extracted = extractAzgaarEntities(records, { width: 960, height: 540, distanceUnit: 'mi', distanceScale: 1 })
    assert.equal(extracted.burgs[0].name, 'Highcairn')
    assert.equal(extracted.states[1].name, 'Sable')
    assert.equal(extracted.markers[0].name, 'Old Barrow')
  })
})

describe('readAzgaarMap and sanitizeSvg', () => {
  const hasDom = typeof DOMParser === 'function' && typeof XMLSerializer === 'function'

  it('parses both map formats through readAzgaarMap when DOMParser is available', { skip: !hasDom }, () => {
    const jsonMap = readAzgaarMap(jsonSettingsMap())
    assert.equal(jsonMap.name, 'The Amber Marches')
    assert.equal(jsonMap.extracted.burgs[0].name, 'Highcairn')
    const pipeMap = readAzgaarMap(pipeDelimitedMap())
    assert.equal(pipeMap.name, 'Northreach')
    assert.equal(pipeMap.extracted.states[0].fullName, 'Kingdom of Lorwyn')
    assert.match(pipeMap.svg, /<svg\b/)
  })

  it('strips scripts, event handlers, and unsafe links from SVG', { skip: !hasDom }, () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">
      <script>alert(1)</script>
      <a href="javascript:alert(1)" onclick="steal()"><rect width="10" height="10"/></a>
      <image href="https://evil.example/x.png"/>
      <use href="#safe"/>
      <style>@import url(https://evil.example/x.css); .x{fill:url(https://evil.example/y)}</style>
    </svg>`
    const clean = sanitizeSvg(dirty)
    assert.equal(clean.includes('<script'), false)
    assert.equal(clean.includes('onclick'), false)
    assert.equal(clean.includes('javascript:'), false)
    assert.equal(clean.includes('https://evil.example'), false)
    assert.match(clean, /href="#safe"/)
  })

  it('documents that DOMParser is required for sanitizeSvg in this runtime', { skip: hasDom }, () => {
    assert.equal(typeof DOMParser, 'undefined')
    assert.throws(() => sanitizeSvg(svg), /DOMParser is not defined/)
  })
})
