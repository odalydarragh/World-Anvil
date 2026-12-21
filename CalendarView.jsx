import React, { useMemo, useState } from 'react'
import {
  absoluteDay,
  dayOfYear,
  daysInYear,
  moonPhaseForDay,
  normalizeCalendar,
  sampleFantasyCalendar,
  weekdayForDay,
} from './calendar.js'

export default function CalendarView({ calendar: rawCalendar, onSave, onJumpEra, notify }) {
  const calendar = useMemo(() => normalizeCalendar(rawCalendar), [rawCalendar])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(calendar)
  const [weekdaysText, setWeekdaysText] = useState(() => calendar.weekdays.join(', '))
  const [calcYear, setCalcYear] = useState(1)
  const [calcMonth, setCalcMonth] = useState(0)
  const [calcDay, setCalcDay] = useState(1)

  const yearLength = daysInYear(calendar)
  const hasCalendar = Boolean(calendar.epochName || calendar.eras.length || calendar.months.length || calendar.weekdays.length || calendar.moons.length)

  const safeMonthIdx = Math.min(calcMonth, Math.max(0, calendar.months.length - 1))
  const activeMonth = calendar.months[safeMonthIdx]
  const safeDay = activeMonth ? Math.max(1, Math.min(activeMonth.days, Number(calcDay) || 1)) : 1
  const totalDay = activeMonth ? absoluteDay(calendar, calcYear, safeMonthIdx, safeDay) : 0
  const doy = activeMonth ? dayOfYear(calendar, safeMonthIdx, safeDay) : 0
  const weekday = activeMonth ? weekdayForDay(calendar, totalDay) : ''
  const moonPhases = activeMonth ? calendar.moons.map(moon => moonPhaseForDay(moon, totalDay)) : []

  function startEdit() {
    const normalized = normalizeCalendar(calendar)
    setDraft(normalized)
    setWeekdaysText(normalized.weekdays.join(', '))
    setEditing(true)
  }

  function applySample() {
    const sample = sampleFantasyCalendar()
    onSave(sample)
    setDraft(sample)
    setWeekdaysText(sample.weekdays.join(', '))
    setEditing(false)
  }

  function saveDraft(event) {
    event.preventDefault()
    onSave(normalizeCalendar({
      ...draft,
      weekdays: weekdaysText.split(',').map(s => s.trim()).filter(Boolean),
    }))
    setEditing(false)
  }

  function copyFormattedDate() {
    if (!activeMonth) return
    const formatted = [
      weekday && `${weekday},`,
      `${safeDay} ${activeMonth.name},`,
      `Year ${calcYear}`,
      calendar.epochName,
    ].filter(Boolean).join(' ')
    navigator.clipboard?.writeText(formatted).then(
      () => notify?.(`Copied "${formatted}"`),
      () => notify?.(formatted),
    )
  }

  return (
    <div className="calendar-page">
      <div className="pagehead">
        <div>
          <h1>Calendar &amp; eras</h1>
          <p>Define your world’s ages, months, weekdays, and lunar cycles for consistent chronology.</p>
        </div>
        <div className="actions">
          {!hasCalendar && (
            <button type="button" className="btn" onClick={applySample}>Load sample calendar</button>
          )}
          {!editing ? (
            <button type="button" className="btn primary" onClick={startEdit}>
              {hasCalendar ? 'Edit calendar' : 'Configure calendar'}
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
          )}
        </div>
      </div>

      {editing ? (
        <form className="entry-editor" onSubmit={saveDraft}>
          <div className="formgrid">
            <label className="wide">
              Epoch / Year notation
              <input
                value={draft.epochName}
                onChange={event => setDraft({ ...draft, epochName: event.target.value })}
                placeholder="e.g. After the Glass-Tide (AGT)"
              />
            </label>
            <label className="wide">
              Weekdays (comma-separated)
              <input
                value={weekdaysText}
                onChange={event => setWeekdaysText(event.target.value)}
                placeholder="e.g. Tideday, Keelday, Glassday, Wickday, Saltday, Restday"
              />
            </label>
          </div>

          <fieldset className="entry-list">
            <legend>Historical eras</legend>
            {draft.eras.map((era, index) => (
              <div className="editor-row relationship-row" key={era.id}>
                <label>Era name
                  <input value={era.name} onChange={event => {
                    const eras = draft.eras.map((item, i) => i === index ? { ...item, name: event.target.value } : item)
                    setDraft({ ...draft, eras })
                  }} />
                </label>
                <label>Date span
                  <input value={era.span} placeholder="e.g. Years 1–214" onChange={event => {
                    const eras = draft.eras.map((item, i) => i === index ? { ...item, span: event.target.value } : item)
                    setDraft({ ...draft, eras })
                  }} />
                </label>
                <label>Summary
                  <input value={era.summary} onChange={event => {
                    const eras = draft.eras.map((item, i) => i === index ? { ...item, summary: event.target.value } : item)
                    setDraft({ ...draft, eras })
                  }} />
                </label>
                <button type="button" className="btn" onClick={() => setDraft({ ...draft, eras: draft.eras.filter((_, i) => i !== index) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setDraft({
              ...draft,
              eras: [...draft.eras, { id: crypto.randomUUID(), name: '', span: '', summary: '' }],
            })}>+ Add era</button>
          </fieldset>

          <fieldset className="entry-list">
            <legend>Months</legend>
            {draft.months.map((month, index) => (
              <div className="editor-row relationship-row" key={month.id}>
                <label>Month name
                  <input value={month.name} onChange={event => {
                    const months = draft.months.map((item, i) => i === index ? { ...item, name: event.target.value } : item)
                    setDraft({ ...draft, months })
                  }} />
                </label>
                <label>Days
                  <input type="number" min="1" max="999" value={month.days} onChange={event => {
                    const months = draft.months.map((item, i) => i === index ? { ...item, days: Number(event.target.value) } : item)
                    setDraft({ ...draft, months })
                  }} />
                </label>
                <label>Season
                  <input value={month.season} placeholder="Winter / Spring / …" onChange={event => {
                    const months = draft.months.map((item, i) => i === index ? { ...item, season: event.target.value } : item)
                    setDraft({ ...draft, months })
                  }} />
                </label>
                <button type="button" className="btn" onClick={() => setDraft({ ...draft, months: draft.months.filter((_, i) => i !== index) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setDraft({
              ...draft,
              months: [...draft.months, { id: crypto.randomUUID(), name: '', days: 30, season: '' }],
            })}>+ Add month</button>
          </fieldset>

          <fieldset className="entry-list">
            <legend>Moons &amp; celestial cycles</legend>
            {draft.moons.map((moon, index) => (
              <div className="editor-row relationship-row" key={moon.id}>
                <label>Moon name
                  <input value={moon.name} onChange={event => {
                    const moons = draft.moons.map((item, i) => i === index ? { ...item, name: event.target.value } : item)
                    setDraft({ ...draft, moons })
                  }} />
                </label>
                <label>Cycle (days)
                  <input type="number" min="1" max="999" value={moon.cycle} onChange={event => {
                    const moons = draft.moons.map((item, i) => i === index ? { ...item, cycle: Number(event.target.value) } : item)
                    setDraft({ ...draft, moons })
                  }} />
                </label>
                <label>Phase offset
                  <input type="number" value={moon.offset} onChange={event => {
                    const moons = draft.moons.map((item, i) => i === index ? { ...item, offset: Number(event.target.value) } : item)
                    setDraft({ ...draft, moons })
                  }} />
                </label>
                <button type="button" className="btn" onClick={() => setDraft({ ...draft, moons: draft.moons.filter((_, i) => i !== index) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setDraft({
              ...draft,
              moons: [...draft.moons, { id: crypto.randomUUID(), name: '', cycle: 28, offset: 0 }],
            })}>+ Add moon</button>
          </fieldset>

          <div className="dialogactions">
            <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
            <button type="submit" className="btn primary">Save calendar</button>
          </div>
        </form>
      ) : !hasCalendar ? (
        <div className="panel">
          <p className="empty">No world calendar configured yet. Configure your own eras and months, or load a sample fantasy calendar to customize.</p>
        </div>
      ) : (
        <div className="calendar-grid">
          <section className="panel">
            <div className="panelhead">
              <h2>Historical eras</h2>
              {calendar.epochName && <span className="badge">{calendar.epochName}</span>}
            </div>
            {calendar.eras.length ? calendar.eras.map(era => (
              <div className="question" key={era.id}>
                <p><strong>{era.name}</strong> {era.span && <span className="subtle">· {era.span}</span>}</p>
                {era.summary && <p className="subtle">{era.summary}</p>}
                {onJumpEra && (
                  <button type="button" onClick={() => onJumpEra(era.name)}>Filter timeline by {era.name}</button>
                )}
              </div>
            )) : <p className="empty">No eras defined yet.</p>}
          </section>

          <section className="panel">
            <div className="panelhead">
              <h2>Date &amp; lunar almanac</h2>
              {yearLength > 0 && <span className="badge">{yearLength} days / year</span>}
            </div>
            {activeMonth ? (
              <div className="calendar-calc">
                <div className="formgrid">
                  <label>Year
                    <input type="number" step="1" min="-99999" max="99999" value={calcYear}
                      onChange={event => {
                        const parsed = Math.trunc(Number(event.target.value))
                        if (Number.isFinite(parsed)) setCalcYear(Math.max(-99999, Math.min(99999, parsed)))
                      }} />
                  </label>
                  <label>Month
                    <select value={safeMonthIdx} onChange={event => {
                      const nextIdx = Number(event.target.value)
                      setCalcMonth(nextIdx)
                      const nextMax = calendar.months[nextIdx]?.days ?? 1
                      setCalcDay(prev => Math.max(1, Math.min(nextMax, prev)))
                    }}>
                      {calendar.months.map((month, index) => (
                        <option key={month.id} value={index}>{index + 1}. {month.name} ({month.days}d)</option>
                      ))}
                    </select>
                  </label>
                  <label>Day (1–{activeMonth.days})
                    <input type="number" step="1" min="1" max={activeMonth.days} value={safeDay}
                      onChange={event => {
                        const parsed = Math.trunc(Number(event.target.value))
                        if (Number.isFinite(parsed)) setCalcDay(Math.max(1, Math.min(activeMonth.days, parsed)))
                      }} />
                  </label>
                </div>
                <div className="almanac-readout" role="status" aria-live="polite">
                  <p className="almanac-date">
                    {weekday && `${weekday}, `}{safeDay} {activeMonth.name}, Year {calcYear}{calendar.epochName && ` ${calendar.epochName}`}
                  </p>
                  <p className="subtle">
                    Day {doy} of {yearLength}{activeMonth.season && ` · ${activeMonth.season}`}
                  </p>
                  {moonPhases.length > 0 && (
                    <ul className="detail-list">
                      {moonPhases.map(moon => (
                        <li key={moon.name}><strong>{moon.name}:</strong> {moon.phase} <span className="subtle">(day {moon.dayInCycle}/{moon.cycle})</span></li>
                      ))}
                    </ul>
                  )}
                  <button type="button" className="btn" onClick={copyFormattedDate}>Copy date</button>
                </div>
              </div>
            ) : <p className="empty">Add months to use the date and moon phase calculator.</p>}
          </section>

          {calendar.months.length > 0 && (
            <section className="panel wide">
              <div className="panelhead">
                <h2>Year structure</h2>
                {calendar.weekdays.length > 0 && <span className="badge">{calendar.weekdays.length}-day week: {calendar.weekdays.join(' · ')}</span>}
              </div>
              <div className="month-grid">
                {calendar.months.map((month, index) => (
                  <button type="button" className={`month-card${index === safeMonthIdx ? ' active' : ''}`}
                    aria-pressed={index === safeMonthIdx}
                    key={month.id} onClick={() => setCalcMonth(index)}>
                    <span className="eyebrow">Month {index + 1}{month.season && ` · ${month.season}`}</span>
                    <strong>{month.name}</strong>
                    <small>{month.days} days</small>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
