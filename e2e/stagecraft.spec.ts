import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import { Document, Packer, Paragraph } from 'docx'
import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, path = '/') {
  await page.addInitScript(() => localStorage.setItem('stagecraft-onboarded', '1'))
  await page.goto(path)
}

const editor = (page: Page) => page.getByLabel('Raw script editor')
const pages = (page: Page) => page.getByRole('region', { name: 'Script pages' })

async function exportAs(page: Page, label: string) {
  await page.getByRole('button', { name: /Export/ }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: label, exact: true }).click()
  return download
}

const LONG_PLAY = `ACT 1\n\nSCENE 1\n\n(A room.)\n\n${Array.from(
  { length: 120 },
  (_, i) => `${i % 2 ? 'ANNA' : 'BEN'}\nSpeech ${i} carries on for long enough that it has to wrap onto a second line of the page.`,
).join('\n\n')}`

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
})

test('formats the sample with its own title and no warnings', async ({ page }) => {
  await open(page)
  await expect(pages(page).getByRole('heading', { name: 'THE LAST TRAIN' })).toBeVisible()
  await expect(pages(page).getByText('by Jane Morrison')).toBeVisible()
  await expect(page.getByText(/\d warning/)).toHaveCount(0)
})

test('shows what is typed, laid out on the page', async ({ page }) => {
  await open(page)
  await editor(page).fill('ACT 1\n\nZOË\nHello there.')
  await expect(pages(page).getByText('Hello there.')).toBeVisible()
  await expect(pages(page).getByText('ZOË').last()).toBeVisible()
})

for (const [label, pattern] of [
  ['.txt', /the-last-train\.txt$/],
  ['.docx', /the-last-train\.docx$/],
  ['.pdf', /the-last-train\.pdf$/],
  ['.fountain', /the-last-train\.fountain$/],
  ['.fdx', /the-last-train\.fdx$/],
  ['Submission ZIP', /the-last-train-submission\.zip$/],
] as const) {
  test(`exports ${label}`, async ({ page }) => {
    await open(page)
    expect((await exportAs(page, label)).suggestedFilename()).toMatch(pattern)
  })
}

test('the PDF and the printout have the pages the preview shows', async ({ page }) => {
  await open(page)
  await editor(page).fill(LONG_PLAY)
  await expect(pages(page).getByText(/^Speech 119/)).toBeAttached()
  const shown = await pages(page).locator('.sheet').count()
  expect(shown).toBeGreaterThan(10)

  const pdf = await PDFDocument.load(await readFile(await (await exportAs(page, '.pdf')).path()))
  expect(pdf.getPageCount()).toBe(shown)
  const printed = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
  expect(printed.getPageCount()).toBe(shown)
})

test('an empty script has one blank sheet in preview, PDF and print', async ({ page }) => {
  await open(page)
  await editor(page).fill('')
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await page.getByLabel('Include title page').uncheck()
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(pages(page).locator('.sheet')).toHaveCount(1)
  await expect(pages(page).locator('.sheet .line')).toHaveCount(0)
  const pdf = await PDFDocument.load(await readFile(await (await exportAs(page, '.pdf')).path()))
  expect(pdf.getPageCount()).toBe(1)
  const printed = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
  expect(printed.getPageCount()).toBe(1)
})

test('imports repeated same-indent Word shouts without inventing speakers', async ({ page }) => {
  await open(page)
  const buffer = await Packer.toBuffer(new Document({ sections: [{
    children: ['BEN', 'STOP', 'WAIT', 'ANNA', 'Why?'].map((text) => new Paragraph(text)),
  }] }))
  await page.locator('input[type=file]').setInputFiles({ name: 'shouts.docx', mimeType: 'application/octet-stream', buffer })
  await expect(pages(page).locator('.script-page .line.dialogue').filter({ hasText: /^WAIT$/ })).toBeAttached()
  await expect(pages(page).locator('.script-page .line.character')).toHaveCount(2)
  await page.reload()
  await expect(pages(page).locator('.script-page .line.dialogue').filter({ hasText: /^WAIT$/ })).toBeAttached()
})

