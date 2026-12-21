import { makeMentions, relationshipText, sortOrder } from './archive.js'
import { characterGroups, characterSections } from './character.js'
import { types } from './data.js'

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function slugId(entry) {
  // Escape underscores too, so a literal "_21_" cannot collide with "!".
  const slug = String(entry.id).replace(/[^a-zA-Z0-9-]/gu, char => `_${char.codePointAt(0).toString(16)}_`)
  return `entry-${slug}`
}

function renderInlineMentions(text, mentions) {
  const source = String(text ?? '')
  const matches = mentions.matches(source)
  if (!matches.length) return escapeHtml(source)
  let out = ''
  let start = 0
  for (const match of matches) {
    out += escapeHtml(source.slice(start, match.index))
    out += `<a class="mention" href="#${slugId(match.entry)}">@${escapeHtml(match.entry.name)}</a>`
    start = match.index + match.text.length
  }
  out += escapeHtml(source.slice(start))
  return out
}

function renderParagraphs(text, mentions) {
  const blocks = String(text ?? '').trim().split(/\n{2,}/).filter(Boolean)
  if (!blocks.length) return ''
  return blocks
    .map(block => `<p>${renderInlineMentions(block, mentions).replaceAll('\n', '<br>')}</p>`)
    .join('\n')
}

