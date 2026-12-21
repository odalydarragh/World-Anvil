import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { types } from './data'
import { readAzgaarMap, sanitizeSvg } from './azgaar'
import './map.css'

/**
 * WorldMap prop contract
 *
 * Preferred:
 *   archive, openEntry, notify
 *   onUpdateMaps(nextMaps) — always an array, never an updater function
 *   onImportAzgaarEntities({ entries, pins, mapId })
 *   focusEntryId, focusRequestKey — optional deep link; re-runs when the key changes
 *   onQuickCreateEntry({ name, type }) => entry | id — optional stay-on-map create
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
const SCALE_ERROR = 'Enter a map width greater than 0.'

function uid() {
  return crypto.randomUUID()
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function isReadyMapSrc(src) {
  return typeof src === 'string' && src.length > 0 && !src.startsWith('idb:')
}

// Fit on a large map is often below 0.35. A fixed floor then makes Zoom Out
// clamp upward. Keep the floor at or under half of the fitted scale.
function minZoomFor(fitZoom) {
  const fit = Number.isFinite(fitZoom) && fitZoom > 0 ? fitZoom : 1
  return Math.min(0.35, fit * 0.5)
}

function entryIdOf(pin) {
  return pin?.entryId || pin?.id || ''
}

function createdId(created) {
  if (typeof created === 'string' && created) return created
  if (typeof created === 'number' && Number.isFinite(created)) return String(created)
  if (created && typeof created === 'object' && created.id != null && created.id !== '') return String(created.id)
  return ''
}

function useMaxWidth(px) {
  const query = `(max-width: ${px}px)`
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setMatches(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])
  return matches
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

function PinDialog({ entries, position, initial, onClose, onSave, onQuickCreateEntry }) {
  const grouped = useMemo(() => types.map(type => [type, entries.filter(entry => entry.type === type)]).filter(([, list]) => list.length), [entries])
  const defaultType = entries.some(entry => entry.type === PLACE_TYPE) ? PLACE_TYPE : ''
  const [typeFilter, setTypeFilter] = useState(initial?.category || defaultType)
  const canCreate = Boolean(onQuickCreateEntry) && !initial
  const [createMode, setCreateMode] = useState(() => canCreate && entries.length === 0)
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState('')
  const alive = useRef(true)
  const visible = typeFilter ? entries.filter(entry => entry.type === typeFilter) : entries
  useEffect(() => () => { alive.current = false }, [])

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const values = new FormData(event.currentTarget)
    if (createMode) {
      const name = String(values.get('name') || '').trim()
      const type = String(values.get('type') || PLACE_TYPE)
      const note = String(values.get('note') || '').trim()
      if (!name || !onQuickCreateEntry) return
      setSaving(true)
      setCreateError('')
      try {
        const created = await onQuickCreateEntry({ name, type })
        if (!alive.current) return
        const id = createdId(created)
        if (!id) {
          setCreateError('Could not create that place. Try again.')
          return
        }
        const category = created && typeof created === 'object' && created.type ? created.type : type
        onSave({
          pinId: initial?.pinId || uid(),
          id,
          x: Number(values.get('x')),
          y: Number(values.get('y')),
          note,
          category,
        })
      } catch (error) {
        if (!alive.current) return
        setCreateError(error instanceof Error && error.message ? error.message : 'Could not create that place.')
      } finally {
        if (alive.current) setSaving(false)
      }
      return
    }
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
    <MapDialog id="map-pin-editor" title={createMode ? 'Create a place and pin it' : initial ? 'Edit map pin' : 'Place a map pin'} onClose={onClose}>
      <form onSubmit={submit}>
        {canCreate && (
          <div className="pin-create-switch" role="group" aria-label="How to place this pin">
            <button type="button" className="btn" aria-pressed={!createMode} onClick={() => setCreateMode(false)}>Existing entry</button>
            <button type="button" className="btn" aria-pressed={createMode} onClick={() => setCreateMode(true)}>+ Create new place & pin it</button>
          </div>
        )}
        <div className="formgrid">
          {createMode ? (
            <>
              <label className="wide">Place name
                <input name="name" required autoFocus placeholder="Name of the place" autoComplete="off" />
              </label>
              <label className="wide">Type
                <select name="type" defaultValue={PLACE_TYPE}>
                  {types.map(type => <option key={type}>{type}</option>)}
                </select>
              </label>
            </>
          ) : (
            <>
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
            </>
          )}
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
        {!createMode && !entries.length && <p className="notice">Add an encyclopedia entry before placing a pin.</p>}
        {createError && <p className="field-error" role="alert">{createError}</p>}
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={saving || (!createMode && !entries.length)}>
            {createMode ? 'Create & pin' : initial ? 'Save pin' : 'Add pin'}
          </button>
        </div>
      </form>
    </MapDialog>
  )
}

function ScaleDialog({ map, onClose, onSave }) {
  const [error, setError] = useState('')
  function validate(input) {
    const raw = String(input.value ?? '').trim()
    const value = Number(raw)
    if (!raw || !Number.isFinite(value) || value <= 0) {
      input.setCustomValidity(SCALE_ERROR)
      setError(SCALE_ERROR)
      return null
    }
    input.setCustomValidity('')
    setError('')
    return value
  }
  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const input = form.elements.scaleWidth
    const scaleWidth = validate(input)
    if (scaleWidth == null) {
      input.reportValidity()
      return
    }
    onSave({
      scaleWidth,
      scaleUnit: String(new FormData(form).get('scaleUnit') || 'miles').trim() || 'miles',
    })
  }
  return (
    <MapDialog id="map-scale" title="Map scale" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="formgrid">
          <label>Width of this map
            <input name="scaleWidth" type="number" min="0" step="any" inputMode="decimal"
              defaultValue={map.scaleWidth > 0 ? map.scaleWidth : ''}
              placeholder="e.g. 1200" autoFocus required
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'map-scale-width-error' : undefined}
              onInput={event => {
                const input = event.currentTarget
                const value = Number(input.value)
                if (String(input.value).trim() && Number.isFinite(value) && value > 0) {
                  input.setCustomValidity('')
                  setError('')
                }
              }} />
          </label>
          <label>Unit
            <input name="scaleUnit" defaultValue={map.scaleUnit || 'miles'} placeholder="miles, km, or leagues" />
          </label>
        </div>
        <p className="notice">The ruler uses this width to convert drawn routes into travel distance.</p>
        {error && <p id="map-scale-width-error" className="field-error" role="alert">{error}</p>}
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
  focusEntryId, focusRequestKey, onQuickCreateEntry,
}) {
  const maps = useMemo(() => mapsFromArchive(archive), [archive])
  const [activeId, setActiveId] = useState(maps[0]?.id ?? null)
  const active = maps.find(map => map.id === activeId) ?? maps[0] ?? null
  const [reading, setReading] = useState(false)
  const [tool, setTool] = useState('pan')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [fitZoom, setFitZoom] = useState(1)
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
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 })
  const [smoothing, setSmoothing] = useState(false)
  const [cardBox, setCardBox] = useState(null)
  const narrow = useMaxWidth(640)
  const fileInput = useRef(null)
  const addMapInput = useRef(null)
  const viewport = useRef(null)
  const cardRef = useRef(null)
  const drag = useRef(null)
  const pendingUpload = useRef('replace')
  const mapsRef = useRef(maps)
  const activeIdRef = useRef(activeId)
  const onUpdateMapsRef = useRef(onUpdateMaps)
  const notifyRef = useRef(notify)
  const onUploadRef = useRef(onUpload)
  const onRemoveRef = useRef(onRemove)
  const onPinRef = useRef(onPin)
  const zoomRef = useRef(zoom)
  const panRef = useRef(pan)
  const fitZoomRef = useRef(fitZoom)
  const imageSizeRef = useRef(imageSize)
  const mountedRef = useRef(true)
  const activeUploadId = useRef(0)
  const focusTargetRef = useRef(null)
  const handledFocus = useRef('')
  const loadedSizeRef = useRef({ mapId: '', src: '', width: 0, height: 0 })
  const viewGenRef = useRef(0)
  const smoothTimer = useRef(0)
  const smoothingRef = useRef(false)
  const centerOnPinRef = useRef(() => {})
  const zoomAtRef = useRef(() => {})
  const mapIdentity = `${active?.id ?? ''}::${active?.src ?? ''}`
  const [trackedIdentity, setTrackedIdentity] = useState(mapIdentity)

  mapsRef.current = maps
  activeIdRef.current = active?.id ?? activeId
  onUpdateMapsRef.current = onUpdateMaps
  notifyRef.current = notify
  onUploadRef.current = onUpload
  onRemoveRef.current = onRemove
  onPinRef.current = onPin
  zoomRef.current = zoom
  panRef.current = pan
  fitZoomRef.current = fitZoom
  imageSizeRef.current = imageSize
  smoothingRef.current = smoothing

  if (trackedIdentity !== mapIdentity) {
    setTrackedIdentity(mapIdentity)
    setImageSize({ width: 0, height: 0 })
    loadedSizeRef.current = { mapId: '', src: '', width: 0, height: 0 }
  }

  const mapReady = isReadyMapSrc(active?.src)
  const mapInteractive = mapReady && imageSize.width > 0
  const minZoom = minZoomFor(fitZoom)

  useEffect(() => {
    if (!maps.length) {
      activeIdRef.current = null
      setActiveId(null)
    } else if (!maps.some(map => map.id === activeId)) {
      activeIdRef.current = maps[0].id
      setActiveId(maps[0].id)
    }
  }, [maps, activeId])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      activeUploadId.current += 1
      window.clearTimeout(smoothTimer.current)
    }
  }, [])

  useEffect(() => {
    const view = viewport.current
    if (!view) return
    function handleWheel(event) {
      if (!isReadyMapSrc(mapsRef.current.find(map => map.id === activeIdRef.current)?.src) || imageSizeRef.current.width <= 0) return
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
      zoomAtRef.current(zoomRef.current * factor, event.clientX, event.clientY)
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
  }, [])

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
  const showPopover = Boolean(selectedPin && selectedEntry && imageSize.width > 0 && (narrow || !smoothing))

  const extracted = active?.extracted
  const canImport = Boolean(extracted && (extracted.burgs?.length || extracted.states?.length || extracted.markers?.length))

  function stopSmoothing() {
    window.clearTimeout(smoothTimer.current)
    if (!smoothingRef.current) return
    smoothingRef.current = false
    setSmoothing(false)
  }

  function bumpView() {
    viewGenRef.current += 1
  }

  function fitMap(width = imageSizeRef.current.width, height = imageSizeRef.current.height) {
    const view = viewport.current
    if (!mountedRef.current || !view || !width || !height || !view.clientWidth || !view.clientHeight) return false
    const scale = Math.min(view.clientWidth / width, view.clientHeight / height)
    const next = Number.isFinite(scale) && scale > 0 ? Math.min(MAX_ZOOM, scale) : 1
    bumpView()
    stopSmoothing()
    fitZoomRef.current = next
    zoomRef.current = next
    const nextPan = {
      x: (view.clientWidth - width * next) / 2,
      y: (view.clientHeight - height * next) / 2,
    }
    panRef.current = nextPan
    setFitZoom(next)
    setZoom(next)
    setPan(nextPan)
    return true
  }

  function centerOnPin(pin, width, height, { smooth = false, zoomToFit = false } = {}) {
    const view = viewport.current
    if (!mountedRef.current || !view || !pin || !width || !height || !view.clientWidth || !view.clientHeight) return false
    let nextZoom = zoomRef.current || 1
    if (zoomToFit) {
      const fit = Math.min(view.clientWidth / width, view.clientHeight / height)
      nextZoom = Number.isFinite(fit) && fit > 0 ? Math.min(MAX_ZOOM, fit) : 1
      fitZoomRef.current = nextZoom
      setFitZoom(nextZoom)
    }
    bumpView()
    const x = pin.x / 100 * width
    const y = pin.y / 100 * height
    const nextPan = {
      x: view.clientWidth / 2 - x * nextZoom,
      y: view.clientHeight / 2 - y * nextZoom,
    }
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animate = smooth && !reduceMotion
    zoomRef.current = nextZoom
    panRef.current = nextPan
    setZoom(nextZoom)
    setPan(nextPan)
    setSelectedPinId(pin.pinId)
    if (animate) {
      smoothingRef.current = true
      setSmoothing(true)
      window.clearTimeout(smoothTimer.current)
      smoothTimer.current = window.setTimeout(() => {
        if (!mountedRef.current) return
        smoothingRef.current = false
        setSmoothing(false)
      }, 340)
    } else {
      stopSmoothing()
    }
    return true
  }

  function zoomAt(nextZoom, clientX, clientY) {
    const view = viewport.current
    if (!view || !mountedRef.current) return
    const rect = view.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    const current = zoomRef.current || 1
    const zoomed = clamp(nextZoom, minZoomFor(fitZoomRef.current), MAX_ZOOM)
    if (Math.abs(zoomed - current) < 1e-6) return
    bumpView()
    stopSmoothing()
    const ratio = zoomed / current
    const nextPan = {
      x: x - (x - panRef.current.x) * ratio,
      y: y - (y - panRef.current.y) * ratio,
    }
    panRef.current = nextPan
    zoomRef.current = zoomed
    setPan(nextPan)
    setZoom(zoomed)
  }

  centerOnPinRef.current = centerOnPin
  zoomAtRef.current = zoomAt

  useLayoutEffect(() => {
    if (!focusEntryId) return
    const token = `${focusRequestKey ?? 0}:${focusEntryId}`
    if (handledFocus.current === token) return
    const list = mapsRef.current
    let match = null
    for (const map of list) {
      const pin = map.pins.find(item => entryIdOf(item) === focusEntryId)
      if (pin) {
        match = { mapId: map.id, pinId: pin.pinId }
        break
      }
    }
    if (!match) return
    handledFocus.current = token
    setTool('pan')
    setMeasurePoints([])
    setMovingPinId(null)
    setPinDraft(null)
    setSelectedPinId(match.pinId)
    const map = list.find(item => item.id === match.mapId)
    const loaded = loadedSizeRef.current
    if (activeIdRef.current !== match.mapId) {
      focusTargetRef.current = match
      bumpView()
      activeIdRef.current = match.mapId
      setActiveId(match.mapId)
      return
    }
    if (loaded.mapId === match.mapId && loaded.src === map?.src && loaded.width > 0 && isReadyMapSrc(map?.src)) {
      const pin = map.pins.find(item => item.pinId === match.pinId)
      focusTargetRef.current = null
      if (pin) centerOnPinRef.current(pin, loaded.width, loaded.height, { smooth: true })
      return
    }
    focusTargetRef.current = match
    bumpView()
  }, [focusEntryId, focusRequestKey, maps])

  useLayoutEffect(() => {
    const view = viewport.current
    const card = cardRef.current
    if (narrow || !view || !card || !selectedPin || !imageSize.width) {
      setCardBox(previous => previous === null ? previous : null)
      return
    }
    const pinX = pan.x + selectedPin.x / 100 * imageSize.width * zoom
    const pinY = pan.y + selectedPin.y / 100 * imageSize.height * zoom
    const width = card.offsetWidth
    const height = card.offsetHeight
    const left = clamp(pinX - width / 2, 8, Math.max(8, view.clientWidth - width - 8))
    const pinHeight = 64
    let top = pinY - pinHeight - height - 8
    if (top < 8) top = pinY + 12
    if (top + height > view.clientHeight - 8) {
      const above = pinY - pinHeight - height - 8
      top = above >= 8 ? above : Math.max(8, view.clientHeight - height - 8)
    }
    setCardBox(previous => previous && previous.left === left && previous.top === top ? previous : { left, top })
  }, [narrow, selectedPin, selectedPin?.x, selectedPin?.y, selectedPin?.note, selectedEntry?.description, selectedEntry?.tags, pan.x, pan.y, zoom, imageSize.width, imageSize.height, showPopover])

  function commit(nextMaps, message) {
    const saved = persistableMaps(nextMaps)
    const update = onUpdateMapsRef.current
    if (update) {
      update(saved)
      if (message) notifyRef.current?.(message)
      return
    }
    const current = saved.find(map => map.id === (activeIdRef.current ?? saved[0]?.id)) ?? saved[0]
    if (!saved.length) {
      onRemoveRef.current?.()
      return
    }
    if (onUploadRef.current && current) {
      onUploadRef.current({
        src: current.src, source: current.source, name: current.name, era: current.era,
        year: current.year, description: current.description, extracted: current.extracted,
      })
    }
    if (message) notifyRef.current?.(message)
  }

  function updateActive(patch, message) {
    const currentMaps = mapsRef.current
    const current = currentMaps.find(map => map.id === activeIdRef.current)
    if (!current) return
    commit(currentMaps.map(map => map.id === current.id ? { ...map, ...patch } : map), message)
  }

  function uniqueMapName(base, list = mapsRef.current, ignoreId = null) {
    const stem = (base || 'Untitled map').trim() || 'Untitled map'
    const taken = name => list.some(map => map.id !== ignoreId && map.name === name)
    if (!taken(stem)) return stem
    let index = 2
    while (taken(`${stem} ${index}`)) index += 1
    return `${stem} ${index}`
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
      name: (details?.name || file.name.replace(/\.[^.]+$/, '') || 'Untitled map').trim() || 'Untitled map',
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
    const input = event.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const uploadId = ++activeUploadId.current
    setReading(true)
    try {
      const next = await readFile(file)
      if (!mountedRef.current || uploadId !== activeUploadId.current) return
      const currentMaps = mapsRef.current
      const current = mode === 'replace' ? currentMaps.find(map => map.id === activeIdRef.current) ?? null : null
      next.name = uniqueMapName(next.name, currentMaps, current?.id ?? null)
      focusTargetRef.current = null
      bumpView()
      const message = next.source === 'Azgaar' ? `Imported ${next.name}.` : 'Map image uploaded.'
      if (!current) {
        commit([...currentMaps, next], message)
        activeIdRef.current = next.id
        setActiveId(next.id)
      } else {
        commit(currentMaps.map(map => map.id === current.id ? { ...next, id: current.id, pins: current.pins } : map), message)
      }
      const extractedEntities = next.extracted
      if (extractedEntities && (extractedEntities.burgs?.length || extractedEntities.states?.length || extractedEntities.markers?.length)) {
        setImportOpen(true)
      }
    } catch (error) {
      if (mountedRef.current && uploadId === activeUploadId.current) {
        notifyRef.current?.(error instanceof Error ? error.message : 'Could not open this map file. Choose a different file and try again.')
      }
    } finally {
      if (mountedRef.current && uploadId === activeUploadId.current) setReading(false)
    }
  }

  function openPicker(mode) {
    pendingUpload.current = mode
    const input = mode === 'add' ? addMapInput.current : fileInput.current
    input?.click()
  }

  function selectMap(id) {
    focusTargetRef.current = null
    bumpView()
    stopSmoothing()
    setSelectedPinId(null)
    setMeasurePoints([])
    setMovingPinId(null)
    setPinDraft(null)
    if (id === activeIdRef.current) return
    activeIdRef.current = id
    setActiveId(id)
  }

  function deleteActiveMap() {
    const currentMaps = mapsRef.current
    const current = currentMaps.find(map => map.id === activeIdRef.current)
    if (!current) return
    if (!window.confirm(`Delete ${current.name} and its pins?`)) return
    const next = currentMaps.filter(map => map.id !== current.id)
    focusTargetRef.current = null
    bumpView()
    commit(next, 'Map deleted.')
    const nextId = next[0]?.id ?? null
    activeIdRef.current = nextId
    setActiveId(nextId)
    setSelectedPinId(null)
    setMeasurePoints([])
    setMovingPinId(null)
  }

  function handleImageLoad(event, mapId) {
    if (!mountedRef.current || mapId !== activeIdRef.current) return
    const width = event.currentTarget.naturalWidth || event.currentTarget.width || 1
    const height = event.currentTarget.naturalHeight || event.currentTarget.height || 1
    const src = event.currentTarget.currentSrc || event.currentTarget.src
    loadedSizeRef.current = { mapId, src, width, height }
    imageSizeRef.current = { width, height }
    setImageSize({ width, height })
    const gen = viewGenRef.current
    const target = focusTargetRef.current
    if (target && target.mapId === mapId) {
      const pin = mapsRef.current.find(map => map.id === mapId)?.pins.find(item => item.pinId === target.pinId)
      focusTargetRef.current = null
      if (pin) {
        const placed = centerOnPin(pin, width, height, { smooth: false, zoomToFit: true })
        if (!placed) {
          requestAnimationFrame(() => {
            if (mountedRef.current && activeIdRef.current === mapId) centerOnPin(pin, width, height, { smooth: false, zoomToFit: true })
          })
        }
        return
      }
    }
    if (viewGenRef.current !== gen) return
    if (!fitMap(width, height)) {
      requestAnimationFrame(() => {
        if (mountedRef.current && activeIdRef.current === mapId && viewGenRef.current === gen) fitMap(width, height)
      })
    }
  }

  function mapPoint(event) {
    const view = viewport.current
    const rect = view.getBoundingClientRect()
    const size = imageSizeRef.current
    const x = (event.clientX - rect.left - panRef.current.x) / (zoomRef.current || 1)
    const y = (event.clientY - rect.top - panRef.current.y) / (zoomRef.current || 1)
    return {
      x: clamp(100 * x / (size.width || 1), 0, 100),
      y: clamp(100 * y / (size.height || 1), 0, 100),
    }
  }

  function centerOn(pin) {
    stopSmoothing()
    const size = imageSizeRef.current
    if (!centerOnPin(pin, size.width, size.height, { smooth: false })) setSelectedPinId(pin.pinId)
  }

  function onPointerDown(event) {
    if (!mapInteractive || event.button) return
    if (event.target.closest('.map-pin, .pin-card, .map-zoom-controls, button, a, input, select')) return
    bumpView()
    stopSmoothing()
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
      moved: false,
      pinId: movingPinId,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event) {
    const session = drag.current
    if (!session || session.pointerId !== event.pointerId) return
    const dx = event.clientX - session.x
    const dy = event.clientY - session.y
    if (Math.hypot(dx, dy) > 3) session.moved = true
    if (session.pinId) return
    if (tool === 'pan' || session.moved) {
      const nextPan = { x: session.panX + dx, y: session.panY + dy }
      panRef.current = nextPan
      setPan(nextPan)
    }
  }

  function onPointerUp(event) {
    const session = drag.current
    if (session && session.pointerId !== event.pointerId) return
    drag.current = null
    if (!session || !mapInteractive) return
    const point = mapPoint(event)
    if (session.pinId) {
      updateActive({
        pins: (mapsRef.current.find(map => map.id === activeIdRef.current)?.pins ?? []).map(pin => pin.pinId === session.pinId ? { ...pin, ...point } : pin),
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
      if (selectedPinId) {
        setSelectedPinId(null)
        setMovingPinId(null)
        return
      }
      setPinDraft(point)
      return
    }
    setSelectedPinId(null)
  }

  function savePin(pin) {
    const currentMaps = mapsRef.current
    const current = currentMaps.find(map => map.id === activeIdRef.current)
    if (!current) return
    const exists = current.pins.some(item => item.pinId === pin.pinId)
    const pins = exists ? current.pins.map(item => item.pinId === pin.pinId ? pin : item) : [...current.pins, pin]
    if (!onUpdateMapsRef.current && !exists && onPinRef.current) onPinRef.current({ id: pin.id, x: pin.x, y: pin.y })
    else updateActive({ pins })
    if (!mountedRef.current) return
    setPinDraft(null)
    setEditingPin(null)
    setSelectedPinId(pin.pinId)
  }

  function importEntities({ burgs, states, markers, stateType }) {
    const current = mapsRef.current.find(map => map.id === activeIdRef.current)
    if (!current) return
    const entries = []
    const pins = []
    const era = current.era || ''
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

    if (onImportAzgaarEntities) onImportAzgaarEntities({ entries, pins, mapId: current.id })
    else {
      updateActive({ pins: [...current.pins, ...pins] })
      notifyRef.current?.('Imported pins onto this map. Connect onImportAzgaarEntities to also create encyclopedia entries.')
    }
    setImportOpen(false)
    if (!onImportAzgaarEntities) {
      notifyRef.current?.(`Imported ${pins.length} ${pins.length === 1 ? 'pin' : 'pins'}.`)
    }
  }

  function activateMeasure() {
    if (tool === 'measure') {
      setTool('pan')
      setMeasurePoints([])
      return
    }
    setTool('measure')
    setMeasurePoints([])
    setSelectedPinId(null)
    setMovingPinId(null)
    setPinDraft(null)
  }

  function zoomAroundCenter(factor) {
    const view = viewport.current
    if (!view) return
    const rect = view.getBoundingClientRect()
    zoomAt(zoomRef.current * factor, rect.left + rect.width / 2, rect.top + rect.height / 2)
  }

  const route = measurePoints.map(point => `${point.x},${point.y}`).join(' ')
  const aspect = imageSize.width ? imageSize.height / imageSize.width : 1
  const routeDistance = measurePoints.slice(1).reduce((total, point, index) => {
    const previous = measurePoints[index]
    const dx = (point.x - previous.x) / 100 * (active?.scaleWidth || 0)
    const dy = (point.y - previous.y) / 100 * (active?.scaleWidth || 0) * aspect
    return total + Math.hypot(dx, dy)
  }, 0)
  const toolClass = name => (active && tool === name ? 'btn primary' : 'btn')
  const viewportClass = [
    'map-viewport',
    mapInteractive ? 'has-map' : '',
    mapInteractive && (tool === 'pin' || tool === 'measure') ? 'placing' : '',
    smoothing ? 'smoothing' : '',
  ].filter(Boolean).join(' ')

  return (
    <div className="world-map">
      <div className="pagehead">
        <div>
          <h1>Map</h1>
          <p>Keep world, regional, and city maps, then pin encyclopedia entries onto the drawing.</p>
        </div>
      </div>

      <div className="map-switcher">
        {maps.length > 0 && (
          <div className="map-tablist" role="group" aria-label="Maps">
            {maps.map(map => (
              <button key={map.id} type="button" aria-pressed={map.id === active?.id}
                className={map.id === active?.id ? 'map-tab active' : 'map-tab'}
                onClick={() => selectMap(map.id)}>
                {map.name}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn" onClick={() => openPicker('add')}>+ Add map</button>
        {active && <button type="button" className="btn" onClick={() => setRenameOpen(true)}>Rename</button>}
        {active && <button type="button" className="btn danger" onClick={deleteActiveMap}>Delete map</button>}
      </div>

      <div className="map-toolbar">
        <input type="file" accept="image/*,.svg,.map" hidden ref={fileInput}
          onChange={event => upload(event, pendingUpload.current)} />
        <input type="file" accept="image/*,.svg,.map" hidden ref={addMapInput}
          onChange={event => upload(event, 'add')} />
        <button type="button" className="btn" disabled={reading} onClick={() => openPicker(active ? 'replace' : 'add')}>
          {active ? 'Replace map' : 'Upload map'}
        </button>
        <button type="button" className={toolClass('pan')} aria-pressed={tool === 'pan'} onClick={() => setTool('pan')}>Pan</button>
        <button type="button" className={toolClass('pin')} aria-pressed={tool === 'pin'}
          disabled={!mapInteractive || (!archive.entries.length && !onQuickCreateEntry)}
          onClick={() => setTool('pin')}>Pin</button>
        <button type="button" className={toolClass('measure')} aria-pressed={tool === 'measure'}
          disabled={!mapInteractive} onClick={activateMeasure}>Measure</button>
        <button type="button" className="btn" disabled={!mapInteractive} onClick={() => setScaleOpen(true)}>Scale</button>
        {canImport && <button type="button" className="btn" onClick={() => setImportOpen(true)}>Import Azgaar places & states</button>}
        <div className="map-zoom-controls" role="group" aria-label="Map zoom">
          <button type="button" className="btn" disabled={!mapInteractive || zoom <= minZoom + 1e-4} aria-label="Zoom out" onClick={() => zoomAroundCenter(1 / 1.2)}>−</button>
          <button type="button" className="btn" disabled={!mapInteractive} onClick={() => { bumpView(); stopSmoothing(); setZoom(1); zoomRef.current = 1; const origin = { x: 0, y: 0 }; setPan(origin); panRef.current = origin }}>Reset</button>
          <button type="button" className="btn" disabled={!mapInteractive || zoom >= MAX_ZOOM - 1e-4} aria-label="Zoom in" onClick={() => zoomAroundCenter(1.2)}>+</button>
          <button type="button" className="btn" disabled={!mapInteractive} onClick={() => fitMap()}>Fit</button>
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
        <div className="map-column">
          <div className={viewportClass} ref={viewport}
            aria-busy={reading || (active && !mapInteractive) ? 'true' : undefined}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={onPointerUp} onPointerCancel={() => { drag.current = null }}>
            {mapReady && (
              <div className={imageSize.width ? 'map-stage' : 'map-stage map-stage-pending'}
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                aria-hidden={imageSize.width ? undefined : true}>
                <img src={active.src} alt={active.name ? `Map of ${active.name}` : 'Uploaded map'}
                  draggable="false" onLoad={event => handleImageLoad(event, active.id)} />
                {tool === 'measure' && measurePoints.length > 0 && (
                  <svg className="map-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <polyline points={route} />
                    {measurePoints.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="0.7" />)}
                  </svg>
                )}
              </div>
            )}
            {active && !mapInteractive && <p className="empty map-loading" role="status">Loading map…</p>}
            {!active && (
              <div className="mapbox">
                <p className="empty">No map yet. Upload an image, SVG, or Azgaar .map save to start placing pins.</p>
                <button type="button" className="btn primary" disabled={reading} onClick={() => openPicker('add')}>Upload map</button>
              </div>
            )}
            {mapInteractive && active.pins.map(pin => {
              const entry = entriesById.get(pin.id)
              if (!entry) return null
              const color = CATEGORY_COLORS[pin.category || entry.type] || CATEGORY_COLORS[PLACE_TYPE]
              const left = pan.x + pin.x / 100 * imageSize.width * zoom
              const top = pan.y + pin.y / 100 * imageSize.height * zoom
              return (
                <button key={pin.pinId} type="button"
                  className={selectedPinId === pin.pinId ? 'map-pin selected' : 'map-pin'}
                  aria-pressed={selectedPinId === pin.pinId}
                  title={entry.name}
                  style={{ left, top, '--pin-color': color }}
                  onClick={event => {
                    event.stopPropagation()
                    stopSmoothing()
                    setSelectedPinId(pin.pinId)
                  }}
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

          {showPopover && (
            <aside className="pin-card" ref={cardRef} aria-label={`${selectedEntry.name} pin`}
              style={narrow ? undefined : cardBox ? { left: cardBox.left, top: cardBox.top } : { visibility: 'hidden' }}
              onPointerDown={event => event.stopPropagation()}>
              <div className="pin-card-body">
                <p className="eyebrow">{selectedEntry.type} · {selectedEntry.status}</p>
                <h2>{selectedEntry.name}</h2>
                <p className="pin-excerpt">{selectedEntry.description || 'No description yet.'}</p>
                {selectedEntry.tags?.length > 0 && (
                  <div className="pin-tags tag-pills" role="list" aria-label="Tags">
                    {selectedEntry.tags.map(tag => <span className="tag-pill" role="listitem" key={tag}>{tag}</span>)}
                  </div>
                )}
                {selectedPin.note && <p className="pin-note">{selectedPin.note}</p>}
              </div>
              <div className="pin-card-actions">
                <button type="button" className="btn primary" onClick={() => openEntry(selectedEntry.id)}>Open entry</button>
                <button type="button" className="btn" onClick={() => setMovingPinId(selectedPin.pinId)}>Move pin</button>
                <button type="button" className="btn" onClick={() => setEditingPin(selectedPin)}>Edit pin</button>
                <button type="button" className="btn danger" onClick={() => {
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
                <button key={pin.pinId} type="button" className={selectedPinId === pin.pinId ? 'pin-list-item active' : 'pin-list-item'}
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
              <button type="button" className="btn" onClick={() => setMeasurePoints([])}>Clear route</button>
            </section>
          )}
        </aside>
      </div>

      {movingPinId && <p className="notice">Drag the selected pin to a new place, then release.</p>}
      {pinDraft && <PinDialog entries={archive.entries} position={pinDraft} onClose={() => setPinDraft(null)} onSave={savePin} onQuickCreateEntry={onQuickCreateEntry} />}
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
