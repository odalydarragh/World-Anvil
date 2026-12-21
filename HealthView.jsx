import React, { useMemo } from 'react'
import { analyzeArchiveHealth } from './loreHealth.js'
import { types } from './data'

export default function HealthView({ archive, openEntry, createPlaceholder }) {
  const report = useMemo(() => analyzeArchiveHealth(archive), [archive])
  const establishedPct = report.totalEntries
    ? Math.round((report.establishedCount / report.totalEntries) * 100)
    : 0
  const connectedPct = report.totalEntries
    ? Math.round((report.connectedCount / report.totalEntries) * 100)
    : 0
  const maxTypeCount = Math.max(1, ...types.map(type => report.byType.get(type) ?? 0))

  return (
    <div className="health-page">
      <div className="pagehead">
        <div>
          <h1>Archive health</h1>
          <p>Audit cross-links, unresolved mentions, stubs, and chronology gaps across your world.</p>
        </div>
      </div>

      {!report.totalEntries ? (
        <p className="empty">Add entries to your encyclopedia to inspect cross-links and archive health.</p>
      ) : (
        <>
          <div className="metric-strip" aria-label="Archive summary metrics">
            <div className="metric-card">
              <span className="eyebrow">Entries</span>
              <strong>{report.totalEntries}</strong>
              <small>{report.establishedCount} established ({establishedPct}%)</small>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Connected</span>
              <strong>{connectedPct}%</strong>
              <small>{report.totalLinks} directed cross-links</small>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Unresolved</span>
              <strong>{report.unresolvedMentions.length + report.unlinkedTargets.length}</strong>
              <small>
                {report.unresolvedMentions.length} {report.unresolvedMentions.length === 1 ? 'mention' : 'mentions'} ·{' '}
                {report.unlinkedTargets.length} {report.unlinkedTargets.length === 1 ? 'relation' : 'relations'}
              </small>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Needs polish</span>
              <strong>{report.stubs.length + report.orphans.length}</strong>
              <small>
                {report.stubs.length} {report.stubs.length === 1 ? 'stub' : 'stubs'} ·{' '}
                {report.orphans.length} {report.orphans.length === 1 ? 'orphan' : 'orphans'}
              </small>
            </div>
          </div>

          <div className="health-grid">
            <section className="panel">
              <div className="panelhead">
                <h2>Unresolved @mentions</h2>
                <span className="badge">{report.unresolvedMentions.length}</span>
              </div>
              {report.unresolvedMentions.length ? report.unresolvedMentions.map((item, index) => (
                <div className="question" key={`${item.entry.id}-${item.name}-${index}`}>
                  <p><strong>@{item.name}</strong> <span className="subtle">mentioned in {item.entry.name}</span></p>
                  <div className="actions">
                    <button type="button" onClick={() => createPlaceholder(item.name)}>+ Create entry</button>
                    <button type="button" onClick={() => openEntry(item.entry.id)}>Open {item.entry.name}</button>
                  </div>
                </div>
              )) : <p className="empty">Every @mention resolves to an existing entry or alias.</p>}
            </section>

            <section className="panel">
              <div className="panelhead">
                <h2>Unlinked relationship targets</h2>
                <span className="badge">{report.unlinkedTargets.length}</span>
              </div>
              {report.unlinkedTargets.length ? report.unlinkedTargets.map((item, index) => (
                <div className="question" key={`${item.entry.id}-${item.target}-${index}`}>
                  <p>
                    <strong>{item.target}</strong>{' '}
                    <span className="subtle">({item.kind || 'related'} from {item.entry.name})</span>
                  </p>
                  <div className="actions">
                    <button type="button" onClick={() => createPlaceholder(item.target)}>+ Create entry</button>
                    <button type="button" onClick={() => openEntry(item.entry.id)}>Open {item.entry.name}</button>
                  </div>
                </div>
              )) : <p className="empty">All recorded relationship targets match an entry in your archive.</p>}
            </section>

            <section className="panel">
              <div className="panelhead">
                <h2>Orphan entries</h2>
                <span className="badge">{report.orphans.length}</span>
              </div>
              {report.orphans.length ? report.orphans.map(entry => (
                <button type="button" className="entryrow" key={entry.id} onClick={() => openEntry(entry.id)}>
                  <span className="grow">
                    <strong>{entry.name}</strong>
                    <small>{entry.type}{entry.region && ` · ${entry.region}`}</small>
                  </span>
                  <span className="badge">0 links</span>
                </button>
              )) : <p className="empty">Every entry is linked to at least one other entry.</p>}
            </section>

            <section className="panel">
              <div className="panelhead">
                <h2>Stub entries</h2>
                <span className="badge">{report.stubs.length}</span>
              </div>
              {report.stubs.length ? report.stubs.map(({ entry, length }) => (
                <button type="button" className="entryrow" key={entry.id} onClick={() => openEntry(entry.id)}>
                  <span className="grow">
                    <strong>{entry.name}</strong>
                    <small>{entry.type} · {length ? `${length} chars` : 'No description'}</small>
                  </span>
                  <span className="badge">{entry.status}</span>
                </button>
              )) : <p className="empty">All entries have substantial descriptions.</p>}
            </section>

            <section className="panel">
              <div className="panelhead">
                <h2>Undated history</h2>
                <span className="badge">{report.undatedHistory.length}</span>
              </div>
              {report.undatedHistory.length ? report.undatedHistory.map(entry => (
                <button type="button" className="entryrow" key={entry.id} onClick={() => openEntry(entry.id)}>
                  <span className="grow">
                    <strong>{entry.name}</strong>
                    <small>{entry.era || 'No era or date recorded'}</small>
                  </span>
                  <span className="badge">{entry.status}</span>
                </button>
              )) : <p className="empty">Every history entry has a date or timeline sort order.</p>}
            </section>

            <section className="panel">
              <div className="panelhead">
                <h2>Entries by category</h2>
              </div>
              <div className="distribution-list">
                {types.map(type => {
                  const count = report.byType.get(type) ?? 0
                  if (!count) return null
                  return (
                    <div className="distribution-row" key={type}>
                      <span>{type}</span>
                      <div className="distribution-bar" aria-hidden="true">
                        <span style={{ width: `${Math.round((count / maxTypeCount) * 100)}%` }} />
                      </div>
                      <span className="badge">{count}</span>
                    </div>
                  )
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
