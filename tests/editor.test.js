import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { types } from '../data.js'
import { mentionContext } from '../mention.js'
import { cleanMentionExcerpt } from '../entry-text.js'
import { parseBlocks, parseInlineSegments } from '../markdown-parse.js'
import { promptsByType, randomPrompt } from '../prompts.js'

describe('prompts.js', () => {
  test('every entry type has at least four prompts', () => {
    for (const type of types) {
      assert.ok(promptsByType[type], `missing prompts for ${type}`)
      assert.ok(promptsByType[type].length >= 4, `${type} has too few prompts`)
      assert.ok(promptsByType[type].length <= 6, `${type} has too many prompts`)
    }
  })

  test('randomPrompt cycles deterministically', () => {
    const type = 'Economy'
    const first = randomPrompt(type, 0)
    const second = randomPrompt(type, 1)
    const wrap = randomPrompt(type, promptsByType[type].length)
    assert.equal(first, promptsByType[type][0])
    assert.equal(second, promptsByType[type][1])
    assert.equal(wrap, promptsByType[type][0])
  })
})

describe('markdown parsing', () => {
  test('parseBlocks handles paragraphs, headings, lists, quotes, and secrets', () => {
    const text = [
      '### A title',
      '',
      'First paragraph line one',
      'Still first paragraph',
      '',
      '> A quoted chronicle',
      '',
      '- bullet one',
      '- bullet two',
      '',
      ':::secret Hidden treaty',
      'Inside the secret',
      ':::',
    ].join('\n')

    const blocks = parseBlocks(text)
    assert.equal(blocks.length, 5)
    assert.equal(blocks[0].kind, 'heading')
    assert.equal(blocks[1].kind, 'paragraph')
    assert.equal(blocks[1].lines.length, 2)
    assert.equal(blocks[2].kind, 'blockquote')
    assert.equal(blocks[3].kind, 'list')
    assert.deepEqual(blocks[3].items, ['bullet one', 'bullet two'])
    assert.equal(blocks[4].kind, 'secret')
    assert.equal(blocks[4].title, 'Hidden treaty')
  })

  test('parseInlineSegments handles bold, italic, and code', () => {
    const segments = parseInlineSegments('A **bold** word, *soft* tone, and `sigil` code.')
    assert.deepEqual(segments, [
      { kind: 'text', value: 'A ' },
      { kind: 'bold', value: 'bold' },
      { kind: 'text', value: ' word, ' },
      { kind: 'italic', value: 'soft' },
      { kind: 'text', value: ' tone, and ' },
      { kind: 'code', value: 'sigil' },
      { kind: 'text', value: ' code.' },
    ])
  })

  test('plain prose stays a single paragraph block', () => {
    const blocks = parseBlocks('No markdown here.\nJust a wrapped line.')
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].kind, 'paragraph')
    assert.deepEqual(blocks[0].lines, ['No markdown here.', 'Just a wrapped line.'])
  })
})

describe('mentionContext', () => {
  test('detects @ token at caret with query', () => {
    const value = 'Meet @Ald in the plaza'
    const caret = 'Meet @Al'.length
    assert.deepEqual(mentionContext(value, caret), { query: 'Al', start: 5, end: caret })
  })

  test('returns null when caret is outside an @ token', () => {
    assert.equal(mentionContext('No mentions', 3), null)
    assert.equal(mentionContext('Email user@host.com', 16), null)
  })

  test('supports @ after open parenthesis', () => {
    const value = 'See (@North'
    assert.deepEqual(mentionContext(value, value.length), { query: 'North', start: 5, end: value.length })
  })
})

describe('cleanMentionExcerpt', () => {
  test('strips @ prefixes and adds ellipsis when truncating', () => {
    const raw = '@Aldric spoke with @Bera about the old @Custom'
    const excerpt = cleanMentionExcerpt(raw, 20)
    assert.equal(excerpt.endsWith('…'), true)
    assert.ok(!excerpt.includes('@'))
    assert.ok(excerpt.startsWith('Aldric'))
  })

  test('returns full plain text when within limit', () => {
    assert.equal(cleanMentionExcerpt('@Only one'), 'Only one')
  })
})