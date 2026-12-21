const SECRET_OPEN = /^:::secret(?:\s+(.*))?$/
const SECRET_CLOSE = /^:::\s*$/

/**
 * @typedef {'paragraph' | 'heading' | 'list' | 'blockquote' | 'secret'} BlockKind
 * @typedef {{ kind: 'text' | 'bold' | 'italic' | 'code'; value: string }} InlineSegment
 */

/**
 * @param {string} text
 * @returns {Array<{ kind: BlockKind; level?: number; title?: string; lines?: string[]; items?: string[] }>}
 */
export function parseBlocks(text = '') {
  if (!text) return []
  const lines = text.split('\n')
  const blocks = []
  let index = 0

  while (index < lines.length) {
    while (index < lines.length && lines[index].trim() === '') index++
    if (index >= lines.length) break

    const line = lines[index]

    if (SECRET_OPEN.test(line.trim())) {
      const titleMatch = SECRET_OPEN.exec(line.trim())
      const title = titleMatch?.[1]?.trim() ?? ''
      index++
      const body = []
      while (index < lines.length && !SECRET_CLOSE.test(lines[index].trim())) {
        body.push(lines[index])
        index++
      }
      if (index < lines.length) index++
      blocks.push({ kind: 'secret', title, lines: body })
      continue
    }

    const heading = /^###\s+(.+)$/.exec(line)
    if (heading) {
      blocks.push({ kind: 'heading', level: 3, lines: [heading[1]] })
      index++
      continue
    }

    if (/^>\s?/.test(line)) {
      const quoted = []
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quoted.push(lines[index].replace(/^>\s?/, ''))
        index++
      }
      blocks.push({ kind: 'blockquote', lines: quoted })
      continue
    }

    if (/^[-*]\s+/.test(line)) {
      const items = []
      while (index < lines.length && /^[-*]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^[-*]\s+/, ''))
        index++
      }
      blocks.push({ kind: 'list', items })
      continue
    }

    const paragraph = []
    while (index < lines.length && lines[index].trim() !== ''
      && !SECRET_OPEN.test(lines[index].trim())
      && !/^###\s+\S/.test(lines[index])
      && !/^>\s?/.test(lines[index])
      && !/^[-*]\s+/.test(lines[index])
      && !SECRET_CLOSE.test(lines[index].trim())) {
      paragraph.push(lines[index])
      index++
    }
    if (!paragraph.length) {
      paragraph.push(lines[index])
      index++
    }
    blocks.push({ kind: 'paragraph', lines: paragraph })
  }

  return blocks
}

/**
 * @param {string} text
 * @returns {InlineSegment[]}
 */
export function parseInlineSegments(text = '') {
  const segments = []
  let position = 0

  while (position < text.length) {
    const rest = text.slice(position)
    const code = /^`([^`\n]+)`/.exec(rest)
    const bold = /^\*\*([^*\n]+)\*\*/.exec(rest)
    const italic = /^\*([^*\n]+)\*/.exec(rest)

    let match = null
    let kind = 'text'
    if (code) {
      match = code
      kind = 'code'
    } else if (bold) {
      match = bold
      kind = 'bold'
    } else if (italic) {
      match = italic
      kind = 'italic'
    }

    if (match) {
      if (match.index > 0) {
        segments.push({ kind: 'text', value: rest.slice(0, match.index) })
      }
      segments.push({ kind, value: match[1] })
      position += match.index + match[0].length
      continue
    }

    const nextSpecial = rest.search(/`|(\*\*)|(\*(?!\*))/)
    if (nextSpecial === -1) {
      segments.push({ kind: 'text', value: rest })
      break
    }
    if (nextSpecial > 0) {
      segments.push({ kind: 'text', value: rest.slice(0, nextSpecial) })
      position += nextSpecial
      continue
    }

    segments.push({ kind: 'text', value: rest[0] })
    position += 1
  }

  return segments.filter(segment => segment.kind === 'text' ? segment.value.length > 0 : true)
}