import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { types } from './data'
import { readAzgaarMap, sanitizeSvg } from './azgaar'
import './map.css'

/**
 * WorldMap prop contract
 *
 * Preferred:
 *   archive, openEntry, notify
 *   onUpdateMaps(maps)
 *   onImportAzgaarEntities({ entries, pins, mapId })
 *
 * Legacy (still supported):
 *   onUpload(map), onRemove(), onPin(pin)
 *
 * Map model:
 *   { id, name, src, source, era, year, description, scaleWidth, scaleUnit, pins }
 *   pin: { pinId, id, x, y, note, category }
 *
 * Also accepts archive.maps from the archive normalizer, including scalePerWidth
 * and pins that use entryId. Legacy archive.map + archive.pins still load.
 */

const MIN_ZOOM = 0.35
const MAX_ZOOM = 8
const PLACE_TYPE = 'Places and landscape'
const TRAVEL = [
  { id: 'foot', label: 'On foot', milesPerDay: 24 },
  { id: 'horse', label: 'Horse', milesPerDay: 40 },
  { id: 'ship', label: 'Ship', milesPerDay: 100 },
]
const UNIT_TO_MILES = { mi: 1, mile: 1, miles: 1, km: 0.621371, kilometer: 0.621371, kilometers: 0.621371, league: 3, leagues: 3, nmi: 1.15078 }
const CATEGORY_COLORS = {
  [PLACE_TYPE]: '#e7bb82',
  Factions: '#d9896a',
  History: '#c4b48a',
  People: '#9eb7c9',
  'Politics and law': '#c9a0b0',
  Culture: '#b7c49a',
  Religion: '#d4c07a',
  'Climate and weather': '#8fb8b0',
  Logistics: '#c2a57a',
  Economy: '#d0b36a',
  'Other lore': '#bdbbad',
}

