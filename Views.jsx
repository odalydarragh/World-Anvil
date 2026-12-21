import React, { useEffect, useMemo, useState } from 'react'
import { statuses, sortOrder } from './archive'
import { types } from './data'
import { profileValues } from './character'
import { analyzeArchiveHealth } from './loreHealth.js'
import { randomPrompt } from './prompts.js'
import WorldMap from './WorldMap.jsx'

export { WorldMap }

function cleanExcerpt(text, limit = 160) {
  const plain = String(text ?? '')
    .replace(/:::secret[^\n]*\n[\s\S]*?(?::::|$)/g, '')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g, '$1$2$3')
    .replace(/@(?=\S)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!plain) return 'No description yet.'
  if (plain.length <= limit) return plain
  const cut = plain.slice(0, limit)
  const space = cut.lastIndexOf(' ')
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

function sortKeyName(name = '') {
  return name.replace(/^(?:the|an?)\s+/i, '').trim() || name
}

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="pagehead">
      <div><h1>{title}</h1><p>{subtitle}</p></div>
      {children}
    </div>
  )
}

function EntryRow({ entry, openEntry, linkCount }) {
  return (
    <button className="entryrow" onClick={() => openEntry(entry.id)}>
      <span className="grow"><strong>{entry.name}</strong>
        <small>
          {entry.type}{entry.region && ` · ${entry.region}`}
          {entry.era && ` · ${entry.era}`}
          {typeof linkCount === 'number' && linkCount > 0 && ` · ${linkCount} ${linkCount === 1 ? 'link' : 'links'}`}
        </small></span>
      <span className="badge">{entry.status}</span>
    </button>
  )
}

