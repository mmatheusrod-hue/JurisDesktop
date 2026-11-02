// Geração de calendário iCalendar (RFC 5545) para exportação/importação em Google Agenda, Outlook etc.

export interface IcsEvent {
  uid: string
  titulo: string
  descricao?: string | null
  local?: string | null
  /** 'AAAA-MM-DD' (dia inteiro) ou 'AAAA-MM-DDTHH:mm' (horário local). */
  inicio: string
  fim?: string | null
  diaInteiro?: boolean
  /** Minutos antes para lembrete (VALARM). */
  alarmeMin?: number | null
}

export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Dobra linhas com mais de 75 octetos (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const bytes = Buffer.from(line, 'utf8')
  if (bytes.length <= 75) return line
  const parts: string[] = []
  let current = ''
  let currentBytes = 0
  for (const ch of line) {
    const b = Buffer.byteLength(ch, 'utf8')
    const limit = parts.length === 0 ? 75 : 74
    if (currentBytes + b > limit) {
      parts.push(current)
      current = ''
      currentBytes = 0
    }
    current += ch
    currentBytes += b
  }
  parts.push(current)
  return parts.join('\r\n ')
}

function dateOnly(s: string): string {
  return s.slice(0, 10).replace(/-/g, '')
}
function localStamp(s: string): string {
  const d = s.slice(0, 10).replace(/-/g, '')
  const t = (s.slice(11, 16) || '00:00').replace(':', '')
  return `${d}T${t}00`
}
function addOneDay(iso: string): string {
  const d = new Date(iso.slice(0, 10) + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export function buildIcs(events: IcsEvent[], now: Date = new Date(), calName = 'Juris Desktop'): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Juris Desktop//Agenda//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calName)}`,
    'X-WR-TIMEZONE:America/Sao_Paulo'
  ]
  for (const e of events) {
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${e.uid}`)
    lines.push(`DTSTAMP:${stamp}`)
    if (e.diaInteiro || e.inicio.length <= 10) {
      lines.push(`DTSTART;VALUE=DATE:${dateOnly(e.inicio)}`)
      lines.push(`DTEND;VALUE=DATE:${dateOnly(addOneDay(e.fim && e.fim.length >= 10 ? e.fim : e.inicio))}`)
    } else {
      lines.push(`DTSTART:${localStamp(e.inicio)}`)
      if (e.fim) lines.push(`DTEND:${localStamp(e.fim)}`)
    }
    lines.push(`SUMMARY:${escapeText(e.titulo)}`)
    if (e.descricao) lines.push(`DESCRIPTION:${escapeText(e.descricao)}`)
    if (e.local) lines.push(`LOCATION:${escapeText(e.local)}`)
    if (e.alarmeMin && e.alarmeMin > 0) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.titulo)}`, `TRIGGER:-PT${Math.round(e.alarmeMin)}M`, 'END:VALARM')
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
