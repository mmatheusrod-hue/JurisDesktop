// Servidor IMAP FALSO para testes (TCP sem TLS, só em 127.0.0.1, dados fictícios).
// Registra todos os comandos recebidos (com a senha mascarada) para provar que o app só lê:
// nenhum SELECT, STORE, EXPUNGE, MOVE, COPY, APPEND ou DELETE.
import { createServer } from 'node:net'

const MESES = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }

/** Monta um e-mail RFC 822 simples. */
export function montarEmail({ de, para = 'advogado@exemplo.test', assunto, data, messageId, texto, html, charset = 'utf-8', cte = '8bit', anexos = [] }) {
  const cab = [
    `From: ${de}`,
    `To: ${para}`,
    `Subject: ${assunto}`,
    `Date: ${new Date(data).toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0'
  ]
  const corpoTexto = (t, tipo) => {
    const bin = Buffer.from(t, charset === 'utf-8' ? 'utf8' : 'latin1')
    const conteudo = cte === 'base64' ? bin.toString('base64').replace(/.{76}/g, '$&\r\n') : cte === 'quoted-printable' ? qp(bin) : bin.toString('latin1')
    return `Content-Type: ${tipo}; charset="${charset}"\r\nContent-Transfer-Encoding: ${cte}\r\n\r\n${conteudo}`
  }
  let corpo
  if (!html && !anexos.length) corpo = corpoTexto(texto, 'text/plain')
  else {
    const b1 = 'b1_alt'
    const alt = html
      ? `Content-Type: multipart/alternative; boundary="${b1}"\r\n\r\n--${b1}\r\n${texto ? corpoTexto(texto, 'text/plain') + `\r\n--${b1}\r\n` : ''}${corpoTexto(html, 'text/html')}\r\n--${b1}--\r\n`
      : corpoTexto(texto, 'text/plain')
    if (!anexos.length) corpo = alt
    else {
      const b2 = 'b2_mix'
      corpo =
        `Content-Type: multipart/mixed; boundary="${b2}"\r\n\r\n--${b2}\r\n${alt}\r\n` +
        anexos
          .map((a) => `--${b2}\r\nContent-Type: ${a.tipo}; name="${a.nome}"\r\nContent-Disposition: attachment; filename="${a.nome}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${a.conteudo.toString('base64').replace(/.{76}/g, '$&\r\n')}\r\n`)
          .join('') +
        `--${b2}--\r\n`
    }
  }
  // O primeiro bloco de corpo traz seus próprios cabeçalhos de conteúdo.
  const i = corpo.indexOf('\r\n\r\n')
  return Buffer.from(`${cab.join('\r\n')}\r\n${corpo.slice(0, i)}\r\n\r\n${corpo.slice(i + 4)}`, 'latin1')
}

function qp(buf) {
  let out = ''
  let linha = 0
  for (const b of buf) {
    const c = b === 10 ? '\n' : b === 13 ? '' : b >= 33 && b <= 126 && b !== 61 ? String.fromCharCode(b) : b === 32 ? ' ' : '=' + b.toString(16).toUpperCase().padStart(2, '0')
    if (c === '\n') {
      out += '\r\n'
      linha = 0
      continue
    }
    if (linha + c.length > 73) {
      out += '=\r\n'
      linha = 0
    }
    out += c
    linha += c.length
  }
  return out
}

function tokens(s) {
  const out = []
  let i = 0
  while (i < s.length) {
    if (s[i] === ' ') {
      i++
      continue
    }
    if (s[i] === '(' || s[i] === ')') {
      out.push(s[i++])
      continue
    }
    if (s[i] === '"') {
      let v = ''
      i++
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\') i++
        v += s[i++]
      }
      i++
      out.push({ q: v })
      continue
    }
    let v = ''
    while (i < s.length && !' ()'.includes(s[i])) v += s[i++]
    out.push(v)
  }
  return out
}

function conjunto(spec, uids) {
  const max = Math.max(0, ...uids)
  const ok = new Set()
  for (const p of spec.split(',')) {
    const [a, b] = p.split(':')
    const n = (x) => (x === '*' ? max : Number(x))
    const lo = b === undefined ? n(a) : Math.min(n(a), n(b))
    const hi = b === undefined ? n(a) : Math.max(n(a), n(b))
    for (const u of uids) if (u >= lo && u <= hi) ok.add(u)
  }
  return ok
}

