import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { types } from './data'
import { statuses } from './archive'
import { characterGroups, characterSections } from './character'
import { randomPrompt } from './prompts.js'

function Dialog({ id, title, onClose, children }) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog id={id} ref={ref} aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </dialog>
  )
}

function EntryList({ title, itemName, addLabel, columns, initial = [] }) {
  const [rows, setRows] = useState(() => initial.map((values, id) => ({ values, id })))
  const nextId = useRef(initial.length)
  const addButton = useRef(null)

  function add() {
    const id = nextId.current++
    setRows(previous => [...previous, { id, values: {}, focus: true }])
  }

  return (
    <fieldset className="wide entry-list">
      <legend>{title}</legend>
      {rows.map(({ id, values, focus }, index) => (
        <div className={columns.length > 1 ? 'editor-row relationship-row' : 'editor-row'} key={id}>
          {columns.map(([field, label, listId], column) => (
            <label key={field}>{label}
              <input name={field} defaultValue={values[field]} list={listId} autoFocus={focus && column === 0} />
            </label>
          ))}
          <button type="button" className="btn" aria-label={`Remove ${itemName} ${index + 1}`}
            onClick={() => { setRows(previous => previous.filter(row => row.id !== id)); addButton.current.focus() }}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="btn" ref={addButton} onClick={add}>{addLabel}</button>
    </fieldset>
  )
}

function CharacterField({ field, profile, prose }) {
  const [key, label, kind] = field
  const name = `profile.${key}`
  if (kind === 'list') {
    return <EntryList title={label} itemName={label.toLowerCase()} addLabel="Add item"
      columns={[[name, label]]} initial={profile[key]?.map(value => ({ [name]: value }))} />
  }
  return prose
    ? <label className="wide">{label}<textarea name={name} defaultValue={profile[key]} /></label>
    : <label>{label}<input name={name} defaultValue={profile[key]} /></label>
}

function CharacterFields({ profile = {}, visible }) {
  return (
    <div className="wide character-fields" hidden={!visible}>
      <h2>Character profile</h2>
      {characterGroups.map(([group, fields]) => (
        <details key={group}>
          <summary>{group}</summary>
          <div className="formgrid">
            {fields.map(field => <CharacterField key={field[0]} field={field} profile={profile} />)}
          </div>
        </details>
      ))}
      <details>
        <summary>Biography</summary>
        <div className="formgrid">
          {characterSections.map(field => <CharacterField key={field[0]} field={field} profile={profile} prose />)}
        </div>
      </details>
    </div>
  )
}

function wordCount(text = '') {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

function mentionContext(value, caret) {
  const before = value.slice(0, caret)
  const match = /(^|[\s([(])@([^@\n]*)$/.exec(before)
  if (!match) return null
  return {
    query: match[2],
    start: before.length - match[2].length - 1,
    end: caret,
  }
}

function MentionTextarea({ name, label, value, onChange, entries, className, style, placeholder }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const matches = useMemo(() => {
    const textarea = ref.current
    if (!textarea) return []
    const context = mentionContext(value, textarea.selectionStart)
    if (!context) return []
    const q = context.query.toLowerCase()
    return entries.filter(entry => {
      const names = [entry.name, ...(entry.aliases ?? [])]
      return names.some(item => item.toLowerCase().includes(q))
    }).slice(0, 8)
  }, [value, entries, open])

  function syncOpen() {
    const textarea = ref.current
    if (!textarea) return
    setOpen(Boolean(mentionContext(value, textarea.selectionStart)))
    setActive(0)
  }

  function insertMention(entryName) {
    const textarea = ref.current
    if (!textarea) return
    const context = mentionContext(value, textarea.selectionStart)
    if (!context) return
    const next = `${value.slice(0, context.start)}@${entryName}${value.slice(context.end)}`
    onChange(next)
    const caret = context.start + entryName.length + 1
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(caret, caret)
    })
    setOpen(false)
  }

  function onKeyDown(event) {
    if (!open || !matches.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(previous => (previous + 1) % matches.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(previous => (previous - 1 + matches.length) % matches.length)
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      insertMention(matches[active].name)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    }
  }

  return (
    <label className={`wide mention-wrap ${className ?? ''}`}>{label}
      <textarea
        ref={ref}
        name={name}
        value={value}
        style={style}
        placeholder={placeholder}
        onChange={event => onChange(event.target.value)}
        onClick={syncOpen}
        onKeyUp={syncOpen}
        onKeyDown={onKeyDown}
      />
      {open && matches.length > 0 && (
        <ul className="mention-menu" role="listbox">
          {matches.map((entry, index) => (
            <li key={entry.id} role="option" aria-selected={index === active}>
              <button
                type="button"
                className={index === active ? 'mention-option active' : 'mention-option'}
                onMouseDown={event => event.preventDefault()}
                onClick={() => insertMention(entry.name)}
                onMouseEnter={() => setActive(index)}
              >
                {entry.name}
                <small>{entry.type}{entry.aliases?.length ? ` · also ${entry.aliases.slice(0, 2).join(', ')}` : ''}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  )
}

function TagField({ tags, setTags, suggestions }) {
  const [draft, setDraft] = useState('')

  function addTag(raw) {
    const next = raw.split(',').map(tag => tag.trim()).filter(Boolean)
    if (!next.length) return
    setTags(previous => [...new Set([...previous, ...next])])
    setDraft('')
  }

  return (
    <label className="wide tag-field">Tags
      <div className="tag-input-row">
        {tags.map(tag => (
          <button key={tag} type="button" className="tag-pill" onClick={() => setTags(previous => previous.filter(item => item !== tag))}
            aria-label={`Remove tag ${tag}`}>
            {tag} ×
          </button>
        ))}
        <input
          className="tag-text"
          list="tag-suggestions"
          value={draft}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault()
              addTag(draft)
            }
          }}
          onBlur={() => addTag(draft)}
          placeholder="Add tags, comma-separated"
        />
      </div>
      <datalist id="tag-suggestions">
        {suggestions.map(tag => <option key={tag} value={tag} />)}
      </datalist>
      <input type="hidden" name="tags" value={tags.join(', ')} />
    </label>
  )
}

export function EntryEditor({ initial, entries = [], onCancel, onSave }) {
  const [entryType, setEntryType] = useState(initial.type ?? types[0])
  const [description, setDescription] = useState(initial.description ?? '')
  const [notes, setNotes] = useState(initial.notes ?? '')
  const [tags, setTags] = useState(initial.tags ?? [])
  const [dirty, setDirty] = useState(false)
  const [promptIndex, setPromptIndex] = useState(0)
  const formRef = useRef(null)
  const questionsRef = useRef(null)

  const tagSuggestions = useMemo(() => [...new Set(entries.flatMap(entry => entry.tags ?? []))].sort(), [entries])
  const regions = useMemo(() => [...new Set(entries.map(entry => entry.region).filter(Boolean))].sort(), [entries])
  const eras = useMemo(() => [...new Set(entries.map(entry => entry.era).filter(Boolean))].sort(), [entries])
  const entryNames = useMemo(() => entries.map(entry => entry.name).filter(Boolean).sort(), [entries])

  const activePrompt = randomPrompt(entryType, promptIndex)
  const descriptionWords = wordCount(description)

  function requestCancel() {
    if (dirty && !window.confirm('Discard unsaved changes?')) return
    onCancel()
  }

  function insertPromptIntoDescription() {
    const block = description.trim() ? `\n\n${activePrompt}` : activePrompt
    setDescription(previous => previous + block)
    setDirty(true)
  }

  function insertPromptAsQuestion() {
    const list = questionsRef.current
    if (!list) return
    const addButton = list.querySelector('fieldset > button.btn')
    addButton?.click()
    const inputs = list.querySelectorAll('input[name="questions"]')
    const last = inputs[inputs.length - 1]
    if (last) {
      last.value = activePrompt
      last.dispatchEvent(new Event('input', { bubbles: true }))
    }
    setDirty(true)
  }

  function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const takeList = field => {
      const values = fields.getAll(field).map(value => value.trim())
      fields.delete(field)
      return values
    }
    const aliases = takeList('aliases').filter(Boolean)
    const questions = takeList('questions').filter(Boolean)
    const kinds = takeList('kind')
    const targets = takeList('target')
    const dates = takeList('when')
    const relations = kinds.map((kind, index) => ({ kind, target: targets[index], when: dates[index] }))
      .filter(({ kind, target, when }) => kind || target || when)
    const profile = {}
    const profileFields = characterGroups.flatMap(([, group]) => group).concat(characterSections)
    for (const [key, , kind] of profileFields) {
      const values = takeList(`profile.${key}`).filter(Boolean)
      if (values.length) profile[key] = kind === 'list' ? values : values[0]
    }
    const tagField = fields.get('tags') ?? ''
    fields.delete('tags')
    const parsedTags = tagField.split(/[,\r\n]+/).map(tag => tag.trim()).filter(Boolean)
    const entry = Object.fromEntries(Array.from(fields, ([key, value]) => [key, value.trim()]))
    if (!entry.name) {
      event.currentTarget.elements.name.focus()
      return
    }
    onSave({
      ...initial, ...entry, description, notes, aliases, questions, relations, tags: parsedTags,
      ...(entryType === 'People' && { profile }),
      pinned: fields.has('pinned'),
    })
  }

  return (
    <form className="entry-editor" ref={formRef} onSubmit={submit} onInput={() => setDirty(true)}>
      <div className="pagehead">
        <h1>{initial.id ? 'Edit entry' : 'New entry'}</h1>
        <div className="actions">
          <button type="button" className="btn" onClick={requestCancel}>Cancel</button>
          <button className="btn primary">Save entry</button>
        </div>
      </div>
      <div className="formgrid">
        <label>Name *<input name="name" defaultValue={initial.name} required /></label>
        <label>Type<select name="type" value={entryType} onChange={event => setEntryType(event.target.value)}>
          {types.map(type => <option key={type}>{type}</option>)}
        </select></label>
        <div className="wide editor-prompt-strip">
          <p><span className="eyebrow">Need inspiration?</span> {activePrompt}</p>
          <button type="button" className="btn" onClick={() => setPromptIndex(index => index + 1)}>Another prompt</button>
          <button type="button" className="btn" onClick={insertPromptIntoDescription}>Insert in description</button>
          <button type="button" className="btn" onClick={insertPromptAsQuestion}>Add as question</button>
        </div>
        <MentionTextarea
          name="description"
          label="Description"
          value={description}
          onChange={setDescription}
          entries={entries.filter(entry => entry.id !== initial.id)}
          placeholder="Write freely. Use @Entry name to connect ideas."
        />
        <p className="wide editor-wordcount" aria-live="polite">{descriptionWords} words in description</p>
        <label>Status<select name="status" defaultValue={initial.status ?? statuses[0]}>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <TagField tags={tags} setTags={setTags} suggestions={tagSuggestions} />
        <label>Region<input name="region" list="region-suggestions" defaultValue={initial.region} /></label>
        <label>Era<input name="era" list="era-suggestions" defaultValue={initial.era} /></label>
        <datalist id="region-suggestions">{regions.map(region => <option key={region} value={region} />)}</datalist>
        <datalist id="era-suggestions">{eras.map(era => <option key={era} value={era} />)}</datalist>
        <datalist id="related-entries">{entryNames.map(name => <option key={name} value={name} />)}</datalist>
        <label>Date or approximate date<input name="date" defaultValue={initial.date}
          placeholder="e.g. Two winters after the flood" /></label>
        <label>Sort order for timeline<input name="order" type="number" defaultValue={initial.order}
          placeholder="Optional number" step="any" /></label>
        <MentionTextarea
          name="notes"
          label="Notes / differing accounts"
          value={notes}
          onChange={setNotes}
          entries={entries.filter(entry => entry.id !== initial.id)}
          style={{ minHeight: 90 }}
        />
        <EntryList title="Aliases and former names" itemName="alias" addLabel="Add alias"
          columns={[[ 'aliases', 'Alias' ]]} initial={initial.aliases?.map(aliases => ({ aliases }))} />
        <CharacterFields profile={initial.profile} visible={entryType === 'People'} />
        <EntryList title="Relationships" itemName="relationship" addLabel="Add relationship"
          columns={[[ 'kind', 'Relationship' ], ['target', 'Related entry', 'related-entries'], ['when', 'Date or era']]}
          initial={initial.relations} />
        <div ref={questionsRef} className="wide">
          <EntryList title="Open questions" itemName="question" addLabel="Add question"
            columns={[[ 'questions', 'Question' ]]} initial={initial.questions?.map(questions => ({ questions }))} />
        </div>
        <label className="check-field"><input name="pinned" type="checkbox" defaultChecked={initial.pinned} />
          Pin to overview</label>
      </div>
      <p className="notice formatting-hint wide">
        Formatting: **bold**, *italic*, &gt; quote, ### subheading, - bullets, :::secret title … ::: for GM notes,
        and @mention linked entries. Missing mentions can become placeholders from the entry view.
      </p>
    </form>
  )
}

export function CaptureDialog({ draft, setDraft, onClose, onSave }) {
  function submit(event) {
    event.preventDefault()
    if (draft.trim()) onSave(draft.trim())
  }

  return (
    <Dialog id="captureDialog" title="Capture an idea" onClose={onClose}>
      <form onSubmit={submit}>
        <label>What would you like to remember?
          <textarea value={draft} onChange={event => setDraft(event.target.value)} autoFocus />
        </label>
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!draft.trim()}>Save to inbox</button>
        </div>
      </form>
    </Dialog>
  )
}

export function MapPinDialog({ places, position, onClose, onSave }) {
  function submit(event) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    onSave({ id: values.get('place'), x: Number(values.get('x')), y: Number(values.get('y')) })
  }

  return (
    <Dialog id="map-pin" title="Place a map pin" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="formgrid">
          <label className="wide">Place<select name="place" autoFocus>
            {places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
          </select></label>
          <label>From left (%)<input name="x" type="number" min="0" max="100" step="any"
            defaultValue={Math.round(position.x * 10) / 10} required /></label>
          <label>From top (%)<input name="y" type="number" min="0" max="100" step="any"
            defaultValue={Math.round(position.y * 10) / 10} required /></label>
        </div>
        <div className="dialogactions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Add pin</button>
        </div>
      </form>
    </Dialog>
  )
}