import { expect, test, type Page } from '@playwright/test'

interface Spoken {
  text: string
  voice: string
  pitch: number
}

/** Test browsers have no voices, so these stand in and note everything they are asked to say. */
async function open(page: Page, { voices = ['Daniel', 'Samantha', 'Karen'], msPerLine = 60, mute = false } = {}) {
  await page.addInitScript(
    ({ voices, msPerLine, mute }) => {
      localStorage.setItem('stagecraft-onboarded', '1')
      const spoken: Spoken[] = []
      const finished: string[] = []
      let timer = 0
      class Utterance {
        text: string
        voice: { name: string } | null = null
        pitch = 1
        onstart?: () => void
        onend?: () => void
        constructor(text: string) {
          this.text = text
        }
      }
      const engine = {
        getVoices: () => voices.map((name, i) => ({ name, voiceURI: name, lang: 'en-US', default: i === 0, localService: true })),
        speak(u: Utterance) {
          if (mute) return
          spoken.push({ text: u.text, voice: u.voice?.name ?? '', pitch: u.pitch })
          timer = window.setTimeout(() => {
            u.onstart?.()
            timer = window.setTimeout(() => {
              finished.push(u.text)
              u.onend?.()
            }, msPerLine)
          })
        },
        cancel: () => clearTimeout(timer),
      }
      Object.assign(window, { spoken, finished })
      Object.defineProperty(window, 'speechSynthesis', { value: engine })
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance })
    },
    { voices, msPerLine, mute },
  )
  await page.goto('/')
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { spoken: Spoken[] }).spoken)
const current = (page: Page) => page.locator('[aria-current="step"]')

async function startReading(page: Page, script?: string) {
  if (script) await page.getByLabel('Raw script editor').fill(script)
  await page.getByRole('button', { name: 'Table read' }).locator('visible=true').first().click()
  return page.getByRole('dialog', { name: 'Table read' })
}

const SCENE = 'ACT 1\n\nANNA\nWhere were you?\n\nBEN\nI was at the station all night.\n\nANNA\nI waited.\n\nBEN\nI know.'

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
})

test('performs the whole play, each character in their own voice', async ({ page }) => {
  await open(page)
  const dialog = await startReading(page, SCENE)
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Play again' })).toBeVisible()
  const lines = await spoken(page)
  expect(lines.map((l) => l.text)).toEqual([
    'Act one', 'Where were you?', 'I was at the station all night.', 'I waited.', 'I know.',
  ])
  expect(new Set(lines.map((l) => l.voice)).size).toBe(3)
  expect(lines[1].voice).toBe(lines[3].voice)
})

test('pausing stops, and playing picks the same line up again', async ({ page }) => {
  await open(page, { msPerLine: 60_000 })
  const dialog = await startReading(page, SCENE)
  await dialog.getByText('Where were you?').click()
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await dialog.getByRole('button', { name: 'Pause' }).click()
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(async () => (await spoken(page)).map((l) => l.text)).toEqual(['Where were you?', 'Where were you?'])
  await page.keyboard.press('ArrowRight')
  await expect(current(page)).toContainText('at the station')
  await page.keyboard.press('ArrowLeft')
  await expect(current(page)).toContainText('Where were you?')
})

test('rehearsing waits at my lines, hides them and can prompt', async ({ page }) => {
  await open(page)
  const dialog = await startReading(page, SCENE)
  await dialog.getByLabel('My part').selectOption('BEN')
  await expect(dialog.getByText('I was at the station')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(dialog.getByText('Your line, BEN')).toBeVisible()
  await dialog.getByRole('button', { name: 'Hint' }).click()
  await expect(current(page)).toContainText('I was at…')
  await dialog.getByRole('button', { name: 'Show the line' }).click()
  await expect(current(page)).toContainText('I was at the station all night.')
  await dialog.getByRole('button', { name: 'I said it' }).click()
  await expect.poll(async () => (await spoken(page)).map((l) => l.text)).toEqual(['Act one', 'Where were you?', 'I waited.'])
  await expect(current(page)).toContainText('(your line)')
})

test('a line can be fixed and the reading picks up there', async ({ page }) => {
  await open(page)
  const dialog = await startReading(page, SCENE)
  await dialog.getByText('I was at the station').click()
  await dialog.getByRole('button', { name: 'Edit line' }).click()
  await expect(dialog).toHaveCount(0)
  const selected = () =>
    page.getByLabel('Raw script editor').evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))
  await expect.poll(selected).toBe('BEN')
  await startReading(page)
  await expect(current(page)).toContainText('I was at the station')

  // The last line too, even with the cursor left at the very end.
  await dialog.getByText('I know.').click()
  await dialog.getByRole('button', { name: 'Edit line' }).click()
  await expect(page.getByLabel('Raw script editor')).toBeFocused()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Now.')
  await startReading(page)
  await expect(current(page)).toContainText('I know. Now.')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await startReading(page)
  await expect(current(page)).toContainText('ACT I')
})

test('trying a voice interrupts the reading', async ({ page }) => {
  await open(page, { msPerLine: 400 })
  const dialog = await startReading(page, SCENE)
  await dialog.getByRole('button', { name: 'Voices & options' }).click()
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await dialog.getByRole('button', { name: 'Hear BEN' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { finished: string[] }).finished)).toEqual([
    'I was at the station all night.',
  ])
  await expect(dialog.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
})

test('remembers the voices picked', async ({ page }) => {
  await open(page)
  const dialog = await startReading(page, SCENE)
  await dialog.getByRole('button', { name: 'Voices & options' }).click()
  await dialog.getByLabel('Voice for ANNA').selectOption('Karen')
  await dialog.getByRole('button', { name: 'Hear ANNA' }).click()
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatchObject({ text: 'Where were you?', voice: 'Karen' })
  await page.reload()
  await startReading(page)
  await dialog.getByRole('button', { name: 'Voices & options' }).click()
  await expect(dialog.getByLabel('Voice for ANNA')).toHaveValue('Karen')
})

test('without voices, lines still move on and the reason is shown', async ({ page }) => {
  await open(page, { voices: [] })
  const dialog = await startReading(page, SCENE)
  await expect(dialog.getByText('This browser has no voices')).toBeVisible()
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(current(page)).toContainText('Where were you?')
})

test('a voice that never answers does not hang the reading', async ({ page }) => {
  await open(page, { mute: true })
  const dialog = await startReading(page, SCENE)
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(dialog.getByText('The voice stopped responding')).toBeVisible({ timeout: 10_000 })
  await expect(current(page)).toContainText('Where were you?')
})

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await open(page)
  const dialog = await startReading(page)
  await dialog.getByLabel('My part').selectOption('MARCUS')
  await dialog.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'I said it' })).toBeInViewport()
  await expect(dialog.getByRole('button', { name: 'Edit line' })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
