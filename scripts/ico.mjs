import { Buffer } from 'node:buffer'

// The sizes Windows asks for across Explorer views, the taskbar, Start, Alt+Tab
// and the title bar at 100-200 % scaling.
export const WINDOWS_ICON_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]

const ICON_DIR_SIZE = 6
const ICON_DIR_ENTRY_SIZE = 16
const BITMAP_INFO_HEADER_SIZE = 40

// A 32-bit top-down RGBA image as a bottom-up BGRA device-independent bitmap
// with an empty AND mask (the alpha channel carries transparency).
function encodeBitmap(size, rgba) {
  if (rgba.length !== size * size * 4) {
    throw new Error(`Icon bitmap ${size}x${size} needs ${size * size * 4} bytes, got ${rgba.length}`)
  }
  const maskRowBytes = Math.ceil(size / 32) * 4
  const header = Buffer.alloc(BITMAP_INFO_HEADER_SIZE)
  header.writeUInt32LE(BITMAP_INFO_HEADER_SIZE, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8) // colour bitmap plus AND mask
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  header.writeUInt32LE(0, 16) // BI_RGB
  header.writeUInt32LE(size * size * 4 + maskRowBytes * size, 20)

  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const sourceRow = (size - 1 - y) * size * 4
    const targetRow = y * size * 4
    for (let x = 0; x < size * 4; x += 4) {
      pixels[targetRow + x] = rgba[sourceRow + x + 2]
      pixels[targetRow + x + 1] = rgba[sourceRow + x + 1]
      pixels[targetRow + x + 2] = rgba[sourceRow + x]
      pixels[targetRow + x + 3] = rgba[sourceRow + x + 3]
    }
  }
  return Buffer.concat([header, pixels, Buffer.alloc(maskRowBytes * size)])
}

/**
 * Builds a Windows .ico file. Sizes below 256 are stored as bitmaps, which
 * every reader accepts; 256 is stored as PNG, as Windows expects.
 * @param {{ size: number, png: Uint8Array, rgba?: Uint8Array }[]} images
 */
export function encodeIco(images) {
  const sorted = [...images].sort((a, b) => a.size - b.size)
  const payloads = sorted.map(({ size, png, rgba }) => {
    if (size > 256 || size < 1) throw new Error(`Icon size ${size} is outside 1-256`)
    if (size === 256) return Buffer.from(png)
    if (!rgba) throw new Error(`Icon size ${size} needs RGBA pixels`)
    return encodeBitmap(size, rgba)
  })

  const directory = Buffer.alloc(ICON_DIR_SIZE + ICON_DIR_ENTRY_SIZE * sorted.length)
  directory.writeUInt16LE(0, 0)
  directory.writeUInt16LE(1, 2) // icon
  directory.writeUInt16LE(sorted.length, 4)

  let offset = directory.length
  sorted.forEach(({ size }, index) => {
    const entry = ICON_DIR_SIZE + ICON_DIR_ENTRY_SIZE * index
    directory.writeUInt8(size === 256 ? 0 : size, entry)
    directory.writeUInt8(size === 256 ? 0 : size, entry + 1)
    directory.writeUInt8(0, entry + 2)
    directory.writeUInt8(0, entry + 3)
    directory.writeUInt16LE(1, entry + 4)
    directory.writeUInt16LE(32, entry + 6)
    directory.writeUInt32LE(payloads[index].length, entry + 8)
    directory.writeUInt32LE(offset, entry + 12)
    offset += payloads[index].length
  })

  return Buffer.concat([directory, ...payloads])
}
