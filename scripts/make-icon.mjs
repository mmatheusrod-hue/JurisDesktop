// Gera build/icon.png (512px) e build/icon.ico (16–256px) a partir do logotipo original do Juris Desktop.
// Rasterização própria (sem dependências): retângulo arredondado com degradê + traços brancos com pontas arredondadas.
// Uso: node scripts/make-icon.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'

const C1 = [0x2f, 0x7f, 0xb6]
const C2 = [0x0f, 0x7d, 0x79]
const STROKES = [
  [16, 46, 48, 46],
  [20, 40, 20, 26],
  [32, 40, 32, 26],
  [44, 40, 44, 26],
  [14, 22, 32, 13],
  [32, 13, 50, 22]
]
const HALF = 2 // metade da espessura (4) no espaço 64x64

function inRoundRect(x, y) {
  const r = 15, x0 = 2, y0 = 2, x1 = 62, y1 = 62
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x
  const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

function distSeg(px, py, [ax, ay, bx, by]) {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function sample(x, y) {
  if (!inRoundRect(x, y)) return null
  if (STROKES.some((s) => distSeg(x, y, s) <= HALF)) return [255, 255, 255]
  const t = Math.max(0, Math.min(1, ((x - 2) + (y - 2)) / 120))
  return C1.map((c, i) => c + (C2[i] - c) * t)
}

function raster(size) {
  const ss = 4
  const buf = Buffer.alloc(size * size * 4)
  const k = 64 / size
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = sample((px + (sx + 0.5) / ss) * k, (py + (sy + 0.5) / ss) * k)
          if (c) { r += c[0]; g += c[1]; b += c[2]; a++ }
        }
      }
      const i = (py * size + px) * 4
      if (a) { buf[i] = r / a; buf[i + 1] = g / a; buf[i + 2] = b / a }
      buf[i + 3] = Math.round((a / (ss * ss)) * 255)
    }
  }
  return buf
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size) {
  const rgba = raster(size)
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // profundidade
  ihdr[9] = 6 // RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16)
    e[0] = size >= 256 ? 0 : size
    e[1] = size >= 256 ? 0 : size
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(data.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += data.length
    return e
  })
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)])
}

mkdirSync('build', { recursive: true })
const sizes = [16, 24, 32, 48, 64, 128, 256]
writeFileSync('build/icon.ico', ico(sizes.map((size) => ({ size, data: png(size) }))))
writeFileSync('build/icon.png', png(512))
console.log('Ícones gerados: build/icon.ico (' + sizes.join(', ') + ' px) e build/icon.png (512 px)')
