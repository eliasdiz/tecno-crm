// Render mínimo de los mensajes del asesor: párrafos, listas y negrillas
// (**así** o *así*, el formato de WhatsApp). Todo pasa por React: no hay HTML
// inyectado.
function renderInline(text) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (/^\*[^*\n]+\*$/.test(part)) return <strong key={i}>{part.slice(1, -1)}</strong>
    return part
  })
}

export function FormattedText({ text }) {
  const blocks = []
  let list = null

  String(text ?? '')
    .split('\n')
    .forEach((raw) => {
      const line = raw.trimEnd()
      const item = line.match(/^\s*(?:[-•]|\d+\.)\s+(.*)$/)
      if (item) {
        list = list ?? []
        list.push(item[1])
        return
      }
      if (list) {
        blocks.push({ type: 'list', items: list })
        list = null
      }
      if (line.trim()) blocks.push({ type: 'p', text: line })
    })
  if (list) blocks.push({ type: 'list', items: list })

  return blocks.map((block, i) =>
    block.type === 'list' ? (
      <ul key={i}>
        {block.items.map((item, j) => (
          <li key={j}>{renderInline(item)}</li>
        ))}
      </ul>
    ) : (
      <p key={i}>{renderInline(block.text)}</p>
    ),
  )
}
