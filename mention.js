export function mentionContext(value, caret) {
  const before = value.slice(0, caret)
  const match = /(^|[\s([(])@([^@\n]*)$/.exec(before)
  if (!match) return null
  return {
    query: match[2],
    start: before.length - match[2].length - 1,
    end: caret,
  }
}