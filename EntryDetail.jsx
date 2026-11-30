import React, { Fragment } from 'react'
import { relationshipText } from './archive'
import { characterGroups, characterSections, profileValues } from './character'

function LinkedText({ text, mentions, openEntry }) {
  let start = 0
  const links = mentions.matches(text).map(match => {
    const before = text.slice(start, match.index)
    start = match.index + match.text.length
    return (
      <Fragment key={match.index}>
        {before}
        <button className="link" onClick={() => openEntry(match.entry.id)}>@{match.entry.name}</button>
      </Fragment>
    )
  })
  return <>{links}{text.slice(start)}</>
}

function referenceExcerpt(source, target, mentions) {
  const profile = source.type === 'People' ? profileValues(source.profile) : []
  const fields = [source.description, source.notes, ...source.relations.map(relationshipText), ...profile].filter(Boolean)
  const targetName = target.name.toLowerCase()
  const relationship = source.relations.find(relation => relation.target.toLowerCase() === targetName)
  return fields.find(text => mentions.matches(text).some(match => match.entry.id === target.id))
    ?? (relationship && relationshipText(relationship))
}

function CharacterValue({ value, mentions, openEntry }) {
  return Array.isArray(value)
    ? <ul className="detail-list">{value.map((item, index) => <li key={index}>
        <LinkedText text={item} mentions={mentions} openEntry={openEntry} />
      </li>)}</ul>
    : <LinkedText text={value} mentions={mentions} openEntry={openEntry} />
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

function EntryFacts({ entry, mentions, openEntry }) {
  const facts = [['Type', entry.type], ['Status', entry.status], ['Region', entry.region],
    ['Era', entry.era], ['Date', entry.date]]
  return (
    <aside className="entry-facts" aria-labelledby="entry-facts-title">
      <h2 id="entry-facts-title">At a glance</h2>
      <dl>
        {facts.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {entry.aliases.length > 0 && <div className="entry-facts-aliases">
        <h3>Also known as</h3>
        <ul className="detail-list">{entry.aliases.map((alias, index) => <li key={index}>{alias}</li>)}</ul>
      </div>}
      {entry.type === 'People' && entry.profile &&
        <CharacterFacts profile={entry.profile} mentions={mentions} openEntry={openEntry} />}
    </aside>
  )
}

export default function EntryDetail({ entry, entries, mentions, openEntry, browse, edit, togglePin, remove }) {
  const references = entries.filter(source => source.id !== entry.id)
    .map(source => ({ source, excerpt: referenceExcerpt(source, entry, mentions) }))
    .filter(reference => reference.excerpt)
  const description = entry.description || 'No description yet.'
  const missing = mentions.missing(entry.description || '')

  return (
    <div className="detail">
      <button className="textbtn" onClick={browse}>← Encyclopedia</button>
      <div className="pagehead">
        <h1>{entry.name}</h1>
        <div className="actions">
          <button className="btn" onClick={togglePin}>{entry.pinned ? 'Unpin' : 'Pin entry'}</button>
          <button className="btn primary" onClick={() => edit(entry)}>Edit entry</button>
        </div>
      </div>
      <div className="entry-layout">
        <div className="entry-article">
          <section>
            <h2>About</h2>
            <p><LinkedText text={description} mentions={mentions} openEntry={openEntry} /></p>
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
                : <p><LinkedText text={entry.profile[key]} mentions={mentions} openEntry={openEntry} /></p>}
            </section>
          ))}
          {entry.notes && <section><h2>Notes &amp; accounts</h2>
            <p><LinkedText text={entry.notes} mentions={mentions} openEntry={openEntry} /></p>
          </section>}
          <section>
            <h2>Relationships</h2>
            {entry.relations.length ? <ul className="detail-list">
              {entry.relations.map((relation, index) => {
                const linked = entries.find(item => item.name.toLowerCase() === relation.target.toLowerCase())
                const target = linked
                  ? <button className="link" onClick={() => openEntry(linked.id)}>{relation.target}</button>
                  : <LinkedText text={relation.target} mentions={mentions} openEntry={openEntry} />
                return <li key={index}>
                  {relation.kind && <LinkedText text={relation.kind} mentions={mentions} openEntry={openEntry} />}
                  {relation.kind && relation.target && ' · '}{relation.target && target}
                  {relation.when && <span className="subtle">{(relation.kind || relation.target) && ' · '}
                    <LinkedText text={relation.when} mentions={mentions} openEntry={openEntry} /></span>}
                </li>
              })}
            </ul>
              : <p className="subtle">No named relationships recorded yet.</p>}
          </section>
          <section>
            <h2>Open questions</h2>
            {entry.questions.length ? <ul className="detail-list">
              {entry.questions.map((question, index) => <li key={index}>{question}</li>)}
            </ul> : <p className="subtle">No open questions recorded.</p>}
          </section>
          <section>
            <h2>Referenced in</h2>
            {references.length ? references.map(({ source, excerpt }) => (
              <div className="question" key={source.id}>
                <button onClick={() => openEntry(source.id)}>{source.name}</button>
                <p className="subtle">{excerpt.slice(0, 200)}</p>
              </div>
            )) : <p className="subtle">No backlinks yet.</p>}
          </section>
          <button className="textbtn danger" onClick={remove}>Delete entry</button>
        </div>
        <EntryFacts entry={entry} mentions={mentions} openEntry={openEntry} />
      </div>
    </div>
  )
}
