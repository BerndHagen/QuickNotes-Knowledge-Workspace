// @vitest-environment node
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { encodeIco, WINDOWS_ICON_SIZES } from '../scripts/ico.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const packageJson = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))

function readDirectory(ico) {
  const count = ico.readUInt16LE(4)
  return Array.from({ length: count }, (_, index) => {
    const entry = 6 + 16 * index
    return {
      size: ico.readUInt8(entry) || 256,
      bytes: ico.readUInt32LE(entry + 8),
      offset: ico.readUInt32LE(entry + 12),
    }
  })
}

describe('Windows application icon', () => {
  it('is the icon generated from the vector logo', () => {
    // npm run icons:update writes desktop/build/icon.ico from
    // images/quicknotes-logo.svg; no other artwork may brand the executable.
    expect(packageJson.build.win.icon).toBe('desktop/build/icon.ico')
    expect(packageJson.build.nsis.installerIcon).toBeUndefined()
    expect(packageJson.build.nsis.uninstallerIcon).toBeUndefined()
  })

  it('carries every size Windows asks for', () => {
    const ico = readFileSync(`${root}desktop/build/icon.ico`)
    expect(ico.readUInt16LE(2)).toBe(1)
    const entries = readDirectory(ico)
    expect(entries.map(({ size }) => size)).toEqual(WINDOWS_ICON_SIZES)
    for (const { offset, bytes } of entries) {
      expect(offset + bytes).toBeLessThanOrEqual(ico.length)
    }
  })

  it('stores small sizes as bottom-up 32-bit bitmaps and 256 as PNG', () => {
    const rgba = new Uint8Array(2 * 2 * 4)
    rgba.set([255, 0, 0, 255], 0) // top-left red
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    const ico = encodeIco([{ size: 256, png }, { size: 2, png, rgba }])
    const [small, large] = readDirectory(ico)

    expect(small.size).toBe(2)
    expect(ico.readInt32LE(small.offset + 8)).toBe(4)
    expect(ico.readUInt16LE(small.offset + 14)).toBe(32)
    // Bottom-up: the top-left pixel is the first pixel of the last row, BGRA.
    const topLeft = small.offset + 40 + 2 * 4
    expect([...ico.subarray(topLeft, topLeft + 4)]).toEqual([0, 0, 255, 255])
    expect(ico.subarray(large.offset, large.offset + large.bytes)).toEqual(png)
  })
})
