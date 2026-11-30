import React, { useRef, useState } from 'react'
import { statuses, sortOrder } from './archive'
import { types } from './data'
import { profileValues } from './character'
import { MapPinDialog } from './Dialogs'
import { readAzgaarMap, sanitizeSvg } from './azgaar'

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="pagehead">
      <div><h1>{title}</h1><p>{subtitle}</p></div>
      {children}
    </div>
  )
}

function EntryRow({ entry, openEntry }) {
  return (
    <button className="entryrow" onClick={() => openEntry(entry.id)}>
      <span className="grow"><strong>{entry.name}</strong>
        <small>{entry.type}{entry.region && ` · ${entry.region}`}</small></span>
      <span className="badge">{entry.status}</span>
    </button>
  )
}

function Question({ item, openEntry }) {
  return (
    <div className="question">
      <p>{item.question}</p>
      <button onClick={() => openEntry(item.entry.id)}>{item.entry.name}</button>
    </div>
  )
}

function followPointer(event) {
  if (event.pointerType !== 'mouse' || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return
  const hero = event.currentTarget
  const bounds = hero.getBoundingClientRect()
  hero.style.setProperty('--light-x', `${event.clientX - bounds.left}px`)
  hero.style.setProperty('--light-y', `${event.clientY - bounds.top}px`)
  hero.dataset.lit = ''
}

export function Overview({ archive, questions, navigate, openEntry, newEntry }) {
  const pinned = archive.entries.filter(entry => entry.pinned)
  const recent = [...archive.entries].sort((a, b) => b.updated - a.updated).slice(0, 4)

  return (
    <>
      <section className="hero" onPointerMove={followPointer}
        onPointerLeave={event => delete event.currentTarget.dataset.lit}>
        <div className="hero-copy">
          <h1>World<br className="hero-break" /> overview</h1>
          <p>{archive.entries.length
            ? 'Return to the places, people, and histories you’ve recorded.'
            : 'Begin with a person, a place, or a piece of history.'}</p>
          {archive.entries.length
            ? <button className="btn primary" onClick={() => navigate('entries')}>Browse encyclopedia</button>
            : <button className="btn primary" onClick={newEntry}>Create your first entry</button>}
        </div>
        <figure className="hero-art" aria-hidden="true">
          <img src={`${import.meta.env.BASE_URL}image-2.png`} width="399" height="501" fetchPriority="high" alt="" />
        </figure>
      </section>
      <div className="overview-ledger">
        <div className="stack">
          <section className="panel">
            <div className="panelhead"><h2>Pinned entries</h2></div>
            {pinned.length ? pinned.map(entry => <EntryRow key={entry.id} entry={entry} openEntry={openEntry} />)
              : <p className="empty">Pin an entry to keep it close at hand.</p>}
          </section>
          <section className="panel">
            <div className="panelhead"><h2>Recently edited</h2></div>
            {recent.length ? recent.map(entry => <EntryRow key={entry.id} entry={entry} openEntry={openEntry} />)
              : <p className="empty">New and edited entries will appear here.</p>}
          </section>
        </div>
        <div className="overview-notes">
          <section className="panel">
            <div className="panelhead"><h2>Open questions</h2>
              {questions.length > 0 && <button className="textbtn" onClick={() => navigate('questions')}>View all</button>}</div>
            {questions.length ? questions.slice(0, 3).map(item => <Question key={item.id} item={item} openEntry={openEntry} />)
              : <p className="empty">No open questions yet.</p>}
          </section>
          <section className="panel">
            <div className="panelhead"><h2>Inbox</h2>
              <button className="textbtn" onClick={() => navigate('inbox')}>Open inbox</button></div>
            <p className="empty">{archive.inbox.length
              ? `${archive.inbox.length} ${archive.inbox.length === 1 ? 'idea' : 'ideas'} to file`
              : 'Use Quick capture to save an idea for later.'}</p>
          </section>
        </div>
      </div>
    </>
  )
}

export function Encyclopedia({ entries, filters, setFilters, openEntry }) {
  function bind(field) {
    return { value: filters[field], onChange: event => setFilters({ ...filters, [field]: event.target.value }) }
  }
  const query = filters.query.toLowerCase()
  const region = filters.region.toLowerCase()
  const era = filters.era.toLowerCase()
  const found = entries.filter(entry =>
    [entry.name, ...entry.aliases, entry.description, entry.notes,
      ...(entry.type === 'People' ? profileValues(entry.profile) : [])].join(' ').toLowerCase().includes(query) &&
    (!filters.type || entry.type === filters.type) &&
    (!filters.status || entry.status === filters.status) &&
    (entry.region || '').toLowerCase().includes(region) &&
    (entry.era || '').toLowerCase().includes(era)
  )

  return (
    <>
      <PageHead title="Encyclopedia" subtitle="Search entries by name, category, region, or era." />
      <div className="filters">
        <label className="filter-search">Search entries
          <input placeholder="Name, alias, or note" {...bind('query')} /></label>
        <label>Type<select aria-label="Filter by type" {...bind('type')}>
          <option value="">All types</option>{types.map(type => <option key={type}>{type}</option>)}
        </select></label>
        <label>Status<select aria-label="Filter by status" {...bind('status')}>
          <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <label>Region<input aria-label="Filter by region" {...bind('region')} /></label>
        <label>Era<input aria-label="Filter by era" {...bind('era')} /></label>
      </div>
      {entries.length > 0 && <p className="result-count" role="status">{found.length} {found.length === 1 ? 'entry' : 'entries'}</p>}
      <div className="cards">
        {found.map(entry =>
          <button className="card" key={entry.id} onClick={() => openEntry(entry.id)}>
            <span className="eyebrow">{entry.type} · {entry.status}</span>
            <h3>{entry.name}</h3>
            <p>{(entry.description || 'No description yet.').slice(0, 160)}{entry.description?.length > 160 && '…'}</p>
          </button>)}
      </div>
      {!found.length && <p className="empty">{entries.length ? 'No entries match. Try changing your search or filters.'
        : 'Your encyclopedia is empty. Use New entry to add to it.'}</p>}
    </>
  )
}

export function Timeline({ entries, openEntry }) {
  const [query, setQuery] = useState('')
  const events = entries.filter(entry => entry.type === 'History' || entry.date)
    .sort((a, b) => sortOrder(a) - sortOrder(b))
  const matches = events.filter(entry =>
    [entry.name, entry.description, entry.era, entry.date].join(' ').toLowerCase().includes(query.toLowerCase()))

  return (
    <>
      <PageHead title="Timeline" subtitle="Dated entries and historical events in world order." />
      <div className="filters">
        <label className="filter-search">Filter timeline
          <input placeholder="Person, place, faction, or era"
            value={query} onChange={event => setQuery(event.target.value)} /></label>
      </div>
      <div className="timeline">
        {matches.map(entry => (
          <div className="event" key={entry.id}>
            <span className="eyebrow">{entry.date || entry.era || 'Date not recorded'}</span>
            <button className="textbtn event-title" onClick={() => openEntry(entry.id)}>{entry.name}</button>
            <p className="subtle">{entry.description}</p>
          </div>
        ))}
        {!matches.length && <p className="empty">{events.length ? 'No events match. Try a different search.'
          : 'Add a history entry or date an entry to begin your timeline.'}</p>}
      </div>
    </>
  )
}

export function Questions({ questions, openEntry }) {
  return (
    <>
      <PageHead title="Open questions" subtitle="Unresolved details from across the archive." />
      <div className="panel">
        {questions.length ? questions.map(item => <Question key={item.id} item={item} openEntry={openEntry} />)
          : <p className="empty">No open questions yet. Add one while editing an entry.</p>}
      </div>
    </>
  )
}

export function Inbox({ ideas, capture, convert, remove }) {
  return (
    <>
      <PageHead title="Inbox" subtitle="Ideas you can turn into entries when you’re ready.">
        <button className="btn primary" onClick={capture}>+ Capture an idea</button>
      </PageHead>
      <div className="panel">
        {ideas.length ? ideas.map(idea => (
          <div className="question" key={idea.id}>
            <p>{idea.text}</p>
            <div className="actions">
              <button onClick={() => convert(idea)}>Turn into entry</button>
              <button onClick={() => remove(idea.id)}>Remove</button>
            </div>
          </div>
        )) : <p className="empty">Your inbox is empty. Capture an idea to save it here.</p>}
      </div>
    </>
  )
}

export function WorldMap({ archive, openEntry, onUpload, onRemove, onPin, notify }) {
  const [position, setPosition] = useState(null)
  const [reading, setReading] = useState(false)
  const fileInput = useRef(null)
  const places = archive.entries.filter(entry => entry.type === 'Places and landscape')
  const mapImage = typeof archive.map === 'string' ? archive.map : archive.map?.src
  const mapInfo = typeof archive.map === 'object' ? archive.map : null

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setReading(true)
    try {
      if (file.size > 50_000_000) throw new Error('This map file is over 50 MB. Export a smaller map image from Azgaar and try again.')
      const isAzgaar = file.name.toLowerCase().endsWith('.map')
      const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')
      const details = isAzgaar ? readAzgaarMap(await file.text()) : null
      const source = details?.svg ?? (isSvg ? sanitizeSvg(await file.text()) : file)
      const blob = source instanceof Blob ? source : new Blob([source], { type: 'image/svg+xml' })
      const reader = new FileReader()
      const dataUrl = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(new Error('Could not read that file.'))
        reader.readAsDataURL(blob)
      })
      const image = new Image()
      image.src = dataUrl
      await image.decode()
      onUpload(details ? { src: dataUrl, source: 'Azgaar', ...details } : dataUrl)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not open this map file. Choose a different file and try again.')
    } finally {
      setReading(false)
    }
  }

  function pin(event) {
    if (reading || !places.length || event.target.closest('button')) return
    const rect = event.currentTarget.getBoundingClientRect()
    setPosition({ x: 100 * (event.clientX - rect.left) / rect.width,
      y: 100 * (event.clientY - rect.top) / rect.height })
  }

  return (
    <>
      <PageHead title="Map" subtitle="Upload an image or an Azgaar .map save, then connect places in the encyclopedia." />
      <div className="actions map-actions">
        <input type="file" accept="image/*,.svg,.map" hidden ref={fileInput} onChange={upload} />
        <button className="btn primary" disabled={reading} onClick={() => fileInput.current.click()}>Upload map</button>
        {mapImage && places.length > 0 &&
          <button className="btn" disabled={reading} onClick={() => setPosition({ x: 50, y: 50 })}>Place a pin</button>}
        {mapImage && <button className="btn" disabled={reading} onClick={onRemove}>Remove map</button>}
      </div>
      <p className="notice map-hint">Supported: image, SVG, and Azgaar .map files. Azgaar map artwork is imported here; keep the original .map save to continue editing it in Azgaar.</p>
      {reading && <p className="notice" role="status">Opening map…</p>}
      {mapInfo?.source === 'Azgaar' && <section className="map-details" aria-label="Imported Azgaar map details">
        <div><strong>{mapInfo.name || 'Azgaar map'}</strong>
          {(mapInfo.era || mapInfo.year) && <small>{[mapInfo.era, mapInfo.year].filter(Boolean).join(' · ')}</small>}</div>
        {mapInfo.description && <p>{mapInfo.description}</p>}
      </section>}
      <div className="mapbox">
        {mapImage ? (
          <div className={places.length ? 'mapwrap can-pin' : 'mapwrap'} onClick={pin}>
            <img src={mapImage} alt={mapInfo?.name ? `Map of ${mapInfo.name}` : 'Your uploaded world map'} />
            {archive.pins.map((item, index) => {
              const entry = archive.entries.find(entry => entry.id === item.id)
              return entry && <button className="pin" key={`${item.id}-${index}`} title={entry.name}
                style={{ left: `${item.x}%`, top: `${item.y}%`, translate: `-${item.x}% -${item.y}%` }}
                onClick={() => openEntry(entry.id)}>{entry.name}</button>
            })}
          </div>
        ) : <p className="empty">No map yet. Upload an image, SVG, or Azgaar .map save to start placing pins.</p>}
      </div>
      {mapImage && <p className="notice">{places.length ? 'Select a spot on the map or use Place a pin.'
        : 'Add a place to your encyclopedia before placing a pin.'}</p>}
      {position && <MapPinDialog places={places} position={position} onClose={() => setPosition(null)}
        onSave={item => { onPin(item); setPosition(null) }} />}
    </>
  )
}
