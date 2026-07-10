/** 测试用:不依赖任何图像库,手写一张渐变 PNG */
import { deflateSync } from 'zlib'
import { writeFileSync } from 'fs'

function chunk(type: string, data: Buffer): Buffer {
  const typeBuffer = Buffer.from(type, 'ascii')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crcTable = ((): number[] => {
    const table: number[] = []
    for (let n = 0; n < 256; n += 1) {
      let c = n
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table.push(c >>> 0)
    }
    return table
  })()
  let crc = 0xffffffff
  for (const byte of [...typeBuffer, ...data]) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  const crcBuffer = Buffer.alloc(4)
  crcBuffer.writeUInt32BE((crc ^ 0xffffffff) >>> 0)
  return Buffer.concat([length, typeBuffer, data, crcBuffer])
}

export function writeTestPng(path: string, width = 640, height = 480): void {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: RGB
  const rows: Buffer[] = []
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3)
    for (let x = 0; x < width; x += 1) {
      row[1 + x * 3] = Math.floor((x * 255) / width)
      row[1 + x * 3 + 1] = Math.floor((y * 255) / height)
      row[1 + x * 3 + 2] = 160
    }
    rows.push(row)
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0))
  ])
  writeFileSync(path, png)
}