export function buildAlmanacHtml(archive, worldName = 'The World Archive') {
  const entries = archive.entries ?? []
  const mentions = makeMentions(entries)
  const groups = new Map(types.map(type => [type, []]))
  for (const entry of entries) {
    const type = entry.type || 'Other lore'
    if (!groups.has(type)) groups.set(type, [])
    groups.get(type).push(entry)
  }
  const grouped = [...groups]
    .filter(([, items]) => items.length)
    .map(([type, items]) => ({ type, items: items.sort((a, b) => a.name.localeCompare(b.name)) }))

  const timeline = entries
    .filter(entry => entry.type === 'History' || entry.date)
    .sort((a, b) => sortOrder(a) - sortOrder(b))

  const tocHtml = grouped
    .map(group => `
      <section class="toc-group">
        <h3>${escapeHtml(group.type)}</h3>
        <ul>
          ${group.items.map(entry => `<li><a href="#${slugId(entry)}">${escapeHtml(entry.name)}</a> <span class="meta">${escapeHtml(entry.status)}</span></li>`).join('')}
        </ul>
      </section>`)
    .join('')

  const entriesHtml = grouped
    .map(group => `
      <section class="category">
        <h2>${escapeHtml(group.type)}</h2>
        ${group.items.map(entry => {
          const facts = [
            ['Status', entry.status],
            ['Region', entry.region],
            ['Era', entry.era],
            ['Date', entry.date],
            ['Aliases', entry.aliases?.join(', ')],
            ['Tags', entry.tags?.join(', ')],
          ].filter(([, value]) => value)

          const profileHtml = entry.type === 'People' && entry.profile ? [
            ...characterGroups.map(([groupName, fields]) => {
              const recorded = fields.filter(([key]) => entry.profile[key]?.length)
              if (!recorded.length) return ''
              return `<div class="profile-group"><h4>${escapeHtml(groupName)}</h4><dl>${recorded.map(([key, label]) => {
                const value = entry.profile[key]
                const rendered = Array.isArray(value)
                  ? value.map(item => renderInlineMentions(item, mentions)).join(', ')
                  : renderInlineMentions(value, mentions)
                return `<div><dt>${escapeHtml(label)}</dt><dd>${rendered}</dd></div>`
              }).join('')}</dl></div>`
            }),
            ...characterSections.map(([key, label]) => {
              const value = entry.profile[key]
              if (!value?.length) return ''
              const body = Array.isArray(value)
                ? `<ul>${value.map(item => `<li>${renderInlineMentions(item, mentions)}</li>`).join('')}</ul>`
                : renderParagraphs(value, mentions)
              return `<h4>${escapeHtml(label)}</h4>${body}`
            }),
          ].filter(Boolean).join('\n') : ''

          const relationsHtml = entry.relations?.length
            ? `<h4>Relationships</h4><ul>${entry.relations.map(rel => `<li>${renderInlineMentions(relationshipText(rel), mentions)}</li>`).join('')}</ul>`
            : ''

          const questionsHtml = entry.questions?.length
            ? `<h4>Open questions</h4><ul>${entry.questions.map(q => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`
            : ''

          const image = typeof entry.image === 'string' ? entry.image.trim() : ''
          const portrait = image && !image.startsWith('idb:')
            ? `<img class="portrait" src="${escapeHtml(image)}" alt="${escapeHtml(entry.name)}" referrerpolicy="no-referrer">`
            : ''

          return `
            <article class="entry" id="${slugId(entry)}">
              <header>
                <h3>${escapeHtml(entry.name)}</h3>
                ${portrait}
                ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>` : ''}
              </header>
              ${entry.description ? renderParagraphs(entry.description, mentions) : '<p class="muted">No description recorded.</p>'}
              ${profileHtml}
              ${entry.notes ? `<h4>Notes &amp; differing accounts</h4>${renderParagraphs(entry.notes, mentions)}` : ''}
              ${relationsHtml}
              ${questionsHtml}
            </article>`
        }).join('\n')}
      </section>`)
    .join('\n')

  const timelineHtml = timeline.length ? `
    <section class="category" id="chronology">
      <h2>Chronology</h2>
      <ol class="chronology">
        ${timeline.map(entry => `
          <li>
            <span class="date">${escapeHtml(entry.date || entry.era || 'Undated')}</span>
            <a href="#${slugId(entry)}"><strong>${escapeHtml(entry.name)}</strong></a>
            ${entry.description ? `<p>${renderInlineMentions(entry.description.slice(0, 220), mentions)}</p>` : ''}
          </li>`).join('')}
      </ol>
    </section>` : ''

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(worldName)} — World Almanac</title>
<style>
  :root { color-scheme: light; --bg: #faf5ea; --paper: #fffdf7; --ink: #231c15; --muted: #685b4b; --rule: #d8ccb8; --accent: #7a4b1e; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.68 Georgia, 'Times New Roman', serif; }
  .book { max-width: 52rem; margin: 0 auto; padding: 3rem 1.75rem 5rem; }
  .cover { border-bottom: 2px solid var(--ink); padding-bottom: 1.75rem; margin-bottom: 2.5rem; }
  .cover h1 { margin: 0; font-size: clamp(2.2rem, 5vw, 3.6rem); line-height: 1.05; font-weight: 400; letter-spacing: -0.03em; }
  .cover p { margin: .6rem 0 0; color: var(--muted); font-family: system-ui, sans-serif; font-size: .92rem; }
  .toc { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 1.25rem; padding: 1.5rem; background: var(--paper); border: 1px solid var(--rule); margin-bottom: 3rem; }
  .toc h3 { margin: 0 0 .45rem; font-size: .95rem; text-transform: uppercase; letter-spacing: .06em; font-family: system-ui, sans-serif; color: var(--accent); }
  .toc ul { list-style: none; margin: 0; padding: 0; }
  .toc li { margin: .2rem 0; font-size: .95rem; }
  .toc .meta { color: var(--muted); font-size: .78rem; font-family: system-ui, sans-serif; }
  a { color: var(--accent); text-decoration-thickness: 1px; text-underline-offset: 2px; }
  .category { margin-top: 3rem; }
  .category > h2 { font-size: 2rem; font-weight: 400; border-bottom: 1px solid var(--ink); padding-bottom: .35rem; margin: 0 0 1.5rem; }
  .entry { background: var(--paper); border: 1px solid var(--rule); padding: 1.5rem 1.75rem; margin-bottom: 1.5rem; break-inside: avoid; }
  .entry h3 { margin: 0 0 .75rem; font-size: 1.55rem; font-weight: 400; }
  .portrait { display: block; max-width: 100%; max-height: 20rem; margin: 0 auto 1rem; }
  .entry h4 { margin: 1.2rem 0 .45rem; font-size: .9rem; text-transform: uppercase; letter-spacing: .05em; font-family: system-ui, sans-serif; color: var(--muted); }
  .facts, .profile-group dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .4rem 1.2rem; margin: 0 0 1rem; padding: .75rem 0; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule); font-family: system-ui, sans-serif; font-size: .88rem; }
  .facts dt, .profile-group dt { color: var(--muted); font-size: .78rem; text-transform: uppercase; letter-spacing: .04em; }
  .facts dd, .profile-group dd { margin: 0; }
  .chronology { list-style: none; padding-left: 1.25rem; border-left: 2px solid var(--accent); }
  .chronology li { margin-bottom: 1.2rem; }
  .chronology .date { display: block; font-family: system-ui, sans-serif; font-size: .82rem; color: var(--muted); }
  .muted { color: var(--muted); font-style: italic; }
  @media print { body { background: #fff; } .book { padding: 0; max-width: none; } .entry { border: 0; border-bottom: 1px solid #ccc; padding: 1rem 0; } }
</style>
</head>
<body>
  <main class="book">
    <header class="cover">
      <h1>${escapeHtml(worldName)}</h1>
      <p>World Almanac · ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} · Compiled ${escapeHtml(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }))}</p>
    </header>
    ${tocHtml ? `<nav class="toc" aria-label="Table of contents">${tocHtml}</nav>` : ''}
    ${entriesHtml}
    ${timelineHtml}
  </main>
</body>
</html>`
}

export function exportAlmanacHtml(archive, worldName = 'The World Archive') {
  const html = buildAlmanacHtml(archive, worldName)
  const slug = String(worldName || 'world-archive').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'world-archive'
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${slug}-almanac.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
