import { describe, expect, it } from 'vitest'
import { restoreItem } from './restoreItem'

const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }))

describe('restoreItem', () => {
  it('puts an item back at its old position', () => {
    expect(restoreItem([a, c], b, 1)).toEqual([a, b, c])
  })

  it('keeps edits made in the meantime and clamps the position', () => {
    expect(restoreItem([{ ...a, text: 'new' }], c, 2)).toEqual([{ ...a, text: 'new' }, c])
  })

  it('never adds an item twice', () => {
    const list = [a, b]
    expect(restoreItem(list, b, 0)).toBe(list)
  })
})
