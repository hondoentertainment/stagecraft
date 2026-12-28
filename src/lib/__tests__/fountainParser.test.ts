import { describe, expect, it } from 'vitest'
import { fountainToRaw, isFountainContent, readFountainTitlePage } from '../fountainParser'

describe('fountainParser', () => {
  it('detects fountain content', () => {
    expect(isFountainContent('Title: My Play\nAuthor: Jane')).toBe(true)
    expect(isFountainContent('Just plain text.')).toBe(false)
  })

  it('reads the title page, including values on their own lines', () => {
    const source = 'Title:\n    _**My Play**_\nCredit: written by\nAuthor: Jane Doe\nContact:\n    1 Main St\n    Town\nCopyright: 2026 Jane\n\nMARCUS\nHello.'
    expect(fountainToRaw(source)).toBe('My Play\nBy Jane Doe\n\nMARCUS\nHello.')
    expect(readFountainTitlePage(source)).toEqual({ contact: '1 Main St\nTown', copyright: '2026 Jane' })
  })

  it('leaves out notes, comments and synopses', () => {
    expect(fountainToRaw('# ACT I\n\n= He arrives.\n\n/* cut\nthis */\n\nMARCUS\nHello. [[fix]]\n\n===')).toBe(
      'ACT I\n\nMARCUS\nHello.',
    )
  })

  it('keeps action as stage directions', () => {
    expect(fountainToRaw('# ACT I\n\nMARCUS\nHello.\n\nHe leaves.\n\n!BANG\n\n> THE END <')).toBe(
      'ACT I\n\nMARCUS\nHello.\n\n(He leaves.)\n\n(BANG)\n\n(THE END)',
    )
  })

  it('keeps lyrics and transitions', () => {
    expect(fountainToRaw('~First line\n~Second line\n\n> FADE OUT.')).toBe('~First line\n~Second line\n\nFADE OUT.')
  })
})
