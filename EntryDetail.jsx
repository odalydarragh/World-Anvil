import React, { Fragment, useState } from 'react'
import { relationshipText } from './archive'
import { characterGroups, characterSections, profileValues } from './character'
import { RichText } from './markdown.jsx'

function collectProse(entry) {
  const profile = entry.type === 'People' ? profileValues(entry.profile) : []
  return [entry.description, entry.notes, ...profile].filter(Boolean)
}

function wordCount(texts) {
  const joined = texts.join(' ')
  const trimmed = joined.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

function formatUpdated(timestamp) {
  if (!timestamp) return null
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
  } catch {
    return null
  }
}

function findEntryByNameOrAlias(entries, target) {
  const key = target?.trim().toLowerCase()
  if (!key) return null
  return entries.find(item => item.name.toLowerCase() === key)
    ?? entries.find(item => (item.aliases ?? []).some(alias => alias.toLowerCase() === key))
    ?? null
}

function missingMentions(entry, mentions, entries) {
  const names = new Set()
  const texts = collectProse(entry)
  for (const text of texts) {
    for (const name of mentions.missing(text)) names.add(name)
  }
  for (const relation of entry.relations ?? []) {
    const target = relation.target?.trim()
    if (!target) continue
    if (!findEntryByNameOrAlias(entries, target)) names.add(target)
  }
  return [...names]
}

function mentionBacklinkExcerpt(source, target, mentions) {
  const texts = collectProse(source)
  const hit = texts.find(text => mentions.matches(text).some(match => match.entry.id === target.id))
  return hit?.slice(0, 200)
}

function CharacterValue({ value, mentions, openEntry }) {
  return Array.isArray(value)
    ? <ul className="detail-list">{value.map((item, index) => <li key={index}>
        <RichText text={item} mentions={mentions} openEntry={openEntry} />
      </li>)}</ul>
    : <RichText text={value} mentions={mentions} openEntry={openEntry} />
}

function CharacterFacts({ profile, mentions, openEntry }) {
  return characterGroups.map(([group, fields]) => {
    const recorded = fields.filter(([key]) => profile[key]?.length)
    if (!recorded.length) return null
    return (
      <div className="character-facts" key={group}>
        <h3>{group}</h3>
        <dl>{recorded.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd><CharacterValue value={profile[key]} mentions={mentions} openEntry={openEntry} /></dd>
          </div>
        ))}</dl>
      </div>
    )
  })
}

