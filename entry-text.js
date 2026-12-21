/** @param {string} text @param {number} [maxLength] */
export function cleanMentionExcerpt(text, maxLength = 200) {
  if (!text) return ''
  const plain = text.replace(/@([^\s@(]+)/g, '$1')
  if (plain.length <= maxLength) return plain
  return `${plain.slice(0, maxLength).trimEnd()}…`
}