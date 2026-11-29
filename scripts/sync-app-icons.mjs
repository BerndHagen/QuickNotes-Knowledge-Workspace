/* global console, document, Image */

import { readFile, writeFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

import { encodeIco, WINDOWS_ICON_SIZES } from './ico.mjs'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = path.join(projectRoot, 'images', 'quicknotes-logo.svg')
const outputDir = path.join(projectRoot, 'public', 'icons')
const windowsIconPath = path.join(projectRoot, 'desktop', 'build', 'icon.ico')
const webSizes = [16, 32, 96, 192, 512]
const sizes = [...new Set([...webSizes, ...WINDOWS_ICON_SIZES])].sort((a, b) => a - b)
const source = await readFile(sourcePath)
// Every raster icon is rendered from the vector logo at its own size, so small
// sizes stay crisp instead of being downscaled from a large bitmap.
const sourceUrl = `data:image/svg+xml;base64,${source.toString('base64')}`
const browser = await chromium.launch({ headless: true })

try {
  const page = await browser.newPage()
  const rendered = await page.evaluate(async ({ sourceUrl, sizes }) => {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()

    return sizes.map((size) => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const context = canvas.getContext('2d')
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.clearRect(0, 0, size, size)
      context.drawImage(image, 0, 0, size, size)
      return {
        size,
        png: canvas.toDataURL('image/png').split(',')[1],
        rgba: Array.from(context.getImageData(0, 0, size, size).data),
      }
    })
  }, { sourceUrl, sizes })
  const pngs = new Map(rendered.map(({ size, png }) => [size, Buffer.from(png, 'base64')]))
  const pixels = new Map(rendered.map(({ size, rgba }) => [size, Uint8Array.from(rgba)]))

  await Promise.all(webSizes.map((size) => writeFile(
    path.join(outputDir, `icon-${size}x${size}.png`),
    pngs.get(size),
  )))
  await writeFile(path.join(projectRoot, 'public', 'favicon.png'), pngs.get(32))
  // The Windows executable, installer, uninstaller and shortcuts take their
  // icon from this file; electron-builder would otherwise derive it from one
  // large PNG.
  await writeFile(windowsIconPath, encodeIco(WINDOWS_ICON_SIZES.map((size) => ({ size, png: pngs.get(size), rgba: pixels.get(size) }))))
} finally {
  await browser.close()
}

console.log(`Updated ${webSizes.length} web icons and ${path.relative(projectRoot, windowsIconPath)} from ${path.relative(projectRoot, sourcePath)}`)