function EntryFacts({
  entry,
  mentions,
  openEntry,
  words,
  updatedLabel,
  pinnedOnMap,
  openOnMap,
}) {
  const facts = [['Type', entry.type], ['Status', entry.status], ['Region', entry.region],
    ['Era', entry.era], ['Date', entry.date]]
  return (
    <aside className="entry-facts" aria-labelledby="entry-facts-title">
      <h2 id="entry-facts-title">At a glance</h2>
      <dl>
        {facts.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
        {words > 0 && <div><dt>Words</dt><dd>{words}</dd></div>}
        {updatedLabel && <div><dt>Updated</dt><dd>{updatedLabel}</dd></div>}
      </dl>
      {entry.tags?.length > 0 && (
        <div className="entry-facts-tags">
          <h3>Tags</h3>
          <div className="tag-pills" role="list">
            {entry.tags.map(tag => <span className="tag-pill" role="listitem" key={tag}>{tag}</span>)}
          </div>
        </div>
      )}
      {pinnedOnMap && openOnMap && (
        <p className="entry-meta-strip">
          <button type="button" className="btn" onClick={() => openOnMap(entry.id)}>View on map</button>
        </p>
      )}
      {entry.aliases.length > 0 && <div className="entry-facts-aliases">
        <h3>Also known as</h3>
        <ul className="detail-list">{entry.aliases.map((alias, index) => <li key={index}>{alias}</li>)}</ul>
      </div>}
      {entry.type === 'People' && entry.profile &&
        <CharacterFacts profile={entry.profile} mentions={mentions} openEntry={openEntry} />}
    </aside>
  )
}

export default function EntryDetail({
  entry,
  entries,
  mentions,
  openEntry,
  browse,
  edit,
  togglePin,
  remove,
  duplicate,
  addQuestion,
  resolveQuestion,
  exportEntry,
  openOnMap,
  pinnedOnMap = false,
}) {
  const [questionDraft, setQuestionDraft] = useState('')
  const targetNames = new Set([entry.name, ...(entry.aliases ?? [])].map(name => name.toLowerCase()))

  const relationBacklinks = entries.filter(source => source.id !== entry.id).flatMap(source =>
    (source.relations ?? []).filter(relation => targetNames.has(relation.target?.trim().toLowerCase()))
      .map(relation => ({
        source,
        excerpt: relationshipText(relation),
        kind: 'relation',
      })))

  const mentionBacklinks = entries.filter(source => source.id !== entry.id)
    .map(source => ({ source, excerpt: mentionBacklinkExcerpt(source, entry, mentions) }))
    .filter(reference => reference.excerpt)
    .filter(reference => !relationBacklinks.some(item => item.source.id === reference.source.id))

  const missing = missingMentions(entry, mentions, entries)
  const description = entry.description || 'No description yet.'
  const words = wordCount(collectProse(entry))
  const updatedLabel = formatUpdated(entry.updated)

  function submitQuestion(event) {
    event.preventDefault()
    const text = questionDraft.trim()
    if (!text || !addQuestion) return
    addQuestion(text)
    setQuestionDraft('')
  }

  return (
    <div className="detail">
      <button className="textbtn" onClick={browse}>← Encyclopedia</button>
      <div className="pagehead">
        <h1>{entry.name}</h1>
        <div className="actions">
          {duplicate && <button type="button" className="btn" onClick={() => duplicate(entry)}>Duplicate</button>}
          {exportEntry && <button type="button" className="btn" onClick={() => exportEntry(entry)}>Export .md</button>}
          <button className="btn" onClick={togglePin}>{entry.pinned ? 'Unpin' : 'Pin entry'}</button>
          <button className="btn primary" onClick={() => edit(entry)}>Edit entry</button>
        </div>
      </div>
      <div className="entry-layout">
        <div className="entry-article">
          <section>
            <h2>About</h2>
            {entry.description
              ? <RichText text={description} mentions={mentions} openEntry={openEntry} />
              : <p className="subtle">{description}</p>}
            {missing.map((name, index) => (
              <Fragment key={name}>
                {index > 0 && ' '}
                <button className="btn" onClick={() => edit({ name, type: 'Other lore', status: 'Idea' })}>
                  + Create placeholder: {name}
                </button>
              </Fragment>
            ))}
          </section>
          {entry.type === 'People' && characterSections.map(([key, label]) => entry.profile?.[key] && (
            <section key={key}>
              <h2>{label}</h2>
              {Array.isArray(entry.profile[key])
                ? <CharacterValue value={entry.profile[key]} mentions={mentions} openEntry={openEntry} />
                : <RichText text={entry.profile[key]} mentions={mentions} openEntry={openEntry} />}
            </section>
          ))}
          {entry.notes && <section><h2>Notes &amp; accounts</h2>
            <RichText text={entry.notes} mentions={mentions} openEntry={openEntry} />
          </section>}
          <section>
            <h2>Relationships</h2>
            {entry.relations.length ? <ul className="detail-list">
              {entry.relations.map((relation, index) => {
                const linked = findEntryByNameOrAlias(entries, relation.target)
                const target = linked
                  ? <button className="link" onClick={() => openEntry(linked.id)}>{relation.target}</button>
                  : <RichText text={relation.target} mentions={mentions} openEntry={openEntry} />
                return <li key={index}>
                  {relation.kind && <RichText text={relation.kind} mentions={mentions} openEntry={openEntry} />}
                  {relation.kind && relation.target && ' · '}{relation.target && target}
                  {relation.when && <span className="subtle">{(relation.kind || relation.target) && ' · '}
                    <RichText text={relation.when} mentions={mentions} openEntry={openEntry} /></span>}
                </li>
              })}
            </ul>
              : <p className="subtle">No named relationships recorded yet.</p>}
          </section>
          <section>
            <h2>Open questions</h2>
            {entry.questions.length ? <ul className="detail-list">
              {entry.questions.map((question, index) => (
                <li key={index} className="question-row">
                  <span>{question}</span>
                  {resolveQuestion && (
                    <button type="button" className="btn question-resolve" onClick={() => resolveQuestion(index)}>
                      Resolve
                    </button>
                  )}
                </li>
              ))}
            </ul> : <p className="subtle">No open questions recorded.</p>}
            {addQuestion && (
              <form className="detail-inline-question" onSubmit={submitQuestion}>
                <input
                  value={questionDraft}
                  onChange={event => setQuestionDraft(event.target.value)}
                  placeholder="Add an open question…"
                  aria-label="New open question"
                />
                <button type="submit" className="btn" disabled={!questionDraft.trim()}>Add question</button>
              </form>
            )}
          </section>
          <section>
            <h2>Referenced in</h2>
            {relationBacklinks.length || mentionBacklinks.length ? (
              <div className="backlink-group">
                {relationBacklinks.length > 0 && (
                  <div>
                    <h3>Structured relationships</h3>
                    {relationBacklinks.map(({ source, excerpt }) => (
                      <div className="question" key={`rel-${source.id}`}>
                        <button onClick={() => openEntry(source.id)}>{source.name}</button>
                        <p className="subtle">{excerpt.slice(0, 200)}</p>
                      </div>
                    ))}
                  </div>
                )}
                {mentionBacklinks.length > 0 && (
                  <div>
                    <h3>Mentions in prose</h3>
                    {mentionBacklinks.map(({ source, excerpt }) => (
                      <div className="question" key={`men-${source.id}`}>
                        <button onClick={() => openEntry(source.id)}>{source.name}</button>
                        <p className="subtle">{excerpt}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : <p className="subtle">No backlinks yet.</p>}
          </section>
          <button className="textbtn danger" onClick={remove}>Delete entry</button>
        </div>
        <EntryFacts entry={entry} mentions={mentions} openEntry={openEntry} words={words}
          updatedLabel={updatedLabel} pinnedOnMap={pinnedOnMap} openOnMap={openOnMap} />
      </div>
    </div>
  )
}