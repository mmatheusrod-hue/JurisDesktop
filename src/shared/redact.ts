// Mascara dados pessoais/sigilosos antes de qualquer gravação em log.

const PATTERNS: [RegExp, string][] = [
  [/\b\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}\b/g, '[PROCESSO]'],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '[CNPJ]'],
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]'],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[EMAIL]'],
  [/\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[TELEFONE]'],
  [/(APIKey|Bearer|x-api-key|sk-[a-z]*)[\s:=]+[A-Za-z0-9_\-+/=.]{8,}/gi, '$1 [CHAVE]']
]

export function redact(text: string): string {
  let out = String(text ?? '')
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep)
  return out
}
