function safeHref(value) {
  return value.startsWith('#') || /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value)
}

function cleanSvgText(value) {
  return value
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/url\(([^)]+)\)/gi, (match, value) => {
      const target = value.trim().replace(/^['"]|['"]$/g, '')
      return safeHref(target) ? match : 'none'
    })
}

export function sanitizeSvg(source) {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = document.documentElement
  if (root.localName !== 'svg' || document.querySelector('parsererror')) {
    throw new Error('The Azgaar file does not contain a readable map drawing.')
  }

  document.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video, link').forEach(node => node.remove())
  for (const element of document.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      const value = attribute.value.trim()
      if (name.startsWith('on')) element.removeAttribute(attribute.name)
      else if ((name === 'href' || name.endsWith(':href')) && !safeHref(value)) element.removeAttribute(attribute.name)
      else if (name === 'style') element.setAttribute(attribute.name, cleanSvgText(value))
    }
    if (element.localName === 'style') element.textContent = cleanSvgText(element.textContent)
  }
  if (!root.hasAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  return new XMLSerializer().serializeToString(root)
}

export function readAzgaarMap(text) {
  if (typeof text !== 'string' || text.length > 50_000_000) {
    throw new Error('This Azgaar map file is too large to import.')
  }

  const lines = text.split(/\r?\n/)
  const svgStart = lines.findIndex((line, index) => index >= 5 && /^\s*<svg\b/i.test(line))
  if (svgStart < 0) throw new Error('Could not find the map drawing in this file. Choose an Azgaar .map save.')

  const tail = lines.slice(svgStart).join('\n')
  const svgEnd = tail.toLowerCase().lastIndexOf('</svg>')
  if (svgEnd < 0) throw new Error('The Azgaar map drawing is incomplete.')

  let settings = {}
  try {
    settings = JSON.parse(lines[1])
  } catch {
    throw new Error('This Azgaar map save has an unsupported or damaged settings record.')
  }

  const lore = settings?.lore ?? settings?.options?.map?.lore ?? {}
  return {
    svg: sanitizeSvg(tail.slice(0, svgEnd + 6)),
    name: typeof lore.name === 'string' ? lore.name : '',
    year: lore.year ?? '',
    era: typeof lore.era === 'string' ? lore.era : '',
    description: typeof lore.description === 'string' ? lore.description : '',
  }
}
