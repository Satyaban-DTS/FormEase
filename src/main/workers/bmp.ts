/**
 * Pure TypeScript 24-bit / 32-bit uncompressed Windows BMP codec.
 * Sharp's prebuilt libvips on Windows does not include BMP support,
 * so we decode BMP -> raw RGBA for Sharp and encode raw RGBA -> 24-bit/32-bit BMP.
 */

export interface DecodedBmp {
  width: number
  height: number
  channels: 4
  data: Buffer
}

export function isBmpBuffer(buf: Buffer): boolean {
  return buf.length >= 26 && buf[0] === 0x42 && buf[1] === 0x4d // 'BM'
}

export function decodeBmp(buf: Buffer): DecodedBmp {
  if (!isBmpBuffer(buf)) {
    throw new Error('Invalid BMP signature')
  }

  const pixelOffset = buf.readUInt32LE(10)
  const dibSize = buf.readUInt32LE(14)
  if (dibSize < 40) {
    throw new Error(`Unsupported BMP DIB header size: ${dibSize}`)
  }

  const width = buf.readInt32LE(18)
  const rawHeight = buf.readInt32LE(22)
  const topDown = rawHeight < 0
  const height = Math.abs(rawHeight)
  const bpp = buf.readUInt16LE(28)
  const compression = buf.readUInt32LE(30)

  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid BMP dimensions: ${width}x${height}`)
  }
  if (compression !== 0 && compression !== 3) {
    throw new Error(`Unsupported compressed BMP (compression=${compression})`)
  }
  if (bpp !== 24 && bpp !== 32) {
    throw new Error(`Unsupported BMP bit depth: ${bpp}-bit (only 24-bit and 32-bit are supported)`)
  }

  const bytesPerPixel = bpp / 8
  const rowStride = Math.floor((bpp * width + 31) / 32) * 4
  const requiredLength = pixelOffset + rowStride * height
  if (buf.length < requiredLength) {
    throw new Error('Truncated or corrupt BMP pixel data')
  }

  const out = Buffer.allocUnsafe(width * height * 4)

  for (let y = 0; y < height; y++) {
    const srcY = topDown ? y : height - 1 - y
    const srcRowStart = pixelOffset + srcY * rowStride
    const dstRowStart = y * width * 4

    for (let x = 0; x < width; x++) {
      const s = srcRowStart + x * bytesPerPixel
      const d = dstRowStart + x * 4
      out[d] = buf[s + 2] // R
      out[d + 1] = buf[s + 1] // G
      out[d + 2] = buf[s] // B
      out[d + 3] = bpp === 32 ? buf[s + 3] : 255 // A
    }
  }

  return { width, height, channels: 4, data: out }
}

export function encodeBmp(rgba: Buffer, width: number, height: number, hasAlpha = false): Buffer {
  const bpp = hasAlpha ? 32 : 24
  const bytesPerPixel = bpp / 8
  const rowStride = Math.floor((bpp * width + 31) / 32) * 4
  const pixelDataSize = rowStride * height
  const headerSize = 14 + 40
  const fileSize = headerSize + pixelDataSize

  const out = Buffer.alloc(fileSize)

  // BITMAPFILEHEADER (14 bytes)
  out[0] = 0x42 // 'B'
  out[1] = 0x4d // 'M'
  out.writeUInt32LE(fileSize, 2)
  out.writeUInt32LE(headerSize, 10)

  // BITMAPINFOHEADER (40 bytes)
  out.writeUInt32LE(40, 14)
  out.writeInt32LE(width, 18)
  out.writeInt32LE(height, 22) // bottom-up
  out.writeUInt16LE(1, 26) // planes
  out.writeUInt16LE(bpp, 28)
  out.writeUInt32LE(0, 30) // BI_RGB
  out.writeUInt32LE(pixelDataSize, 34)
  out.writeInt32LE(2835, 38) // ~72 DPI in px/m
  out.writeInt32LE(2835, 42)

  for (let y = 0; y < height; y++) {
    const dstY = height - 1 - y
    const srcRowStart = y * width * 4
    const dstRowStart = headerSize + dstY * rowStride

    for (let x = 0; x < width; x++) {
      const s = srcRowStart + x * 4
      const d = dstRowStart + x * bytesPerPixel
      out[d] = rgba[s + 2] // B
      out[d + 1] = rgba[s + 1] // G
      out[d + 2] = rgba[s] // R
      if (hasAlpha) {
        out[d + 3] = rgba[s + 3] // A
      }
    }
  }

  return out
}
