import React, { Fragment, useMemo } from 'react'
import { parseBlocks, parseInlineSegments } from './markdown-parse.js'

export { parseBlocks, parseInlineSegments } from './markdown-parse.js'

function mergeMentionSegments(text, mentions) {
  const matches = mentions?.matches(text) ?? []
  if (!matches.length) return parseInlineSegments(text)

  const segments = []
  let start = 0
  for (const match of matches) {
    if (match.index > start) {
      segments.push(...parseInlineSegments(text.slice(start, match.index)).map(segment => ({
        ...segment,
        mention: false,
      })))
    }
    segments.push({
      kind: 'mention',
      value: match.entry.name,
      entryId: match.entry.id,
      display: match.text,
    })
    start = match.index + match.text.length
  }
  if (start < text.length) {
    segments.push(...parseInlineSegments(text.slice(start)))
  }
  return segments
}

function InlineContent({ text, mentions, openEntry }) {
  const segments = useMemo(() => mergeMentionSegments(text, mentions), [text, mentions])
  return segments.map((segment, index) => {
    if (segment.kind === 'mention') {
      return (
        <button key={index} type="button" className="link" onClick={() => openEntry(segment.entryId)}>
          @{segment.value}
        </button>
      )
    }
    if (segment.kind === 'bold') return <strong key={index}>{segment.value}</strong>
    if (segment.kind === 'italic') return <em key={index}>{segment.value}</em>
    if (segment.kind === 'code') return <code key={index} className="rich-code">{segment.value}</code>
    return <Fragment key={index}>{segment.value}</Fragment>
  })
}

function BlockNodes({ block, mentions, openEntry }) {
  if (block.kind === 'heading') {
    return (
      <h3 className="rich-heading">
        <InlineContent text={block.lines.join('\n')} mentions={mentions} openEntry={openEntry} />
      </h3>
    )
  }
  if (block.kind === 'list') {
    return (
      <ul className="rich-list detail-list">
        {block.items.map((item, index) => (
          <li key={index}><InlineContent text={item} mentions={mentions} openEntry={openEntry} /></li>
        ))}
      </ul>
    )
  }
  if (block.kind === 'blockquote') {
    return (
      <blockquote className="rich-quote">
        {block.lines.map((line, index) => (
          <p key={index}>
            <InlineContent text={line} mentions={mentions} openEntry={openEntry} />
          </p>
        ))}
      </blockquote>
    )
  }
  if (block.kind === 'secret') {
    const inner = block.lines.join('\n')
    const nested = parseBlocks(inner)
    return (
      <details className="secret-block">
        <summary>Secret{block.title ? `: ${block.title}` : ''}</summary>
        <div className="secret-body">
          {nested.length
            ? nested.map((child, index) => (
              <BlockNodes key={index} block={child} mentions={mentions} openEntry={openEntry} />
            ))
            : <p className="subtle">Empty secret note.</p>}
        </div>
      </details>
    )
  }
  return (
    <p>
      {block.lines.map((line, lineIndex) => (
        <Fragment key={lineIndex}>
          {lineIndex > 0 && <br />}
          <InlineContent text={line} mentions={mentions} openEntry={openEntry} />
        </Fragment>
      ))}
    </p>
  )
}

export function RichText({ text = '', mentions, openEntry }) {
  const blocks = useMemo(() => parseBlocks(text), [text])
  if (!text) return null
  if (!blocks.length) {
    return <p><InlineContent text={text} mentions={mentions} openEntry={openEntry} /></p>
  }
  return (
    <div className="rich-text">
      {blocks.map((block, index) => (
        <BlockNodes key={index} block={block} mentions={mentions} openEntry={openEntry} />
      ))}
    </div>
  )
}