test('imports an uppercase Final Draft subtitle without an author', async ({ page }) => {
  await open(page)
  const xml = '<FinalDraft><TitlePage><Content><Paragraph Type="General" Alignment="Center"><Text>NIGHT</Text></Paragraph><Paragraph Type="General" Alignment="Center"><Text>A COMEDY</Text></Paragraph><Paragraph Type="General" Alignment="Right"><Text>Agent</Text></Paragraph></Content></TitlePage><Content><Paragraph Type="Character"><Text>ANNA</Text></Paragraph><Paragraph Type="Dialogue"><Text>Hello.</Text></Paragraph></Content></FinalDraft>'
  await page.locator('input[type=file]').setInputFiles({ name: 'night.fdx', mimeType: 'application/xml', buffer: Buffer.from(xml) })
  await expect(pages(page).locator('.title-page').getByText('A COMEDY', { exact: true })).toBeVisible()
  await expect(pages(page).locator('.script-page .line.character')).toHaveText('ANNA')
})

test('imports a Word file it exported, and can undo', async ({ page }) => {
  await open(page)
  const path = await (await exportAs(page, '.docx')).path()
  await editor(page).fill('ACT 1\n\nMy own work.')
  await page.locator('input[type=file]').setInputFiles({
    name: 'play.docx',
    mimeType: 'application/octet-stream',
    buffer: await readFile(path),
  })
  await expect(editor(page)).toHaveValue(/Is this the right platform\?/)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(editor(page)).toHaveValue('ACT 1\n\nMy own work.')
})

test('saving twice keeps one project, and it can be reopened', async ({ page }) => {
  await open(page)
  await editor(page).fill('ACT 1\n\nBEN\nVersion one.')
  await page.keyboard.press('Control+s')
  await editor(page).fill('ACT 1\n\nBEN\nVersion two.')
  await page.keyboard.press('Control+s')
  await editor(page).fill('Something else')
  await page.getByRole('button', { name: 'Projects' }).first().click()
  const saved = page.getByRole('dialog', { name: 'Projects' }).getByRole('listitem')
  await expect(saved).toHaveCount(1)
  await saved.getByRole('button').first().click()
  await expect(editor(page)).toHaveValue(/Version two/)
})

test('work survives closing the tab right after typing', async ({ page }) => {
  await open(page)
  await editor(page).fill('ACT 1\n\nLast words.')
  await page.reload()
  await expect(editor(page)).toHaveValue('ACT 1\n\nLast words.')
})

test('a shared link opens safely and keeps the reader’s own draft', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await editor(page).fill('ACT 1\n\nBEN\nShared words.')
  await page.getByRole('button', { name: 'Share' }).first().click()
  await expect(page.getByText(/Link copied/)).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  await editor(page).fill('ACT 1\n\nMy own draft.')
  await expect(page.getByText('Draft saved')).toBeVisible()
  await page.goto('/favicon.svg')
  await page.goto(link)
  await expect(editor(page)).toHaveValue(/Shared words/)
  await page.getByRole('button', { name: 'Projects' }).first().click()
  await expect(page.getByRole('dialog').getByText(/before shared script/)).toBeVisible()
})

test('a corrected line type stays with its line', async ({ page }) => {
  await open(page)
  await editor(page).fill('ACT 1\n\nMarcus\nHello.')
  await page.getByLabel('Type of line 3').first().focus()
  await page.getByLabel('Type of line 3').first().selectOption('character')
  await expect(pages(page).getByText('MARCUS').first()).toBeVisible()
  await editor(page).fill('ACT 1\n\n(Night.)\n\nMarcus\nHello.')
  await expect(page.getByLabel('Type of line 5').first()).toHaveValue('character')
})

test('works offline after the first visit', async ({ page, context }) => {
  await open(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(pages(page).getByRole('heading', { name: 'THE LAST TRAIN' })).toBeVisible()
  expect((await exportAs(page, '.pdf')).suggestedFilename()).toBe('the-last-train.pdf')
})

test('on a phone, fits the page to the screen and reaches every action', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  await open(page)
  await expect(pages(page).getByRole('heading', { name: 'THE LAST TRAIN' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  for (const name of ['Save', 'Projects', 'Share', 'Settings', 'Print']) {
    await expect(page.getByRole('navigation', { name: 'Project' }).getByRole('button', { name })).toBeVisible()
  }
})

test('a full-length play can be pasted and edited without freezing', async ({ page }) => {
  await open(page)
  const play = Array.from({ length: 12 }, () => LONG_PLAY.replace('SCENE 1', 'SCENE 2')).join('\n\n')
  await editor(page).focus()
  await page.keyboard.press('Control+a')
  await editor(page).evaluate((element, text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, play)
  await expect.poll(() => pages(page).locator('.sheet').count(), { timeout: 5000 }).toBeGreaterThan(100)
  await page.locator('button', { hasText: /^Undo$/ }).click()
  await expect(editor(page)).toHaveValue(/THE LAST TRAIN/)
})