export async function iniciarImapFalso({ usuario = 'advogado@exemplo.test', senha = 'senha-de-app-teste', semAuthPlain = false, uidValidity = 7 } = {}) {
  const caixa = [] // { uid, bruto, de, data }
  let proximoUid = 1
  const comandos = []
  const servidor = createServer((sock) => {
    let buf = ''
    let aguardandoPlano = null
    let autenticado = false
    const enviar = (s) => sock.write(s + '\r\n')
    sock.on('error', () => {})
    enviar('* OK [CAPABILITY IMAP4rev1] IMAP falso pronto')
    sock.on('data', (d) => {
      buf += d.toString('latin1')
      let i
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const linha = buf.slice(0, i)
        buf = buf.slice(i + 2)
        if (aguardandoPlano) {
          const tag = aguardandoPlano
          aguardandoPlano = null
          const [, u, p] = Buffer.from(linha, 'base64').toString('utf8').split('\u0000')
          comandos.push('(credenciais PLAIN)')
          if (u === usuario && p === senha) {
            autenticado = true
            enviar(`${tag} OK autenticado`)
          } else enviar(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials`)
          continue
        }
        const m = /^(\S+) (.*)$/.exec(linha)
        if (!m) continue
        const [, tag, resto] = m
        const cmd = resto.toUpperCase()
        comandos.push(/^LOGIN /i.test(resto) ? 'LOGIN (oculto)' : resto)
        if (cmd === 'CAPABILITY') {
          enviar(`* CAPABILITY IMAP4rev1${semAuthPlain ? '' : ' AUTH=PLAIN'}`)
          enviar(`${tag} OK`)
        } else if (cmd === 'AUTHENTICATE PLAIN' && !semAuthPlain) {
          aguardandoPlano = tag
          enviar('+ ')
        } else if (/^LOGIN /i.test(resto)) {
          const t = tokens(resto.slice(6))
          if (t[0]?.q === usuario && t[1]?.q === senha) {
            autenticado = true
            enviar(`${tag} OK logado`)
          } else enviar(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials`)
        } else if (cmd === 'LOGOUT') {
          enviar('* BYE ate logo')
          enviar(`${tag} OK`)
          sock.end()
        } else if (!autenticado) enviar(`${tag} BAD autentique primeiro`)
        else if (/^EXAMINE /i.test(resto)) {
          enviar(`* ${caixa.length} EXISTS`)
          enviar(`* OK [UIDVALIDITY ${uidValidity}] UIDs validos`)
          enviar(`* OK [UIDNEXT ${proximoUid}] proximo`)
          enviar(`${tag} OK [READ-ONLY] EXAMINE concluido`)
        } else if (/^UID SEARCH /i.test(resto)) {
          const t = tokens(resto.slice(11))
          let k = 0
          const uids = caixa.map((x) => x.uid)
          const avaliar = (msg) => {
            const tk = t[k++]
            if (tk === '(') {
              let r = true
              while (t[k] !== ')') r = avaliar(msg) && r
              k++
              return r
            }
            const u = String(tk).toUpperCase()
            if (u === 'OR') {
              const a = avaliar(msg)
              const b = avaliar(msg)
              return a || b
            }
            if (u === 'FROM') return msg.de.toLowerCase().includes(t[k++].q.toLowerCase())
            if (u === 'SINCE') {
              const [d, mes, a] = String(t[k++]).split('-')
              return msg.data >= Date.UTC(Number(a), MESES[mes], Number(d))
            }
            if (u === 'UID') return conjunto(String(t[k++]), uids).has(msg.uid)
            if (u === 'ALL') return true
            throw new Error('critério não suportado: ' + u)
          }
          const achados = caixa.filter((msg) => {
            k = 0
            let r = true
            while (k < t.length) r = avaliar(msg) && r
            return r
          })
          enviar(`* SEARCH${achados.map((x) => ' ' + x.uid).join('')}`)
          enviar(`${tag} OK SEARCH concluido`)
        } else if (/^UID FETCH /i.test(resto)) {
          const [, spec, itens] = /^UID FETCH (\S+) (.*)$/i.exec(resto)
          const alvo = conjunto(spec, caixa.map((x) => x.uid))
          for (const msg of caixa.filter((x) => alvo.has(x.uid))) {
            const seq = caixa.indexOf(msg) + 1
            if (/HEADER\.FIELDS/i.test(itens)) {
              const fim = msg.bruto.indexOf('\r\n\r\n')
              const cab = msg.bruto
                .subarray(0, fim)
                .toString('latin1')
                .split('\r\n')
                .filter((l) => /^(From|Subject|Date|Message-ID):/i.test(l))
                .join('\r\n') + '\r\n\r\n'
              sock.write(`* ${seq} FETCH (UID ${msg.uid} RFC822.SIZE ${msg.bruto.length} BODY[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)] {${Buffer.byteLength(cab, 'latin1')}}\r\n`)
              sock.write(Buffer.from(cab, 'latin1'))
              sock.write(')\r\n')
            } else {
              const lim = /<0\.(\d+)>/.exec(itens)
              const corpo = lim ? msg.bruto.subarray(0, Number(lim[1])) : msg.bruto
              sock.write(`* ${seq} FETCH (UID ${msg.uid} BODY[]<0> {${corpo.length}}\r\n`)
              sock.write(corpo)
              sock.write(')\r\n')
            }
          }
          enviar(`${tag} OK FETCH concluido`)
        } else enviar(`${tag} BAD comando nao suportado`)
      }
    })
  })
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok))
  return {
    porta: servidor.address().port,
    comandos,
    /** Comandos que alterariam a caixa (devem ser zero). */
    alteracoes: () => comandos.filter((c) => /^(SELECT|STORE|UID STORE|EXPUNGE|UID EXPUNGE|MOVE|UID MOVE|COPY|UID COPY|APPEND|DELETE)\b/i.test(c)),
    /** UIDs cujo corpo inteiro foi baixado. */
    baixados: () => comandos.filter((c) => /^UID FETCH \S+ \(UID BODY\.PEEK\[\]/i.test(c)).map((c) => Number(/^UID FETCH (\d+)/i.exec(c)[1])),
    adicionar(m) {
      const bruto = montarEmail(m)
      caixa.push({ uid: proximoUid++, bruto, de: m.de, data: new Date(m.data).getTime() })
      return proximoUid - 1
    },
    fechar: () => new Promise((ok) => servidor.close(() => ok()))
  }
}
