import React from 'react'

// Renders **bold**, _italic_, links and line breaks. Text is never treated as HTML.
const TOKEN = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|(?<!\w)_[^_]+_(?!\w)|https?:\/\/[^\s)]+[^\s).,])/g

function inline(text) {
  return text.split(TOKEN).map((part, i) => {
    if (i % 2 === 0) return part
    const link = part.match(/^\[([^\]]+)\]\((.+)\)$/)
    if (link) {
      const label = link[1].replace(/\*\*/g, '')
      return <a key={i} href={link[2]} target="_blank" rel="noreferrer">{label}</a>
    }
    if (part.startsWith('**')) return <strong key={i}>{inline(part.slice(2, -2))}</strong>
    if (part.startsWith('http')) return <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a>
    return <em key={i}>{inline(part.slice(1, -1))}</em>
  })
}

export function FormattedText({ text }) {
  return text.split('\n').map((line, i) => (
    <div key={i} className="formatted-line">{inline(line.replace(/^\s*[*-]\s+/, '• '))}</div>
  ))
}
