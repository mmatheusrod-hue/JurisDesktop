// Geração de PDF (motor de impressão do Chromium) e DOCX (biblioteca docx, MIT).
import { BrowserWindow } from 'electron'
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Document, Packer, Paragraph, TextRun, AlignmentType } from 'docx'

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function wrapHtml(title: string, body: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<style>
  @page { size: A4; margin: 25mm 20mm 20mm 30mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11.5pt; color: #111; line-height: 1.5; }
  h1 { font-size: 15pt; margin: 0 0 4mm; } h2 { font-size: 12.5pt; margin: 6mm 0 2mm; }
  table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 2mm 0 4mm; }
  th, td { border: 1px solid #999; padding: 3px 5px; text-align: left; vertical-align: top; }
  th { background: #eee; } td.num { text-align: right; white-space: nowrap; }
  .muted { color: #555; font-size: 9pt; } .box { border: 1px solid #bbb; padding: 3mm; margin: 3mm 0; }
  pre.doc { white-space: pre-wrap; font-family: Arial, Helvetica, sans-serif; font-size: 12pt; line-height: 1.6; text-align: justify; }
  .crit { color: #a40000; font-weight: bold; } .alta { color: #b45309; font-weight: bold; }
</style></head><body>${body}</body></html>`
}

export async function htmlToPdf(html: string): Promise<Buffer> {
  const dir = join(tmpdir(), 'juris-desktop-print')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `print-${Date.now()}-${Math.random().toString(36).slice(2)}.html`)
  writeFileSync(file, html, 'utf8')
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await win.loadFile(file)
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
    return Buffer.from(pdf)
  } finally {
    win.destroy()
    try {
      unlinkSync(file)
    } catch {
      /* ignore */
    }
  }
}

/** Converte texto simples (parágrafos separados por linha) em DOCX editável no Word. */
export async function textToDocx(title: string, text: string): Promise<Buffer> {
  const paragraphs = text.split(/\r?\n/).map((line, i) => {
    const isTitle = i === 0 && line.trim() === line.trim().toUpperCase() && line.trim().length > 0
    return new Paragraph({
      alignment: isTitle ? AlignmentType.CENTER : AlignmentType.JUSTIFIED,
      spacing: { after: 120, line: 360 },
      children: [new TextRun({ text: line, bold: isTitle, font: 'Arial', size: 24 })]
    })
  })
  const doc = new Document({
    creator: 'Juris Desktop',
    title,
    sections: [{ properties: { page: { margin: { top: 1418, bottom: 1134, left: 1701, right: 1134 } } }, children: paragraphs }]
  })
  return Packer.toBuffer(doc)
}
