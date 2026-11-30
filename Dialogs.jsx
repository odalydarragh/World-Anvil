import React, { useLayoutEffect, useRef, useState } from 'react'
import { types } from './data'
import { statuses } from './archive'
import { characterGroups, characterSections } from './character'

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
          {columns.map(([field, label], column) => (
            <label key={field}>{label}
              <input name={field} defaultValue={values[field]} autoFocus={focus && column === 0} />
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

export function EntryEditor({ initial, onCancel, onSave }) {
  const [entryType, setEntryType] = useState(initial.type ?? types[0])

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
    const entry = Object.fromEntries(Array.from(fields, ([key, value]) => [key, value.trim()]))
    if (!entry.name) {
      event.currentTarget.elements.name.focus()
      return
    }
    onSave({
      ...initial, ...entry, aliases, questions, relations,
      ...(entryType === 'People' && { profile }),
      pinned: fields.has('pinned'),
    })
  }

  return (
    <form className="entry-editor" onSubmit={submit}>
      <div className="pagehead">
        <h1>{initial.id ? 'Edit entry' : 'New entry'}</h1>
        <div className="actions">
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn primary">Save entry</button>
        </div>
      </div>
      <div className="formgrid">
        <label>Name *<input name="name" defaultValue={initial.name} required /></label>
        <label>Type<select name="type" value={entryType} onChange={event => setEntryType(event.target.value)}>
          {types.map(type => <option key={type}>{type}</option>)}
        </select></label>
        <label className="wide">Description<textarea name="description" defaultValue={initial.description}
          placeholder="Write freely. Use @Entry name to connect ideas." /></label>
        <label>Status<select name="status" defaultValue={initial.status ?? statuses[0]}>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <label>Region<input name="region" defaultValue={initial.region} /></label>
        <label>Era<input name="era" defaultValue={initial.era} /></label>
        <label>Date or approximate date<input name="date" defaultValue={initial.date}
          placeholder="e.g. Two winters after the flood" /></label>
        <label>Sort order for timeline<input name="order" type="number" defaultValue={initial.order}
          placeholder="Optional number" step="any" /></label>
        <label className="wide">Notes / differing accounts<textarea name="notes"
          defaultValue={initial.notes} style={{ minHeight: 90 }} /></label>
        <EntryList title="Aliases and former names" itemName="alias" addLabel="Add alias"
          columns={[[ 'aliases', 'Alias' ]]} initial={initial.aliases?.map(aliases => ({ aliases }))} />
        <CharacterFields profile={initial.profile} visible={entryType === 'People'} />
        <EntryList title="Relationships" itemName="relationship" addLabel="Add relationship"
          columns={[[ 'kind', 'Relationship' ], ['target', 'Related entry'], ['when', 'Date or era']]}
          initial={initial.relations} />
        <EntryList title="Open questions" itemName="question" addLabel="Add question"
          columns={[[ 'questions', 'Question' ]]} initial={initial.questions?.map(questions => ({ questions }))} />
        <label className="check-field"><input name="pinned" type="checkbox" defaultChecked={initial.pinned} />
          Pin to overview</label>
      </div>
      <p className="notice">Mention entries with @ followed by their name. Missing mentions can become placeholders from the entry view.</p>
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
