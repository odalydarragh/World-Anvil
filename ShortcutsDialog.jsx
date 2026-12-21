import React, { useLayoutEffect, useRef } from 'react'

const globalShortcuts = [
  ['⌘K / Ctrl+K', 'Open command palette'],
  ['N', 'New entry (when not typing in a field)'],
  ['C', 'Quick capture'],
  ['?', 'Show this keyboard reference'],
]

const graphShortcuts = [
  ['Space + drag', 'Pan the graph canvas'],
  ['Scroll / pinch', 'Zoom in and out'],
  ['⌘0 / Ctrl+0', 'Fit graph to view'],
  ['⌘Z / Ctrl+Z', 'Undo graph edit'],
  ['⌘⇧Z / Ctrl+Y', 'Redo graph edit'],
  ['⌘D / Ctrl+D', 'Duplicate selected node'],
  ['Delete / Backspace', 'Remove selected node or edge'],
  ['Esc', 'Cancel active graph tool'],
]

const markdownHints = [
  ['**bold**', 'Strong emphasis'],
  ['*italic*', 'Soft emphasis'],
  ['> quote', 'Block quotation'],
  ['### Heading', 'Subheading in prose'],
  ['- item', 'Bulleted list'],
  ['@Entry name', 'Link to another encyclopedia entry'],
  [':::secret Title', 'Collapsible GM-only note (close with :::)'],
]

function ShortcutTable({ rows }) {
  return (
    <table className="shortcuts-table">
      <tbody>
        {rows.map(([keys, description]) => (
          <tr key={keys}>
            <th scope="row"><kbd>{keys}</kbd></th>
            <td>{description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function ShortcutsDialog({ open, onClose }) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return undefined
    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
    return undefined
  }, [open])

  return (
    <dialog
      className="shortcuts-dialog"
      ref={ref}
      aria-labelledby="shortcuts-dialog-title"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="shortcuts-dialog-head">
        <h2 id="shortcuts-dialog-title">Keyboard shortcuts</h2>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
      <div className="shortcuts-dialog-body">
        <section>
          <h3>Archive</h3>
          <ShortcutTable rows={globalShortcuts} />
        </section>
        <section>
          <h3>Graph view</h3>
          <ShortcutTable rows={graphShortcuts} />
        </section>
        <section>
          <h3>Markdown &amp; secrets</h3>
          <ShortcutTable rows={markdownHints} />
        </section>
      </div>
    </dialog>
  )
}