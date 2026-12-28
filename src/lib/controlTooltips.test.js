import { describe, expect, it } from 'vitest'
import { describeIconButton } from './controlTooltips'

const hover = (html) => {
  document.body.innerHTML = html
  const button = document.querySelector('button')
  describeIconButton(button.querySelector('svg') || button)
  return button
}

describe('icon button tooltips', () => {
  it('shows the accessible name and follows it when the action changes', () => {
    const button = hover('<button aria-label="Star task"><svg></svg></button>')
    expect(button.title).toBe('Star task')
    button.setAttribute('aria-label', 'Remove star')
    describeIconButton(button)
    expect(button.title).toBe('Remove star')
  })

  it('leaves explicit titles, styled tooltips and labelled buttons alone', () => {
    expect(hover('<button aria-label="A" title="Own"><svg></svg></button>').title).toBe('Own')
    expect(hover('<div data-has-tooltip><button aria-label="A"><svg></svg></button></div>').title).toBe('')
    expect(hover('<button aria-label="Save note"><svg></svg>Save</button>').title).toBe('')
  })
})
