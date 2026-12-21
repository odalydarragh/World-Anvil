import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { types } from './data'
import { makeMentions, statuses } from './archive'
import { characterGroups, characterSections } from './character'
import { randomPrompt } from './prompts.js'
import { mentionContext } from './mention.js'
import { RichText } from './markdown.jsx'

function Dialog({ id, title, onClose, children }) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      id={id}
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </dialog>
  )
}

function EntryList({ title, itemName, addLabel, columns, initial = [], apiRef, onStructureChange }) {
  const [rows, setRows] = useState(() => initial.map((values, id) => ({ values, id })))
  const nextId = useRef(initial.length)
  const addButton = useRef(null)

  function add(values = {}) {
    const id = nextId.current++
    setRows(previous => [...previous, { id, values, focus: true }])
    onStructureChange?.()
  }

  if (apiRef) apiRef.current = { add }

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
            onClick={() => {
              setRows(previous => previous.filter(row => row.id !== id))
              onStructureChange?.()
              addButton.current.focus()
            }}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="btn" ref={addButton} onClick={() => add({})}>{addLabel}</button>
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

function MentionTextarea({ name, label, value, onChange, entries, className, style, placeholder, inputLabel }) {
  const ref = useRef(null)
  const listId = useId()
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const previousQuery = useRef('')

  const context = useMemo(() => mentionContext(value, caret), [value, caret])

  const matches = useMemo(() => {
    if (!context) return []
    const q = context.query.toLowerCase()
    return entries.filter(entry => {
      const names = [entry.name, ...(entry.aliases ?? [])]
      return names.some(item => item.toLowerCase().includes(q))
    }).slice(0, 8)
  }, [context, entries])

  const expanded = Boolean(context && matches.length && !dismissed)

  useEffect(() => {
    const query = context?.query ?? ''
    if (query !== previousQuery.current) {
      setActive(0)
      previousQuery.current = query
    }
  }, [context?.query])

  useEffect(() => {
    if (!context) setDismissed(false)
  }, [context])

  function syncCaret() {
    const textarea = ref.current
    if (!textarea) return
    setCaret(textarea.selectionStart)
  }

  function insertMention(entryName) {
    const textarea = ref.current
    if (!textarea) return
    const at = mentionContext(value, textarea.selectionStart)
    if (!at) return
    const tail = value.slice(at.end)
    const spacer = tail && !/^\s/.test(tail) ? ' ' : tail ? '' : ' '
    const next = `${value.slice(0, at.start)}@${entryName}${spacer}${tail}`
    onChange(next)
    const nextCaret = at.start + entryName.length + 1 + spacer.length
    setDismissed(true)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(nextCaret, nextCaret)
      setCaret(nextCaret)
    })
  }

  function onKeyDown(event) {
    if (expanded) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActive(previous => (previous + 1) % matches.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActive(previous => (previous - 1 + matches.length) % matches.length)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        insertMention(matches[active].name)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setDismissed(true)
        return
      }
    }
  }

  const activeOptionId = expanded && matches[active] ? `${listId}-opt-${matches[active].id}` : undefined

  return (
    <label className={`wide mention-wrap ${className ?? ''}`}>
      {label !== false && label}
      <span className="mention-input-wrap">
        <textarea
          ref={ref}
          name={name}
          value={value}
          style={style}
          placeholder={placeholder}
          aria-label={label === false ? inputLabel : undefined}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          onChange={event => {
            onChange(event.target.value)
            setCaret(event.target.selectionStart)
            setDismissed(false)
          }}
          onClick={syncCaret}
          onSelect={syncCaret}
          onKeyUp={syncCaret}
          onKeyDown={onKeyDown}
        />
        {expanded && (
          <ul className="mention-menu" id={listId} role="listbox">
            {matches.map((entry, index) => (
              <li
                key={entry.id}
                id={`${listId}-opt-${entry.id}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? 'mention-option active' : 'mention-option'}
                onMouseDown={event => event.preventDefault()}
                onClick={() => insertMention(entry.name)}
                onMouseEnter={() => setActive(index)}
              >
                {entry.name}
                <small>{entry.type}{entry.aliases?.length ? ` · also ${entry.aliases.slice(0, 2).join(', ')}` : ''}</small>
              </li>
            ))}
          </ul>
        )}
      </span>
    </label>
  )
}

function FieldModeToggle({ mode, onModeChange, label }) {
  return (
    <div className="editor-field-head wide">
      <span className="editor-field-label">{label}</span>
      <div className="segmented editor-field-toggle" role="group" aria-label={`${label} mode`}>
        <button type="button" className="btn" aria-pressed={mode === 'write'} onClick={() => onModeChange('write')}>Write</button>
        <button type="button" className="btn" aria-pressed={mode === 'preview'} onClick={() => onModeChange('preview')}>Preview</button>
      </div>
    </div>
  )
}

function TagField({ tags, setTags, suggestions, onTagsChange }) {
  const [draft, setDraft] = useState('')

  function addTag(raw) {
    const next = raw.split(',').map(tag => tag.trim()).filter(Boolean)
    if (!next.length) return
    setTags(previous => [...new Set([...previous, ...next])])
    onTagsChange?.()
    setDraft('')
  }

  return (
    <label className="wide tag-field">Tags
      <div className="tag-input-row">
        {tags.map(tag => (
          <button key={tag} type="button" className="tag-pill" onClick={() => {
            setTags(previous => previous.filter(item => item !== tag))
            onTagsChange?.()
          }}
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

const PORTRAIT_MAX_BYTES = 10 * 1024 * 1024

export function EntryEditor({ initial, entries = [], calendarEras = [], onCancel, onSave }) {
  const [entryType, setEntryType] = useState(initial.type ?? types[0])
  const [description, setDescription] = useState(initial.description ?? '')
  const [notes, setNotes] = useState(initial.notes ?? '')
  const [tags, setTags] = useState(initial.tags ?? [])
  const [image, setImage] = useState(initial.image ?? '')
  const [descriptionMode, setDescriptionMode] = useState('write')
  const [notesMode, setNotesMode] = useState('write')
  const [dirty, setDirty] = useState(false)
  const [promptIndex, setPromptIndex] = useState(0)
  const formRef = useRef(null)
  const questionsApi = useRef(null)

  const markDirty = () => setDirty(true)
  const previewMentions = useMemo(() => makeMentions(entries), [entries])
  const previewOpenEntry = id => {
    const found = entries.find(entry => entry.id === id)
    if (found) window.alert(`Preview link: ${found.name}`)
  }

  const tagSuggestions = useMemo(() => [...new Set(entries.flatMap(entry => entry.tags ?? []))].sort(), [entries])
  const regions = useMemo(() => [...new Set(entries.map(entry => entry.region).filter(Boolean))].sort(), [entries])
  const eras = useMemo(() => [...new Set([
    ...calendarEras.map(era => era.name).filter(Boolean),
    ...entries.map(entry => entry.era).filter(Boolean),
  ])].sort(), [entries, calendarEras])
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
    const prompt = activePrompt.trim()
    const form = formRef.current
    if (form) {
      const existing = [...form.querySelectorAll('input[name="questions"]')].map(input => input.value.trim())
      if (existing.includes(prompt)) return
    }
    questionsApi.current?.add({ questions: activePrompt })
    markDirty()
  }

  function onPortraitFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !file.type.startsWith('image/') || file.size > PORTRAIT_MAX_BYTES) return
    const reader = new FileReader()
    reader.onload = () => {
      setImage(String(reader.result ?? ''))
      markDirty()
    }
    reader.readAsDataURL(file)
  }

  function removePortrait() {
    setImage('')
    markDirty()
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
      image,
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
        <FieldModeToggle mode={descriptionMode} onModeChange={setDescriptionMode} label="Description" />
        {descriptionMode === 'write' ? (
          <MentionTextarea
            name="description"
            label={false}
            inputLabel="Description"
            value={description}
            onChange={value => { setDescription(value); markDirty() }}
            entries={entries.filter(entry => entry.id !== initial.id)}
            placeholder="Write freely. Use @Entry name to connect ideas."
          />
        ) : (
          <div className="wide editor-preview-pane" aria-label="Description preview">
            {description.trim()
              ? <RichText text={description} mentions={previewMentions} openEntry={previewOpenEntry} />
              : <p className="subtle">Nothing to preview yet.</p>}
          </div>
        )}
        <p className="wide editor-wordcount" aria-live="polite">{descriptionWords} words in description</p>
        <fieldset className="wide editor-portrait">
          <legend>Illustration / Portrait</legend>
          {image && !image.startsWith('idb:') && (
            <figure className="editor-portrait-preview">
              <img src={image} alt="" />
            </figure>
          )}
          <div className="editor-portrait-actions">
            <label className="btn">
              Upload image
              <input type="file" accept="image/*" hidden onChange={onPortraitFile} />
            </label>
            {image && <button type="button" className="btn" onClick={removePortrait}>Remove image</button>}
          </div>
          <p className="subtle">JPEG, PNG, or WebP up to 10&nbsp;MB. Stored locally in this browser.</p>
        </fieldset>
        <label>Status<select name="status" defaultValue={initial.status ?? statuses[0]}>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <TagField tags={tags} setTags={setTags} suggestions={tagSuggestions} onTagsChange={markDirty} />
        <label>Region<input name="region" list="region-suggestions" defaultValue={initial.region} /></label>
        <label>Era<input name="era" list="era-suggestions" defaultValue={initial.era} /></label>
        <datalist id="region-suggestions">{regions.map(region => <option key={region} value={region} />)}</datalist>
        <datalist id="era-suggestions">{eras.map(era => <option key={era} value={era} />)}</datalist>
        <datalist id="related-entries">{entryNames.map(name => <option key={name} value={name} />)}</datalist>
        <label>Date or approximate date<input name="date" defaultValue={initial.date}
          placeholder="e.g. Two winters after the flood" /></label>
        <label>Sort order for timeline<input name="order" type="number" defaultValue={initial.order}
          placeholder="Optional number" step="any" /></label>
        <FieldModeToggle mode={notesMode} onModeChange={setNotesMode} label="Notes / differing accounts" />
        {notesMode === 'write' ? (
          <MentionTextarea
            name="notes"
            label={false}
            inputLabel="Notes"
            value={notes}
            onChange={value => { setNotes(value); markDirty() }}
            entries={entries.filter(entry => entry.id !== initial.id)}
            style={{ minHeight: 90 }}
          />
        ) : (
          <div className="wide editor-preview-pane" aria-label="Notes preview">
            {notes.trim()
              ? <RichText text={notes} mentions={previewMentions} openEntry={previewOpenEntry} />
              : <p className="subtle">Nothing to preview yet.</p>}
          </div>
        )}
        <EntryList title="Aliases and former names" itemName="alias" addLabel="Add alias"
          onStructureChange={markDirty}
          columns={[[ 'aliases', 'Alias' ]]} initial={initial.aliases?.map(aliases => ({ aliases }))} />
        <CharacterFields profile={initial.profile} visible={entryType === 'People'} />
        <EntryList title="Relationships" itemName="relationship" addLabel="Add relationship"
          onStructureChange={markDirty}
          columns={[[ 'kind', 'Relationship' ], ['target', 'Related entry', 'related-entries'], ['when', 'Date or era']]}
          initial={initial.relations} />
        <div className="wide">
          <EntryList title="Open questions" itemName="question" addLabel="Add question"
            apiRef={questionsApi}
            onStructureChange={markDirty}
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

  function onCaptureKeyDown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      if (draft.trim()) onSave(draft.trim())
    }
  }

  return (
    <Dialog id="captureDialog" title="Capture an idea" onClose={onClose}>
      <form onSubmit={submit}>
        <label>What would you like to remember?
          <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={onCaptureKeyDown} autoFocus />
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