function Question({ item, openEntry, onResolve }) {
  const index = typeof item.index === 'number'
    ? item.index
    : Number(item.id.slice(item.entry.id.length + 1))
  return (
    <div className="question">
      <p>{item.question}</p>
      <div className="actions">
        <button onClick={() => openEntry(item.entry.id)}>{item.entry.name}</button>
        {onResolve && (
          <button type="button" onClick={() => onResolve(item.entry.id, index)}>Resolve</button>
        )}
      </div>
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

export function Overview({
  archive,
  worldName,
  questions,
  navigate,
  openEntry,
  newEntry,
  onLoadSample,
  onResolveQuestion,
  onCapturePrompt,
}) {
  const pinned = archive.entries.filter(entry => entry.pinned)
  const recent = [...archive.entries].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 4)
  const health = useMemo(() => analyzeArchiveHealth(archive), [archive])
  const [promptSeed, setPromptSeed] = useState(0)
  const promptType = types[promptSeed % types.length]
  const promptText = randomPrompt(promptType, Math.floor(promptSeed / types.length))
  const mapCount = archive.maps?.length ?? (archive.map ? 1 : 0)
  const graphCount = archive.graph?.nodes?.length ?? 0

  return (
    <>
      <section className="hero" onPointerMove={followPointer}
        onPointerLeave={event => delete event.currentTarget.dataset.lit}>
        <div className="hero-copy">
          <h1>{worldName && worldName !== 'My World' ? worldName : <>World<br className="hero-break" /> overview</>}</h1>
          <p>{archive.entries.length
            ? 'Return to the places, people, and histories you’ve recorded.'
            : 'Begin with a person, a place, or a piece of history — or explore a sample world.'}</p>
          <div className="actions">
            {archive.entries.length ? (
              <>
                <button className="btn primary" onClick={() => navigate('entries')}>Browse encyclopedia</button>
                <button className="btn" onClick={() => newEntry()}>+ New entry</button>
              </>
            ) : (
              <>
                <button className="btn primary" onClick={() => newEntry()}>Create your first entry</button>
                {onLoadSample && (
                  <button className="btn" onClick={onLoadSample}>Explore sample world</button>
                )}
              </>
            )}
          </div>
        </div>
        <figure className="hero-art" aria-hidden="true">
          <img src={`${import.meta.env.BASE_URL}image-2.png`} width="399" height="501" fetchPriority="high" alt="" />
        </figure>
      </section>

      {archive.entries.length > 0 && (
        <div className="overview-pulse" aria-label="Archive at a glance">
          <button type="button" className="pulse-item" onClick={() => navigate('entries')}>
            <span className="eyebrow">Entries</span>
            <strong>{health.totalEntries}</strong>
            <small>{health.establishedCount} established</small>
          </button>
          <button type="button" className="pulse-item" onClick={() => navigate('health')}>
            <span className="eyebrow">Cross-links</span>
            <strong>{health.totalLinks}</strong>
            <small>{health.unresolvedMentions.length} unresolved</small>
          </button>
          <button type="button" className="pulse-item" onClick={() => navigate('map')}>
            <span className="eyebrow">Cartography</span>
            <strong>{mapCount}</strong>
            <small>{mapCount === 1 ? 'map loaded' : 'maps loaded'}</small>
          </button>
          <button type="button" className="pulse-item" onClick={() => navigate('graph')}>
            <span className="eyebrow">Knowledge graph</span>
            <strong>{graphCount}</strong>
            <small>{archive.graph?.edges?.length ?? 0} {(archive.graph?.edges?.length ?? 0) === 1 ? 'connection' : 'connections'}</small>
          </button>
        </div>
      )}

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
              {questions.length > 0 && <button className="textbtn" onClick={() => navigate('questions')}>View all ({questions.length})</button>}</div>
            {questions.length ? questions.slice(0, 3).map(item => (
              <Question key={item.id} item={item} openEntry={openEntry} onResolve={onResolveQuestion} />
            )) : <p className="empty">No open questions yet.</p>}
          </section>
          <section className="panel">
            <div className="panelhead"><h2>Inbox</h2>
              <button className="textbtn" onClick={() => navigate('inbox')}>Open inbox</button></div>
            <p className="empty">{archive.inbox.length
              ? `${archive.inbox.length} ${archive.inbox.length === 1 ? 'idea' : 'ideas'} to file`
              : 'Use Quick capture to save an idea for later.'}</p>
          </section>
          <section className="panel prompt-panel">
            <div className="panelhead">
              <h2>Writing spark</h2>
              <button type="button" className="textbtn" onClick={() => setPromptSeed(seed => seed + 1)}>Another</button>
            </div>
            <span className="eyebrow">{promptType}</span>
            <p className="prompt-copy">{promptText}</p>
            <div className="actions">
              <button type="button" className="btn" onClick={() => newEntry({ type: promptType, questions: [promptText], status: 'Idea' })}>
                Draft entry
              </button>
              {onCapturePrompt && (
                <button type="button" className="btn" onClick={() => onCapturePrompt(`${promptType}: ${promptText}`)}>
                  Save to inbox
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  )
}

export function Encyclopedia({ entries, filters, setFilters, openEntry }) {
  const [sortBy, setSortBy] = useState('updated')
  const [layout, setLayout] = useState('cards')
  const health = useMemo(() => analyzeArchiveHealth({ entries }), [entries])
  const allTags = useMemo(() => [...new Set(entries.flatMap(entry => entry.tags ?? []))].sort(), [entries])

  function bind(field) {
    return { value: filters[field] ?? '', onChange: event => setFilters({ ...filters, [field]: event.target.value }) }
  }

  const hasActiveFilter = Boolean(filters.query || filters.type || filters.status || filters.region || filters.era || filters.tag)
  const query = (filters.query ?? '').toLowerCase()
  const region = (filters.region ?? '').toLowerCase()
  const era = (filters.era ?? '').toLowerCase()

  const found = useMemo(() => {
    const filtered = entries.filter(entry =>
      [entry.name, ...(entry.aliases ?? []), ...(entry.tags ?? []), entry.description, entry.notes,
        ...(entry.type === 'People' ? profileValues(entry.profile) : [])].join(' ').toLowerCase().includes(query) &&
      (!filters.type || entry.type === filters.type) &&
      (!filters.status || entry.status === filters.status) &&
      (!filters.tag || (entry.tags ?? []).includes(filters.tag)) &&
      (entry.region || '').toLowerCase().includes(region) &&
      (entry.era || '').toLowerCase().includes(era)
    )

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return sortKeyName(a.name).localeCompare(sortKeyName(b.name)) || a.name.localeCompare(b.name)
      if (sortBy === 'type') return a.type.localeCompare(b.type) || sortKeyName(a.name).localeCompare(sortKeyName(b.name))
      if (sortBy === 'status') return statuses.indexOf(b.status) - statuses.indexOf(a.status) || a.name.localeCompare(b.name)
      if (sortBy === 'links') {
        const diff = (health.linkCounts.get(b.id)?.total ?? 0) - (health.linkCounts.get(a.id)?.total ?? 0)
        return diff || a.name.localeCompare(b.name)
      }
      return (b.updated || 0) - (a.updated || 0) || a.name.localeCompare(b.name)
    })
  }, [entries, query, filters.type, filters.status, filters.tag, region, era, sortBy, health.linkCounts])

  return (
    <>
      <PageHead title="Encyclopedia" subtitle="Search entries by name, alias, tag, category, region, or era." />
      <div className="filters">
        <label className="filter-search">Search entries
          <input placeholder="Name, alias, tag, or note" {...bind('query')} /></label>
        <label>Type<select aria-label="Filter by type" {...bind('type')}>
          <option value="">All types</option>{types.map(type => <option key={type}>{type}</option>)}
        </select></label>
        <label>Status<select aria-label="Filter by status" {...bind('status')}>
          <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <label>Region<input aria-label="Filter by region" placeholder="Any region" {...bind('region')} /></label>
        <label>Era<input aria-label="Filter by era" placeholder="Any era" {...bind('era')} /></label>
        {allTags.length > 0 && (
          <label>Tag<select aria-label="Filter by tag" {...bind('tag')}>
            <option value="">All tags</option>{allTags.map(tag => <option key={tag}>{tag}</option>)}
          </select></label>
        )}
      </div>
      {entries.length > 0 && (
        <div className="encyclopedia-bar">
          <p className="result-count" role="status">
            {found.length} {found.length === 1 ? 'entry' : 'entries'}
            {hasActiveFilter && (
              <>
                {' · '}
                <button type="button" className="textbtn inline-clear"
                  onClick={() => setFilters({ query: '', type: '', region: '', era: '', status: '', tag: '' })}>
                  Clear filters
                </button>
              </>
            )}
          </p>
          <div className="actions">
            <label className="inline-select">
              <span className="subtle">Sort</span>
              <select aria-label="Sort entries" value={sortBy} onChange={event => setSortBy(event.target.value)}>
                <option value="updated">Recently edited</option>
                <option value="name">Name A–Z</option>
                <option value="links">Most connected</option>
                <option value="type">Category</option>
                <option value="status">Status</option>
              </select>
            </label>
            <div className="segmented" role="group" aria-label="Layout">
              <button type="button" className="btn" aria-pressed={layout === 'cards'} onClick={() => setLayout('cards')}>Cards</button>
              <button type="button" className="btn" aria-pressed={layout === 'ledger'} onClick={() => setLayout('ledger')}>Ledger</button>
            </div>
          </div>
        </div>
      )}
      {layout === 'cards' ? (
        <div className="cards">
          {found.map(entry => {
            const links = health.linkCounts.get(entry.id)?.total ?? 0
            return (
              <article className="card card-article" key={entry.id}>
                <button type="button" className="card-main" onClick={() => openEntry(entry.id)}>
                  <span className="eyebrow">
                    {entry.type} · {entry.status}
                    {links > 0 && ` · ${links} ${links === 1 ? 'link' : 'links'}`}
                  </span>
                  <h3>{entry.name}</h3>
                  <p>{cleanExcerpt(entry.description, 160)}</p>
                </button>
                {entry.tags?.length > 0 && (
                  <div className="card-tags">
                    {entry.tags.slice(0, 4).map(tag => (
                      <button
                        type="button"
                        className={`tag-pill tag-pill-btn${filters.tag === tag ? ' active' : ''}`}
                        key={tag}
                        onClick={() => setFilters({ ...filters, tag: filters.tag === tag ? '' : tag })}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="panel">
          {found.map(entry => (
            <EntryRow key={entry.id} entry={entry} openEntry={openEntry}
              linkCount={health.linkCounts.get(entry.id)?.total ?? 0} />
          ))}
        </div>
      )}
      {!found.length && <p className="empty">{entries.length ? 'No entries match. Try changing your search or filters.'
        : 'Your encyclopedia is empty. Use New entry to add to it.'}</p>}
    </>
  )
}

export function Timeline({ entries, calendar, initialEra = '', openEntry, onAddEvent, onOpenCalendar, onNudgeOrder }) {
  const [query, setQuery] = useState('')
  const [eraFilter, setEraFilter] = useState(initialEra)
  const [reverse, setReverse] = useState(false)

  useEffect(() => {
    setEraFilter(initialEra || '')
  }, [initialEra])

  const calendarEras = calendar?.eras ?? []
  const events = useMemo(() => {
    const list = entries
      .filter(entry => entry.type === 'History' || entry.date || entry.era)
      .sort((a, b) => sortOrder(a) - sortOrder(b) || a.name.localeCompare(b.name))
    return reverse ? [...list].reverse() : list
  }, [entries, reverse])

  const eraCounts = useMemo(() => {
    const counts = new Map()
    for (const entry of events) {
      if (entry.era) counts.set(entry.era, (counts.get(entry.era) ?? 0) + 1)
    }
    return counts
  }, [events])

  const allEras = useMemo(() => {
    const seen = new Set()
    const ordered = []
    for (const era of calendarEras) {
      if (era.name && !seen.has(era.name) && (eraCounts.get(era.name) > 0 || era.name === eraFilter)) {
        seen.add(era.name)
        ordered.push(era.name)
      }
    }
    for (const entry of events) {
      if (entry.era && !seen.has(entry.era)) {
        seen.add(entry.era)
        ordered.push(entry.era)
      }
    }
    return ordered
  }, [calendarEras, events, eraCounts, eraFilter])

  const matches = events.filter(entry =>
    [entry.name, entry.description, entry.era, entry.date, entry.region].join(' ').toLowerCase().includes(query.toLowerCase()) &&
    (!eraFilter || (entry.era || '').toLowerCase() === eraFilter.toLowerCase())
  )

  const groupedByEra = useMemo(() => {
    const groups = new Map()
    const eraRank = new Map(calendarEras.map((era, index) => [era.name.toLowerCase(), index]))
    for (const entry of matches) {
      const key = entry.era || 'Unassigned era'
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(entry)
    }
    const entriesList = [...groups.entries()].sort(([a], [b]) => {
      if (a === 'Unassigned era') return 1
      if (b === 'Unassigned era') return -1
      const ra = eraRank.get(a.toLowerCase()) ?? Infinity
      const rb = eraRank.get(b.toLowerCase()) ?? Infinity
      if (ra !== rb) return reverse ? rb - ra : ra - rb
      return 0
    })
    return entriesList
  }, [matches, calendarEras, reverse])

  const eraMeta = name => calendarEras.find(era => era.name.toLowerCase() === name.toLowerCase())

  return (
    <>
      <PageHead title="Timeline" subtitle="Dated entries and historical events in world order.">
        <div className="actions">
          {onOpenCalendar && <button type="button" className="btn" onClick={onOpenCalendar}>Calendar &amp; eras</button>}
          {onAddEvent && (
            <button type="button" className="btn primary" onClick={() => onAddEvent({ type: 'History', era: eraFilter || '', status: 'Draft' })}>
              + Add event
            </button>
          )}
        </div>
      </PageHead>
      <div className="filters">
        <label className="filter-search">Filter timeline
          <input placeholder="Person, place, faction, or era"
            value={query} onChange={event => setQuery(event.target.value)} /></label>
        {allEras.length > 0 && (
          <label>Era
            <select aria-label="Filter by era" value={eraFilter} onChange={event => setEraFilter(event.target.value)}>
              <option value="">All eras</option>
              {allEras.map(era => (
                <option key={era} value={era}>
                  {era}{eraCounts.get(era) ? ` (${eraCounts.get(era)})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>Order
          <select aria-label="Timeline order" value={reverse ? 'desc' : 'asc'} onChange={event => setReverse(event.target.value === 'desc')}>
            <option value="asc">Earliest first</option>
            <option value="desc">Latest first</option>
          </select>
        </label>
      </div>
      {matches.length ? (
        <div className="timeline-eras">
          {groupedByEra.map(([eraName, eraEvents]) => {
            const meta = eraMeta(eraName)
            return (
              <section className="timeline-era-group" key={eraName}>
                <header className="timeline-era-head">
                  <h2>{eraName}</h2>
                  {meta?.span && <span className="badge">{meta.span}</span>}
                  {meta?.summary && <p className="subtle">{meta.summary}</p>}
                </header>
                <div className="timeline">
                  {eraEvents.map((entry, index) => (
                    <div className="event" key={entry.id}>
                      <div className="event-top">
                        <span className="eyebrow">
                          {entry.date || 'Date not recorded'} · {entry.type}
                          {entry.region && ` · ${entry.region}`}
                        </span>
                        {onNudgeOrder && eraEvents.length > 1 && (
                          <div className="event-nudge">
                            <button type="button" className="nudge-btn" disabled={index === 0}
                              aria-label={reverse ? `Move ${entry.name} later` : `Move ${entry.name} earlier`}
                              title={reverse ? 'Move later' : 'Move earlier'}
                              onClick={() => onNudgeOrder(reverse ? [...eraEvents].reverse() : eraEvents,
                                reverse ? eraEvents.length - 1 - index : index, reverse ? 1 : -1)}>↑</button>
                            <button type="button" className="nudge-btn" disabled={index === eraEvents.length - 1}
                              aria-label={reverse ? `Move ${entry.name} earlier` : `Move ${entry.name} later`}
                              title={reverse ? 'Move earlier' : 'Move later'}
                              onClick={() => onNudgeOrder(reverse ? [...eraEvents].reverse() : eraEvents,
                                reverse ? eraEvents.length - 1 - index : index, reverse ? -1 : 1)}>↓</button>
                          </div>
                        )}
                      </div>
                      <button className="textbtn event-title" onClick={() => openEntry(entry.id)}>{entry.name}</button>
                      {entry.description && <p className="subtle">{cleanExcerpt(entry.description, 260)}</p>}
                    </div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <p className="empty">{events.length ? 'No events match. Try a different search or era.'
          : 'Add a history entry or date an entry to begin your timeline.'}</p>
      )}
    </>
  )
}

export function Questions({ questions, openEntry, onResolve }) {
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('')

  const visible = questions.filter(item =>
    `${item.question} ${item.entry.name}`.toLowerCase().includes(query.toLowerCase()) &&
    (!typeFilter || item.entry.type === typeFilter)
  )

  return (
    <>
      <PageHead title="Open questions" subtitle="Unresolved details from across the archive." />
      {questions.length > 0 && (
        <div className="filters">
          <label className="filter-search">Filter questions
            <input placeholder="Search questions or entry names" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <label>Entry type
            <select value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
              <option value="">All types</option>
              {types.map(type => <option key={type}>{type}</option>)}
            </select>
          </label>
        </div>
      )}
      <div className="panel">
        {visible.length ? visible.map(item => (
          <Question key={item.id} item={item} openEntry={openEntry} onResolve={onResolve} />
        )) : <p className="empty">{questions.length ? 'No open questions match that filter.' : 'No open questions yet. Add one while editing an entry.'}</p>}
      </div>
    </>
  )
}

export function Inbox({ ideas, entries = [], capture, quickAdd, convert, appendToEntry, remove }) {
  const [draft, setDraft] = useState('')
  const [targets, setTargets] = useState({})
  const sortedEntries = useMemo(() => [...entries].sort((a, b) => a.name.localeCompare(b.name)), [entries])

  function submitInline(event) {
    event.preventDefault()
    if (!draft.trim()) return
    quickAdd(draft.trim())
    setDraft('')
  }

  return (
    <>
      <PageHead title="Inbox" subtitle="Ideas you can turn into entries or append to existing articles when you’re ready.">
        <button className="btn primary" onClick={capture}>+ Capture an idea</button>
      </PageHead>
      {quickAdd && (
        <form className="inbox-quick" onSubmit={submitInline}>
          <input
            value={draft}
            onChange={event => setDraft(event.target.value)}
            placeholder="Jot down a stray name, rumour, or detail…"
            aria-label="Quick capture idea"
          />
          <button type="submit" className="btn primary" disabled={!draft.trim()}>Add</button>
        </form>
      )}
      <div className="panel">
        {ideas.length ? ideas.map(idea => {
          const selectedTarget = targets[idea.id] ?? ''
          return (
            <div className="question" key={idea.id}>
              <p>{idea.text}</p>
              <div className="actions inbox-item-actions">
                <button onClick={() => convert(idea)}>Turn into entry</button>
                {appendToEntry && sortedEntries.length > 0 && (
                  <span className="inbox-append">
                    <select
                      aria-label="Choose entry to append note"
                      value={selectedTarget}
                      onChange={event => setTargets({ ...targets, [idea.id]: event.target.value })}
                    >
                      <option value="">Append to entry…</option>
                      {sortedEntries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                    </select>
                    {selectedTarget && (
                      <button type="button" onClick={() => appendToEntry(idea, selectedTarget)}>Append</button>
                    )}
                  </span>
                )}
                <button onClick={() => remove(idea.id)}>Remove</button>
              </div>
            </div>
          )
        }) : <p className="empty">Your inbox is empty. Capture an idea to save it here.</p>}
      </div>
    </>
  )
}
