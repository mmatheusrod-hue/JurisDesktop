// Primitivas de segurança do control plane (somente node:crypto, sem dependências externas).
import { scryptSync, randomBytes, randomInt, timingSafeEqual, createHash, hkdfSync, createCipheriv, createDecipheriv, createHmac } from 'node:crypto'

// scrypt: N=2^15, r=8, p=1 (~32 MiB por verificação) — custo adequado para login interativo.
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }

export function hashPassword(senha: string): string {
  const salt = randomBytes(16)
  const h = scryptSync(senha.normalize('NFKC'), salt, 32, SCRYPT)
  return `scrypt$15$8$1$${salt.toString('base64url')}$${h.toString('base64url')}`
}

export function verifyPassword(senha: string, armazenado: string): boolean {
  const p = armazenado.split('$')
  if (p.length !== 6 || p[0] !== 'scrypt') return false
  const [, logN, r, par, salt, hash] = p
  const esperado = Buffer.from(hash, 'base64url')
  const obtido = scryptSync(senha.normalize('NFKC'), Buffer.from(salt, 'base64url'), esperado.length, {
    N: 1 << Number(logN),
    r: Number(r),
    p: Number(par),
    maxmem: SCRYPT.maxmem
  })
  return obtido.length === esperado.length && timingSafeEqual(obtido, esperado)
}

/** Hash de verificação usado só para gastar tempo quando o usuário não existe (evita enumeração por tempo). */
export const DUMMY_PASSWORD_HASH = hashPassword('senha-inexistente-para-tempo-constante')

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
export const sha256b64url = (s: string) => createHash('sha256').update(s).digest('base64url')
export const randomCode6 = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex')
  const y = Buffer.from(b, 'hex')
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}

/**
 * Cofre de segredos por escritório: criptografia envelope AES-256-GCM com chave derivada
 * (HKDF-SHA256) da chave-mestra para cada escopo ("tenant:<id>" ou "user:<id>").
 * O escopo também entra como dado autenticado (AAD): um segredo cifrado para o escritório A
 * não decifra no contexto do escritório B, mesmo que alguém copie a coluna no banco.
 */
export class Vault {
  constructor(private master: Buffer) {
    if (master.length !== 32) throw new Error('A chave-mestra do cofre deve ter 32 bytes.')
  }

  private key(scope: string): Buffer {
    return Buffer.from(hkdfSync('sha256', this.master, Buffer.from(scope, 'utf8'), 'juris-cp-vault-v1', 32))
  }

  encrypt(scope: string, plaintext: string): string {
    const iv = randomBytes(12)
    const c = createCipheriv('aes-256-gcm', this.key(scope), iv)
    c.setAAD(Buffer.from(scope, 'utf8'))
    const ct = Buffer.concat([c.update(plaintext, 'utf8'), c.final()])
    return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.')
  }

  decrypt(scope: string, blob: string): string {
    const [v, iv, tag, ct] = blob.split('.')
    if (v !== 'v1' || !iv || !tag || ct === undefined) throw new Error('Formato de segredo inválido.')
    const d = createDecipheriv('aes-256-gcm', this.key(scope), Buffer.from(iv, 'base64url'))
    d.setAAD(Buffer.from(scope, 'utf8'))
    d.setAuthTag(Buffer.from(tag, 'base64url'))
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8')
  }
}

// ── TOTP (RFC 6238 / RFC 4226) ────────────────────────────────────────────────
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buf: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of buf) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/[\s=-]/g, '').toUpperCase()
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const i = B32.indexOf(ch)
    if (i < 0) throw new Error('Base32 inválido.')
    value = (value << 5) | i
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const h = createHmac('sha1', secret).update(msg).digest()
  const off = h[h.length - 1] & 0x0f
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]
  return String(bin % 10 ** digits).padStart(digits, '0')
}

export function totp(secret: Buffer, timeMs: number, step = 30, digits = 6): string {
  return hotp(secret, Math.floor(timeMs / 1000 / step), digits)
}

/** Aceita a janela anterior/seguinte (±30 s) para tolerar relógios levemente fora de sincronia. */
export function verifyTotp(secretB32: string, code: string, timeMs: number): boolean {
  if (!/^\d{6}$/.test(code ?? '')) return false
  const secret = base32Decode(secretB32)
  for (const d of [-1, 0, 1]) {
    const c = totp(secret, timeMs + d * 30000)
    if (timingSafeEqual(Buffer.from(c), Buffer.from(code))) return true
  }
  return false
}

export function newTotpSecret(): string {
  return base32Encode(randomBytes(20))
}
