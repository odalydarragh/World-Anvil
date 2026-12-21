function safeHref(value) {
  return value.startsWith('#') || /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value)
}

function cleanSvgText(value) {
  return value
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/url\(([^)]+)\)/gi, (match, value) => {
      const target = value.trim().replace(/^['"]|['"]$/g, '')
      return safeHref(target) ? match : 'none'
    })
}

export function sanitizeSvg(source) {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = document.documentElement
  if (root.localName !== 'svg' || document.querySelector('parsererror')) {
    throw new Error('The Azgaar file does not contain a readable map drawing.')
  }

  document.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, link').forEach(node => node.remove())
  for (const element of document.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      const value = attribute.value.trim()
      if (name.startsWith('on')) element.removeAttribute(attribute.name)
      else if ((name === 'href' || name.endsWith(':href')) && !safeHref(value)) element.removeAttribute(attribute.name)
      else if (name === 'style') element.setAttribute(attribute.name, cleanSvgText(value))
    }
    if (element.localName === 'style') element.textContent = cleanSvgText(element.textContent)
  }
  if (!root.hasAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return new XMLSerializer().serializeToString(root)
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asNumber(value, fallback = 0) {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : fallback
}

function asText(value) {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim()
}

function tryParseJson(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return undefined
  try {
    return JSON.parse(trimmed)
  } catch {
    return undefined
  }
}

function looksLikeParams(line) {
  if (typeof line !== 'string' || !line.includes('|')) return false
  const parts = line.split('|')
  return parts.length >= 6 && /^\d/.test(parts[0].trim())
}

function looksLikePipeSettings(line) {
  return typeof line === 'string' && line.includes('|') && tryParseJson(line) === undefined
}

export function splitAzgaarRecords(text) {
  if (typeof text !== 'string') return []
  let content = text
  const svgMatch = content.match(/<svg\b[\s\S]*?<\/svg>/i)
  if (svgMatch?.[0].includes('\r\n')) {
    content = content.replace(svgMatch[0], svgMatch[0].replace(/\r\n/g, '\n'))
  }
  if (content.includes('\r\n')) return content.split('\r\n')

  const lines = content.split('\n')
  const svgStart = lines.findIndex((line, index) => index >= 5 && /^\s*<svg\b/i.test(line))
  if (svgStart < 0) return lines
  const before = lines.slice(0, svgStart)
  const tail = lines.slice(svgStart).join('\n')
  const svgEnd = tail.toLowerCase().lastIndexOf('</svg>')
  if (svgEnd < 0) return lines
  const svg = tail.slice(0, svgEnd + 6)
  const after = tail.slice(svgEnd + 6).replace(/^\n/, '')
  return [...before, svg, ...(after ? after.split('\n') : [])]
}

function parseParams(line) {
  if (!looksLikeParams(line)) return {}
  const parts = line.split('|')
  return {
    version: asText(parts[0]),
    seed: asText(parts[3]),
    width: asNumber(parts[4]),
    height: asNumber(parts[5]),
    mapId: asText(parts[6]),
  }
}

function loreFromJson(settings) {
  const lore = settings?.lore ?? settings?.options?.map?.lore ?? settings?.map?.lore ?? {}
  const graph = settings?.graph ?? settings?.options?.map?.graph ?? {}
  return {
    name: asText(lore.name ?? settings?.mapName ?? settings?.name),
    year: lore.year ?? settings?.year ?? '',
    era: asText(lore.era ?? settings?.era),
    description: asText(lore.description ?? settings?.description),
    width: asNumber(graph.width ?? settings?.graphWidth ?? settings?.width),
    height: asNumber(graph.height ?? settings?.graphHeight ?? settings?.height),
    distanceUnit: asText(settings?.distanceUnit ?? settings?.options?.map?.distanceUnit),
    distanceScale: asNumber(settings?.distanceScale ?? settings?.options?.map?.distanceScale),
    populationRate: asNumber(settings?.populationRate ?? settings?.options?.map?.populationRate, 1) || 1,
  }
}

function parsePipeSettings(line) {
  const parts = line.split('|')
  const jsonIndex = parts.findIndex(part => part.trim().startsWith('{'))
  const options = jsonIndex >= 0 ? tryParseJson(parts[jsonIndex]) : undefined
  const after = jsonIndex >= 0 ? parts.slice(jsonIndex + 1) : []
  const yearCandidate = after.find(part => /^\d{1,6}$/.test(part.trim()))
  return {
    distanceUnit: asText(parts[0]),
    distanceScale: asNumber(parts[1]),
    populationRate: asNumber(parts[13], 1) || 1,
    name: asText(after[0] || options?.mapName || options?.name),
    year: options?.year ?? yearCandidate ?? '',
    era: asText(options?.era ?? after.find((part, index) => index > 0 && part && !/^\d/.test(part) && part.length < 40) ?? ''),
    description: asText(options?.description),
  }
}

function parseSettingsRecord(line) {
  const json = tryParseJson(line)
  if (isRecord(json)) return { kind: 'json', ...loreFromJson(json), raw: json }
  if (looksLikePipeSettings(line)) return { kind: 'pipe', ...parsePipeSettings(line) }
  return null
}

function svgSize(svg) {
  const width = Number(/<svg\b[^>]*\bwidth=["']?([\d.]+)/i.exec(svg)?.[1])
  const height = Number(/<svg\b[^>]*\bheight=["']?([\d.]+)/i.exec(svg)?.[1])
  const viewBox = /<svg\b[^>]*\bviewBox=["']?\s*([\d.\s-]+)/i.exec(svg)?.[1]?.trim().split(/\s+/)
  return {
    width: Number.isFinite(width) && width > 0 ? width : asNumber(viewBox?.[2]),
    height: Number.isFinite(height) && height > 0 ? height : asNumber(viewBox?.[3]),
  }
}

function percent(value, size) {
  if (!(size > 0)) return 0
  return Math.min(100, Math.max(0, 100 * asNumber(value) / size))
}

function isBurgArray(value) {
  if (!Array.isArray(value) || value.length < 2) return false
  const sample = value.find(item => isRecord(item) && item.name && ('x' in item || 'cell' in item))
  return Boolean(sample && ('capital' in sample || 'population' in sample || 'port' in sample || 'state' in sample))
}

function isStateArray(value) {
  if (!Array.isArray(value) || !value.length) return false
  const sample = value.find(item => isRecord(item) && (item.fullName || item.form || item.name))
  return Boolean(sample && ('form' in sample || 'fullName' in sample || 'burgs' in sample || 'diplomacy' in sample))
}

function isCultureArray(value) {
  if (!Array.isArray(value) || !value.length) return false
  const sample = value.find(item => isRecord(item) && item.name)
  return Boolean(sample && ('code' in sample || 'expansionism' in sample || 'shield' in sample) && !('capital' in sample))
}

function isMarkerArray(value) {
  if (!Array.isArray(value) || !value.length) return false
  const sample = value.find(item => isRecord(item) && ('x' in item) && ('y' in item))
  return Boolean(sample && ('icon' in sample || 'type' in sample || 'pin' in sample) && !('population' in sample) && !('capital' in sample))
}

function isReligionArray(value) {
  if (!Array.isArray(value) || !value.length) return false
  const sample = value.find(item => isRecord(item) && item.name)
  return Boolean(sample && ('expansion' in sample || sample.type === 'Folk' || sample.type === 'Organized' || 'deity' in sample))
}

function findEntityArray(records, index, predicate) {
  const direct = tryParseJson(records[index])
  if (predicate(direct)) return direct
  for (let offset = -2; offset <= 2; offset++) {
    if (!offset) continue
    const nearby = tryParseJson(records[index + offset])
    if (predicate(nearby)) return nearby
  }
  for (const record of records) {
    const parsed = tryParseJson(record)
    if (predicate(parsed)) return parsed
  }
  return []
}

function namedById(list) {
  const names = new Map()
  for (const item of Array.isArray(list) ? list : []) {
    if (!isRecord(item) || item.removed) continue
    const id = item.i ?? item.id
    if (id == null) continue
    names.set(Number(id), asText(item.name || item.fullName))
  }
  return names
}

export function extractAzgaarEntities(records, size = {}) {
  const empty = {
    burgs: [], states: [], markers: [],
    width: asNumber(size.width), height: asNumber(size.height),
    distanceUnit: asText(size.distanceUnit), distanceScale: asNumber(size.distanceScale),
  }
  try {
    const cultures = findEntityArray(records, 13, isCultureArray)
    const statesRaw = findEntityArray(records, 14, isStateArray)
    const burgsRaw = findEntityArray(records, 15, isBurgArray)
    const religions = findEntityArray(records, 29, isReligionArray)
    const markersRaw = findEntityArray(records, 35, isMarkerArray)
    const cultureNames = namedById(cultures)
    const stateNames = namedById(statesRaw)
    const width = asNumber(size.width)
    const height = asNumber(size.height)
    const rate = asNumber(size.populationRate, 1) || 1

    const burgs = (Array.isArray(burgsRaw) ? burgsRaw : []).flatMap(burg => {
      if (!isRecord(burg) || burg.removed || !asText(burg.name)) return []
      return [{
        name: asText(burg.name),
        xPct: percent(burg.x, width),
        yPct: percent(burg.y, height),
        population: Math.round(asNumber(burg.population) * rate),
        capital: Boolean(burg.capital),
        stateName: stateNames.get(Number(burg.state)) || '',
        cultureName: cultureNames.get(Number(burg.culture)) || '',
        port: Boolean(burg.port),
        citadel: Boolean(burg.citadel),
        walls: Boolean(burg.walls),
      }]
    })

    const burgsByState = new Map()
    for (const burg of Array.isArray(burgsRaw) ? burgsRaw : []) {
      if (!isRecord(burg) || burg.removed) continue
      const id = Number(burg.state)
      burgsByState.set(id, (burgsByState.get(id) ?? 0) + 1)
    }

    const states = (Array.isArray(statesRaw) ? statesRaw : []).flatMap(state => {
      if (!isRecord(state) || state.removed) return []
      const name = asText(state.name || state.fullName)
      if (!name || name.toLowerCase() === 'neutrals') return []
      return [{
        name,
        fullName: asText(state.fullName || state.name),
        form: asText(state.form || state.formName),
        color: asText(state.color),
        burgsCount: burgsByState.get(Number(state.i)) ?? asNumber(state.burgs?.length),
      }]
    })

    const markers = (Array.isArray(markersRaw) ? markersRaw : []).flatMap(marker => {
      if (!isRecord(marker) || marker.removed) return []
      const name = asText(marker.name || marker.type || marker.icon) || 'Marker'
      return [{
        name,
        type: asText(marker.type || marker.icon) || 'marker',
        xPct: percent(marker.x, width),
        yPct: percent(marker.y, height),
      }]
    })

    return {
      burgs, states, markers,
      width, height,
      distanceUnit: asText(size.distanceUnit),
      distanceScale: asNumber(size.distanceScale),
      ...(religions.length ? { religions: religions.flatMap(item => isRecord(item) && !item.removed && asText(item.name) ? [asText(item.name)] : []) } : {}),
    }
  } catch {
    return empty
  }
}

function extractSvg(text) {
  const lines = text.split(/\r?\n/)
  const svgStart = lines.findIndex((line, index) => index >= 5 && /^\s*<svg\b/i.test(line))
  if (svgStart < 0) throw new Error('Could not find the map drawing in this file. Choose an Azgaar .map save.')
  const tail = lines.slice(svgStart).join('\n')
  const svgEnd = tail.toLowerCase().lastIndexOf('</svg>')
  if (svgEnd < 0) throw new Error('The Azgaar map drawing is incomplete.')
  return tail.slice(0, svgEnd + 6)
}

export function parseAzgaarMap(text) {
  if (typeof text !== 'string' || text.length > 50_000_000) {
    throw new Error('This Azgaar map file is too large to import.')
  }

  const svg = extractSvg(text)
  const records = splitAzgaarRecords(text)
  const settingsLine = records[1] ?? text.split(/\r?\n/)[1] ?? ''
  const parsedSettings = parseSettingsRecord(settingsLine)
  if (!parsedSettings) {
    throw new Error('This Azgaar map save has an unsupported or damaged settings record.')
  }

  const params = parseParams(records[0] ?? '')
  const drawing = svgSize(svg)
  const width = parsedSettings.width || params.width || drawing.width
  const height = parsedSettings.height || params.height || drawing.height
  const extracted = extractAzgaarEntities(records, {
    width, height,
    distanceUnit: parsedSettings.distanceUnit,
    distanceScale: parsedSettings.distanceScale,
    populationRate: parsedSettings.populationRate,
  })

  return {
    svg,
    name: parsedSettings.name || '',
    year: parsedSettings.year ?? '',
    era: parsedSettings.era || '',
    description: parsedSettings.description || '',
    extracted,
  }
}

export function readAzgaarMap(text) {
  const parsed = parseAzgaarMap(text)
  return {
    svg: sanitizeSvg(parsed.svg),
    name: parsed.name,
    year: parsed.year,
    era: parsed.era,
    description: parsed.description,
    extracted: parsed.extracted,
  }
}