function uid() {
  return crypto.randomUUID()
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function entryIdOf(pin) {
  return pin?.entryId || pin?.id || ''
}

function normalizePin(pin, index) {
  const id = entryIdOf(pin)
  return {
    ...pin,
    pinId: pin.pinId || `${id || 'pin'}-${index}`,
    id,
    x: Number(pin.x) || 0,
    y: Number(pin.y) || 0,
    note: pin.note || '',
    category: pin.category || '',
  }
}

function normalizeMap(map, index, fallbackPins = []) {
  const source = typeof map === 'string' ? { src: map } : map || {}
  const scaleWidth = Number(source.scaleWidth ?? source.scalePerWidth) || 0
  return {
    ...source,
    id: source.id || `map-${index + 1}`,
    name: source.name || `Map ${index + 1}`,
    src: source.src || '',
    source: source.source || '',
    era: source.era || '',
    year: source.year ?? '',
    description: source.description || '',
    scaleWidth,
    scalePerWidth: scaleWidth,
    scaleUnit: source.scaleUnit || source.extracted?.distanceUnit || 'miles',
    pins: (source.pins ?? fallbackPins).map(normalizePin),
  }
}

export function mapsFromArchive(archive) {
  if (Array.isArray(archive?.maps) && archive.maps.length) {
    return archive.maps.map((map, index) => normalizeMap(map, index))
  }
  if (archive?.map) return [normalizeMap(archive.map, 0, archive.pins ?? [])]
  return []
}

function persistableMaps(maps) {
  return maps.map(map => ({
    ...map,
    scaleWidth: Number(map.scaleWidth) || 0,
    scalePerWidth: Number(map.scaleWidth) || 0,
    pins: map.pins.map(pin => ({
      pinId: pin.pinId,
      id: pin.id,
      entryId: pin.id,
      x: pin.x,
      y: pin.y,
      note: pin.note || '',
      category: pin.category || '',
    })),
  }))
}

function milesFor(distance, unit) {
  const factor = UNIT_TO_MILES[String(unit || 'miles').toLowerCase()] ?? 1
  return distance * factor
}

function formatDistance(value, unit) {
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10
  return `${rounded} ${unit || 'miles'}`
}

function formatDays(days) {
  if (!Number.isFinite(days) || days <= 0) return '—'
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} hours`
  const rounded = days >= 10 ? Math.round(days) : Math.round(days * 10) / 10
  return `${rounded} ${rounded === 1 ? 'day' : 'days'}`
}

function MapDialog({ id, title, onClose, children, wide }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog id={id} ref={ref} className={wide ? 'map-dialog wide-dialog' : 'map-dialog'}
      aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </dialog>
  )
}

function PinDialog({ entries, position, initial, onClose, onSave }) {
  const grouped = useMemo(() => types.map(type => [type, entries.filter(entry => entry.type === type)]).filter(([, list]) => list.length), [entries])
  const defaultType = entries.some(entry => entry.type === PLACE_TYPE) ? PLACE_TYPE : ''
  const [typeFilter, setTypeFilter] = useState(initial?.category || defaultType)
  const visible = typeFilter ? entries.filter(entry => entry.type === typeFilter) : entries

  function submit(event) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const id = values.get('entry')
    const entry = entries.find(item => item.id === id)
    if (!entry) return
    onSave({
      pinId: initial?.pinId || uid(),
      id,
      x: Number(values.get('x')),
      y: Number(values.get('y')),
      note: String(values.get('note') || '').trim(),
      category: entry.type,
    })
  }

  return (
    <MapDialog id="map-pin-editor" title={initial ? 'Edit map pin' : 'Place a map pin'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="formgrid">
          <label>Show
            <select value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
              <option value="">All entry types</option>
              {types.map(type => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="wide">Entry
            <select name="entry" defaultValue={initial?.id || visible[0]?.id} autoFocus required>
              {(typeFilter ? grouped.filter(([type]) => type === typeFilter) : grouped).map(([type, list]) => (
                <optgroup key={type} label={type}>
                  {list.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label>From left (%)
            <input name="x" type="number" min="0" max="100" step="any"
              defaultValue={Math.round((initial?.x ?? position.x) * 10) / 10} required />
          </label>
          <label>From top (%)
            <input name="y" type="number" min="0" max="100" step="any"
              defaultValue={Math.round((initial?.y ?? position.y) * 10) / 10} required />
          </label>
          <label className="wide">Pin note
            <input name="note" defaultValue={initial?.note || ''} placeholder="Optional note for this marker" />
          </label>
        </div>
        {!entries.length && <p className="notice">Add an encyclopedia entry before placing a pin.</p>}
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!entries.length}>{initial ? 'Save pin' : 'Add pin'}</button>
        </div>
      </form>
    </MapDialog>
  )
}

function ScaleDialog({ map, onClose, onSave }) {
  function submit(event) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    onSave({
      scaleWidth: Math.max(0, Number(values.get('scaleWidth')) || 0),
      scaleUnit: String(values.get('scaleUnit') || 'miles').trim() || 'miles',
    })
  }
  return (
    <MapDialog id="map-scale" title="Map scale" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="formgrid">
          <label>Width of this map
            <input name="scaleWidth" type="number" min="0" step="any" defaultValue={map.scaleWidth || ''}
              placeholder="e.g. 1200" autoFocus />
          </label>
          <label>Unit
            <input name="scaleUnit" defaultValue={map.scaleUnit || 'miles'} placeholder="miles, km, or leagues" />
          </label>
        </div>
        <p className="notice">The ruler uses this width to convert drawn routes into travel distance.</p>
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Save scale</button>
        </div>
      </form>
    </MapDialog>
  )
}

function RenameDialog({ map, onClose, onSave }) {
  function submit(event) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') || '').trim()
    if (name) onSave(name)
  }
  return (
    <MapDialog id="map-rename" title="Rename map" onClose={onClose}>
      <form onSubmit={submit}>
        <label>Map name<input name="name" defaultValue={map.name} autoFocus required /></label>
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Save name</button>
        </div>
      </form>
    </MapDialog>
  )
}

function AzgaarImportDialog({ extracted, existingNames, onClose, onImport }) {
  const capitals = extracted.burgs.filter(burg => burg.capital)
  const [burgs, setBurgs] = useState(() => new Set((capitals.length ? capitals : extracted.burgs).map(burg => burg.name)))
  const [states, setStates] = useState(() => new Set(extracted.states.map(state => state.name)))
  const [markers, setMarkers] = useState(() => new Set())
  const [stateType, setStateType] = useState('Factions')

  function toggle(set, setter, name) {
    setter(previous => {
      const next = new Set(previous)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  function submit(event) {
    event.preventDefault()
    onImport({
      burgs: extracted.burgs.filter(burg => burgs.has(burg.name)),
      states: extracted.states.filter(state => states.has(state.name)),
      markers: extracted.markers.filter(marker => markers.has(marker.name)),
      stateType,
    })
  }

  return (
    <MapDialog id="azgaar-import" title="Import Azgaar places and states" onClose={onClose} wide>
      <form onSubmit={submit}>
        <p className="notice">Chosen burgs become Places and landscape entries with pins at their map coordinates. States become encyclopedia entries you can pin later.</p>
        <label>State entries as
          <select value={stateType} onChange={event => setStateType(event.target.value)}>
            <option>Factions</option>
            <option>Politics and law</option>
          </select>
        </label>
        <div className="azgaar-checklists">
          <fieldset>
            <legend>Burgs and capitals</legend>
            {extracted.burgs.length ? extracted.burgs.map(burg => (
              <label className="check-field" key={`${burg.name}-${burg.xPct}-${burg.yPct}`}>
                <input type="checkbox" checked={burgs.has(burg.name)} onChange={() => toggle(burgs, setBurgs, burg.name)} />
                <span>{burg.name}{burg.capital ? ' · capital' : ''}{burg.stateName ? ` · ${burg.stateName}` : ''}
                  {existingNames.has(burg.name.toLowerCase()) ? ' · already in encyclopedia' : ''}</span>
              </label>
            )) : <p className="empty">No burgs were found in this save.</p>}
          </fieldset>
          <fieldset>
            <legend>States</legend>
            {extracted.states.length ? extracted.states.map(state => (
              <label className="check-field" key={state.name}>
                <input type="checkbox" checked={states.has(state.name)} onChange={() => toggle(states, setStates, state.name)} />
                <span>{state.fullName || state.name}{state.form ? ` · ${state.form}` : ''}
                  {existingNames.has(state.name.toLowerCase()) ? ' · already in encyclopedia' : ''}</span>
              </label>
            )) : <p className="empty">No states were found in this save.</p>}
          </fieldset>
          <fieldset>
            <legend>Markers</legend>
            {extracted.markers.length ? extracted.markers.map(marker => (
              <label className="check-field" key={`${marker.name}-${marker.xPct}`}>
                <input type="checkbox" checked={markers.has(marker.name)} onChange={() => toggle(markers, setMarkers, marker.name)} />
                <span>{marker.name}{marker.type ? ` · ${marker.type}` : ''}</span>
              </label>
            )) : <p className="empty">No markers were found in this save.</p>}
          </fieldset>
        </div>
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!burgs.size && !states.size && !markers.size}>Import selected</button>
        </div>
      </form>
    </MapDialog>
  )
}

export default function WorldMap({
  archive, openEntry, onUpdateMaps, onImportAzgaarEntities, notify,
  onUpload, onRemove, onPin,
}) {
  const maps = useMemo(() => mapsFromArchive(archive), [archive])
  const [activeId, setActiveId] = useState(maps[0]?.id ?? null)
  const active = maps.find(map => map.id === activeId) ?? maps[0] ?? null
  const [reading, setReading] = useState(false)
  const [tool, setTool] = useState('pan')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [selectedPinId, setSelectedPinId] = useState(null)
  const [pinDraft, setPinDraft] = useState(null)
  const [editingPin, setEditingPin] = useState(null)
  const [movingPinId, setMovingPinId] = useState(null)
  const [measurePoints, setMeasurePoints] = useState([])
  const [scaleOpen, setScaleOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [imageSize, setImageSize] = useState({ width: 1, height: 1 })
  const fileInput = useRef(null)
  const addMapInput = useRef(null)
  const viewport = useRef(null)
  const cardRef = useRef(null)
  const drag = useRef(null)
  const pendingUpload = useRef('replace')
  const [cardBox, setCardBox] = useState(null)

  useEffect(() => {
    if (!maps.length) setActiveId(null)
    else if (!maps.some(map => map.id === activeId)) setActiveId(maps[0].id)
  }, [maps, activeId])

  useEffect(() => {
    const view = viewport.current
    if (!view) return
    function handleWheel(event) {
      event.preventDefault()
      onWheel(event)
    }
    function handleKey(event) {
      if (event.key === 'Escape') {
        setSelectedPinId(null)
        setMovingPinId(null)
      }
    }
    view.addEventListener('wheel', handleWheel, { passive: false })
    window.addEventListener('keydown', handleKey)
    return () => {
      view.removeEventListener('wheel', handleWheel)
      window.removeEventListener('keydown', handleKey)
    }
  })

  const entriesById = useMemo(() => new Map(archive.entries.map(entry => [entry.id, entry])), [archive.entries])
  const existingNames = useMemo(() => new Set(archive.entries.map(entry => entry.name.toLowerCase())), [archive.entries])
  const selectedPin = active?.pins.find(pin => pin.pinId === selectedPinId) ?? null
  const selectedEntry = selectedPin ? entriesById.get(selectedPin.id) : null
  const filteredPins = (active?.pins ?? []).filter(pin => {
    const entry = entriesById.get(pin.id)
    if (!entry) return false
    const haystack = [entry.name, entry.type, pin.note, pin.category].join(' ').toLowerCase()
    return haystack.includes(query.toLowerCase()) && (!category || (pin.category || entry.type) === category)
  })

  const extracted = active?.extracted
  const canImport = Boolean(extracted && (extracted.burgs?.length || extracted.states?.length || extracted.markers?.length))

  function commit(nextMaps, message) {
    const saved = persistableMaps(nextMaps)
    if (onUpdateMaps) {
      onUpdateMaps(saved)
      if (message) notify?.(message)
      return
    }
    const current = saved.find(map => map.id === (active?.id ?? saved[0]?.id)) ?? saved[0]
    if (!saved.length) {
      onRemove?.()
      return
    }
    if (onUpload && current) {
      onUpload({
        src: current.src, source: current.source, name: current.name, era: current.era,
        year: current.year, description: current.description, extracted: current.extracted,
      })
    }
    if (message) notify?.(message)
  }

  function updateActive(patch, message) {
    if (!active) return
    commit(maps.map(map => map.id === active.id ? { ...map, ...patch } : map), message)
  }

  async function readFile(file) {
    if (file.size > 50_000_000) throw new Error('This map file is over 50 MB. Export a smaller map image from Azgaar and try again.')
    const isAzgaar = file.name.toLowerCase().endsWith('.map')
    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')
    const details = isAzgaar ? readAzgaarMap(await file.text()) : null
    const source = details?.svg ?? (isSvg ? sanitizeSvg(await file.text()) : file)
    const blob = source instanceof Blob ? source : new Blob([source], { type: 'image/svg+xml' })
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(new Error('Could not read that file.'))
      reader.readAsDataURL(blob)
    })
    const image = new Image()
    image.src = dataUrl
    await image.decode()
    const extractedEntities = details?.extracted
    const scaleWidth = extractedEntities?.width && extractedEntities?.distanceScale
      ? extractedEntities.width * extractedEntities.distanceScale : 0
    return {
      id: uid(),
      name: uniqueMapName(details?.name || file.name.replace(/\.[^.]+$/, '') || 'Untitled map'),
      src: dataUrl,
      source: details ? 'Azgaar' : isSvg ? 'SVG' : 'Image',
      era: details?.era || '',
      year: details?.year ?? '',
      description: details?.description || '',
      scaleWidth,
      scaleUnit: extractedEntities?.distanceUnit || 'miles',
      extracted: extractedEntities,
      pins: [],
    }
  }

  async function upload(event, mode) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setReading(true)
    try {
      const next = await readFile(file)
      if (mode === 'add' || !maps.length) {
        commit([...maps, next], next.source === 'Azgaar' ? `Imported ${next.name}.` : 'Map image uploaded.')
        setActiveId(next.id)
      } else if (active) {
        commit(maps.map(map => map.id === active.id ? { ...next, id: active.id, pins: active.pins } : map),
          next.source === 'Azgaar' ? `Imported ${next.name}.` : 'Map image uploaded.')
      }
      if (next.extracted && (next.extracted.burgs.length || next.extracted.states.length || next.extracted.markers.length)) {
        setImportOpen(true)
      }
      requestAnimationFrame(() => fitMap())
    } catch (error) {
      notify?.(error instanceof Error ? error.message : 'Could not open this map file. Choose a different file and try again.')
    } finally {
      setReading(false)
    }
  }

  function fitMap(width = imageSize.width, height = imageSize.height) {
    const view = viewport.current
    if (!view || !width) return
    const scale = Math.min(view.clientWidth / width, view.clientHeight / height)
    setZoom(scale)
    setPan({
      x: (view.clientWidth - width * scale) / 2,
      y: (view.clientHeight - height * scale) / 2,
    })
  }

  function uniqueMapName(base) {
    const stem = base || 'Untitled map'
    if (!maps.some(map => map.name === stem)) return stem
    let index = 2
    while (maps.some(map => map.name === `${stem} ${index}`)) index += 1
    return `${stem} ${index}`
  }

  useLayoutEffect(() => {
    const view = viewport.current
    const card = cardRef.current
    if (!view || !card || !selectedPin) {
      setCardBox(null)
      return
    }
    const pinX = pan.x + selectedPin.x / 100 * imageSize.width * zoom
    const pinY = pan.y + selectedPin.y / 100 * imageSize.height * zoom
    const width = card.offsetWidth
    const height = card.offsetHeight
    const left = clamp(pinX - width / 2, 8, Math.max(8, view.clientWidth - width - 8))
    const pinLift = 68 * clamp(1 / Math.sqrt(zoom), 0.72, 1.28)
    let top = pinY - pinLift - height - 10
    if (top < 8) top = pinY + 10
    if (top + height > view.clientHeight - 8) {
      const above = pinY - pinLift - height - 10
      top = above >= 8 ? above : Math.max(8, view.clientHeight - height - 8)
    }
    setCardBox(previous => previous && previous.left === left && previous.top === top ? previous : { left, top })
  }, [selectedPin?.pinId, selectedPin?.x, selectedPin?.y, pan.x, pan.y, zoom, imageSize.width, imageSize.height])

  function zoomAt(nextZoom, clientX, clientY) {
    const view = viewport.current
    if (!view) return
    const rect = view.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    const zoomed = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM)
    const ratio = zoomed / zoom
    setPan({ x: x - (x - pan.x) * ratio, y: y - (y - pan.y) * ratio })
    setZoom(zoomed)
  }

  function mapPoint(event) {
    const view = viewport.current
    const rect = view.getBoundingClientRect()
    const x = (event.clientX - rect.left - pan.x) / zoom
    const y = (event.clientY - rect.top - pan.y) / zoom
    return {
      x: clamp(100 * x / imageSize.width, 0, 100),
      y: clamp(100 * y / imageSize.height, 0, 100),
    }
  }

  function centerOn(pin) {
    const view = viewport.current
    if (!view) return
    const x = pin.x / 100 * imageSize.width
    const y = pin.y / 100 * imageSize.height
    setPan({
      x: view.clientWidth / 2 - x * zoom,
      y: view.clientHeight / 2 - y * zoom,
    })
    setSelectedPinId(pin.pinId)
  }

  function onWheel(event) {
    if (!active) return
    event.preventDefault()
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
    zoomAt(zoom * factor, event.clientX, event.clientY)
  }

  function onPointerDown(event) {
    if (!active || event.button) return
    if (event.target.closest('.map-pin, .pin-card, .map-zoom-controls, button, a, input, select')) return
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
      pinId: movingPinId,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event) {
    const session = drag.current
    if (!session) return
    const dx = event.clientX - session.x
    const dy = event.clientY - session.y
    if (Math.hypot(dx, dy) > 3) session.moved = true
    if (session.pinId) return
    if (tool === 'pan' || session.moved) setPan({ x: session.panX + dx, y: session.panY + dy })
  }

  function onPointerUp(event) {
    const session = drag.current
    drag.current = null
    if (!session || !active) return
    const point = mapPoint(event)
    if (session.pinId) {
      updateActive({
        pins: active.pins.map(pin => pin.pinId === session.pinId ? { ...pin, ...point } : pin),
      })
      setMovingPinId(null)
      return
    }
    if (session.moved) return
    if (tool === 'measure') {
      setMeasurePoints(points => [...points, point])
      return
    }
    if (tool === 'pin') {
      setPinDraft(point)
      return
    }
    setSelectedPinId(null)
  }

  function savePin(pin) {
    if (!active) return
    const exists = active.pins.some(item => item.pinId === pin.pinId)
    const pins = exists ? active.pins.map(item => item.pinId === pin.pinId ? pin : item) : [...active.pins, pin]
    if (!onUpdateMaps && !exists && onPin) onPin({ id: pin.id, x: pin.x, y: pin.y })
    else updateActive({ pins })
    setPinDraft(null)
    setEditingPin(null)
    setSelectedPinId(pin.pinId)
  }

  function importEntities({ burgs, states, markers, stateType }) {
    if (!active) return
    const entries = []
    const pins = []
    const era = active.era || ''
    for (const burg of burgs) {
      const existing = archive.entries.find(entry => entry.name.toLowerCase() === burg.name.toLowerCase())
      const id = existing?.id || uid()
      if (!existing) {
        entries.push({
          id, name: burg.name, type: PLACE_TYPE, status: 'Draft', era, region: burg.stateName || '',
          description: [
            burg.capital ? `${burg.name} is a capital${burg.stateName ? ` of ${burg.stateName}` : ''}.` : `${burg.name} is a settlement${burg.stateName ? ` in ${burg.stateName}` : ''}.`,
            burg.cultureName && `Culture: ${burg.cultureName}.`,
            burg.population ? `Population about ${burg.population}.` : '',
            [burg.port && 'port', burg.citadel && 'citadel', burg.walls && 'walls'].filter(Boolean).join(', '),
          ].filter(Boolean).join(' '),
          notes: '', date: '', aliases: [], questions: [], relations: [], updated: Date.now(),
        })
      }
      pins.push({
        pinId: uid(), id, x: burg.xPct, y: burg.yPct,
        note: burg.capital ? 'Capital' : '', category: PLACE_TYPE,
      })
    }
    for (const state of states) {
      if (archive.entries.some(entry => entry.name.toLowerCase() === state.name.toLowerCase())) continue
      entries.push({
        id: uid(), name: state.name, type: stateType, status: 'Draft', era, region: '',
        description: `${state.fullName || state.name}${state.form ? ` is a ${state.form.toLowerCase()}` : ''}${state.burgsCount ? ` with ${state.burgsCount} recorded settlements` : ''}.`,
        notes: '', date: '', aliases: state.fullName && state.fullName !== state.name ? [state.fullName] : [],
        questions: [], relations: [], updated: Date.now(),
      })
    }
    for (const marker of markers) {
      const existing = archive.entries.find(entry => entry.name.toLowerCase() === marker.name.toLowerCase())
      const id = existing?.id || uid()
      if (!existing) {
        entries.push({
          id, name: marker.name, type: PLACE_TYPE, status: 'Draft', era, region: '',
          description: marker.type ? `${marker.name} is marked on the Azgaar map as ${marker.type}.` : `${marker.name} is marked on the Azgaar map.`,
          notes: '', date: '', aliases: [], questions: [], relations: [], updated: Date.now(),
        })
      }
      pins.push({ pinId: uid(), id, x: marker.xPct, y: marker.yPct, note: marker.type || '', category: PLACE_TYPE })
    }

    if (onImportAzgaarEntities) onImportAzgaarEntities({ entries, pins, mapId: active.id })
    else {
      updateActive({ pins: [...active.pins, ...pins] })
      notify?.('Imported pins onto this map. Connect onImportAzgaarEntities to also create encyclopedia entries.')
    }
    setImportOpen(false)
    if (!onImportAzgaarEntities) {
      notify?.(`Imported ${pins.length} ${pins.length === 1 ? 'pin' : 'pins'}.`)
    }
  }

  const route = measurePoints.map(point => `${point.x},${point.y}`).join(' ')
  const routeDistance = measurePoints.slice(1).reduce((total, point, index) => {
    const previous = measurePoints[index]
    const dx = (point.x - previous.x) / 100 * (active?.scaleWidth || 0)
    const dy = (point.y - previous.y) / 100 * (active?.scaleWidth || 0) * (imageSize.height / imageSize.width)
    return total + Math.hypot(dx, dy)
  }, 0)
  const pinScale = clamp(1 / Math.sqrt(zoom), 0.72, 1.28)

  return (
    <div className="world-map">
      <div className="pagehead">
        <div>
          <h1>Map</h1>
          <p>Keep world, regional, and city maps, then pin encyclopedia entries onto the drawing.</p>
        </div>
      </div>

      <div className="map-switcher" role="tablist" aria-label="Maps">
        {maps.map(map => (
          <button key={map.id} role="tab" aria-selected={map.id === active?.id}
            className={map.id === active?.id ? 'map-tab active' : 'map-tab'}
            onClick={() => { setActiveId(map.id); setSelectedPinId(null); setMeasurePoints([]) }}>
            {map.name}
          </button>
        ))}
        <button className="btn" onClick={() => { pendingUpload.current = 'add'; addMapInput.current.click() }}>+ Add map</button>
        {active && <button className="btn" onClick={() => setRenameOpen(true)}>Rename</button>}
        {active && <button className="btn danger" onClick={() => {
          if (!window.confirm(`Delete ${active.name} and its pins?`)) return
          const next = maps.filter(map => map.id !== active.id)
          commit(next, 'Map deleted.')
          setActiveId(next[0]?.id ?? null)
        }}>Delete map</button>}
      </div>

      <div className="map-toolbar">
        <input type="file" accept="image/*,.svg,.map" hidden ref={fileInput}
          onChange={event => upload(event, pendingUpload.current)} />
        <input type="file" accept="image/*,.svg,.map" hidden ref={addMapInput}
          onChange={event => upload(event, 'add')} />
        <button className="btn primary" disabled={reading} onClick={() => {
          pendingUpload.current = active ? 'replace' : 'add'
          fileInput.current.click()
        }}>{active ? 'Replace map' : 'Upload map'}</button>
        <button className={tool === 'pan' ? 'btn primary' : 'btn'} onClick={() => setTool('pan')}>Pan</button>
        <button className={tool === 'pin' ? 'btn primary' : 'btn'} disabled={!active || !archive.entries.length}
          onClick={() => setTool('pin')}>Pin</button>
        <button className={tool === 'measure' ? 'btn primary' : 'btn'} disabled={!active}
          onClick={() => { setTool(tool === 'measure' ? 'pan' : 'measure'); setMeasurePoints([]) }}>Measure</button>
        <button className="btn" disabled={!active} onClick={() => setScaleOpen(true)}>Scale</button>
        {canImport && <button className="btn" onClick={() => setImportOpen(true)}>Import Azgaar places & states</button>}
        <div className="map-zoom-controls" role="group" aria-label="Map zoom">
          <button className="btn" disabled={!active} aria-label="Zoom out" onClick={() => zoomAt(zoom / 1.2, viewport.current.getBoundingClientRect().left + viewport.current.clientWidth / 2, viewport.current.getBoundingClientRect().top + viewport.current.clientHeight / 2)}>−</button>
          <button className="btn" disabled={!active} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}>Reset</button>
          <button className="btn" disabled={!active} aria-label="Zoom in" onClick={() => zoomAt(zoom * 1.2, viewport.current.getBoundingClientRect().left + viewport.current.clientWidth / 2, viewport.current.getBoundingClientRect().top + viewport.current.clientHeight / 2)}>+</button>
          <button className="btn" disabled={!active} onClick={() => fitMap()}>Fit</button>
        </div>
      </div>

      <p className="notice map-hint">Supported: image, SVG, and Azgaar .map files. Drag to pan, scroll to zoom toward the cursor, and use Pin or Measure from the toolbar.</p>
      {reading && <p className="notice" role="status">Opening map…</p>}
      {active?.source === 'Azgaar' && (
        <section className="map-details" aria-label="Imported Azgaar map details">
          <div>
            <strong>{active.name || 'Azgaar map'}</strong>
            {(active.era || active.year) && <small>{[active.era, active.year].filter(Boolean).join(' · ')}</small>}
          </div>
          {active.description && <p>{active.description}</p>}
        </section>
      )}

      <div className="map-workspace">
        <div className={tool === 'pin' || tool === 'measure' ? 'map-viewport placing' : 'map-viewport'}
          ref={viewport} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={onPointerUp} onPointerCancel={() => { drag.current = null }}>
          {active ? (
            <div className="map-stage" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
              <img src={active.src} alt={active.name ? `Map of ${active.name}` : 'Uploaded map'}
                draggable="false" onLoad={event => {
                  const width = event.currentTarget.naturalWidth || 1
                  const height = event.currentTarget.naturalHeight || 1
                  setImageSize({ width, height })
                  requestAnimationFrame(() => fitMap(width, height))
                }} />
              {tool === 'measure' && measurePoints.length > 0 && (
                <svg className="map-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <polyline points={route} />
                  {measurePoints.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="0.7" />)}
                </svg>
              )}
              {active.pins.map(pin => {
                const entry = entriesById.get(pin.id)
                if (!entry) return null
                const color = CATEGORY_COLORS[pin.category || entry.type] || CATEGORY_COLORS[PLACE_TYPE]
                return (
                  <button key={pin.pinId} className={selectedPinId === pin.pinId ? 'map-pin selected' : 'map-pin'}
                    title={entry.name} style={{
                      left: `${pin.x}%`, top: `${pin.y}%`,
                      '--pin-color': color,
                      transform: `translate(-50%, -100%) scale(${pinScale})`,
                    }}
                    onClick={event => { event.stopPropagation(); setSelectedPinId(pin.pinId) }}
                    onDoubleClick={event => { event.stopPropagation(); openEntry(entry.id) }}
                    onPointerDown={event => {
                      if (movingPinId !== pin.pinId) return
                      event.stopPropagation()
                      drag.current = { pointerId: event.pointerId, pinId: pin.pinId, x: event.clientX, y: event.clientY, moved: false }
                      event.currentTarget.setPointerCapture(event.pointerId)
                    }}
                    onPointerMove={event => {
                      if (drag.current?.pinId !== pin.pinId) return
                      const point = mapPoint(event)
                      updateActive({ pins: active.pins.map(item => item.pinId === pin.pinId ? { ...item, ...point } : item) })
                    }}
                    onPointerUp={() => { if (movingPinId === pin.pinId) setMovingPinId(null) }}>
                    <span className="map-pin-mark" aria-hidden="true" />
                    <span className="map-pin-label">{entry.name}</span>
                  </button>
                )
              })}
            </div>
          ) : <p className="empty">No map yet. Upload an image, SVG, or Azgaar .map save to start placing pins.</p>}

          {selectedPin && selectedEntry && (
            <aside className="pin-card" ref={cardRef}
              style={cardBox ? { left: cardBox.left, top: cardBox.top } : { visibility: 'hidden' }}
              onPointerDown={event => event.stopPropagation()}>
              <p className="eyebrow">{selectedEntry.type} · {selectedEntry.status}</p>
              <h2>{selectedEntry.name}</h2>
              <p>{(selectedEntry.description || 'No description yet.').slice(0, 180)}{selectedEntry.description?.length > 180 ? '…' : ''}</p>
              {selectedPin.note && <p className="pin-note">{selectedPin.note}</p>}
              <div className="pin-card-actions">
                <button className="btn primary" onClick={() => openEntry(selectedEntry.id)}>Open entry</button>
                <button className="btn" onClick={() => setMovingPinId(selectedPin.pinId)}>Move pin</button>
                <button className="btn" onClick={() => setEditingPin(selectedPin)}>Edit pin</button>
                <button className="btn danger" onClick={() => {
                  updateActive({ pins: active.pins.filter(pin => pin.pinId !== selectedPin.pinId) })
                  setSelectedPinId(null)
                }}>Remove pin</button>
              </div>
            </aside>
          )}
        </div>

        <aside className="map-sidebar">
          <h2>Pins</h2>
          <label>Search pins
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, type, or note" />
          </label>
          <label>Category
            <select value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {types.map(type => <option key={type}>{type}</option>)}
            </select>
          </label>
          <div className="pin-list">
            {filteredPins.length ? filteredPins.map(pin => {
              const entry = entriesById.get(pin.id)
              return (
                <button key={pin.pinId} className={selectedPinId === pin.pinId ? 'pin-list-item active' : 'pin-list-item'}
                  onClick={() => centerOn(pin)}>
                  <span className="pin-swatch" style={{ background: CATEGORY_COLORS[pin.category || entry.type] }} />
                  <span><strong>{entry.name}</strong><small>{pin.category || entry.type}</small></span>
                </button>
              )
            }) : <p className="empty">{active?.pins.length ? 'No pins match this filter.' : 'No pins on this map yet.'}</p>}
          </div>
          {tool === 'measure' && (
            <section className="measure-readout" aria-live="polite">
              <h2>Travel ruler</h2>
              {active?.scaleWidth
                ? <>
                  <p>{measurePoints.length < 2 ? 'Click two or more points on the map.' : formatDistance(routeDistance, active.scaleUnit)}</p>
                  {measurePoints.length >= 2 && TRAVEL.map(mode => (
                    <p key={mode.id}>{mode.label}: {formatDays(milesFor(routeDistance, active.scaleUnit) / mode.milesPerDay)}</p>
                  ))}
                </>
                : <p>Set the map width scale to measure distance.</p>}
              <button className="btn" onClick={() => setMeasurePoints([])}>Clear route</button>
            </section>
          )}
        </aside>
      </div>

      {movingPinId && <p className="notice">Drag the selected pin to a new place, then release.</p>}
      {pinDraft && <PinDialog entries={archive.entries} position={pinDraft} onClose={() => setPinDraft(null)} onSave={savePin} />}
      {editingPin && <PinDialog entries={archive.entries} position={editingPin} initial={editingPin}
        onClose={() => setEditingPin(null)} onSave={savePin} />}
      {scaleOpen && active && <ScaleDialog map={active} onClose={() => setScaleOpen(false)}
        onSave={scale => { updateActive(scale); setScaleOpen(false) }} />}
      {renameOpen && active && <RenameDialog map={active} onClose={() => setRenameOpen(false)}
        onSave={name => { updateActive({ name }); setRenameOpen(false) }} />}
      {importOpen && extracted && (
        <AzgaarImportDialog extracted={extracted} existingNames={existingNames}
          onClose={() => setImportOpen(false)} onImport={importEntities} />
      )}
    </div>
  )
}
