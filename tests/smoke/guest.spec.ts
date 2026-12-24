import { expect, test, type Page } from '@playwright/test'

const field = (page: Page, name: string) => page.locator('.inspector').getByLabel(name, { exact: true })
const undo = (page: Page) => page.getByTitle('Undo', { exact: true }).click()

async function openExample(page: Page) {
  await page.goto('/')
  await page.getByText('Start from example').click()
  await expect(page.locator('.panes')).toBeVisible()
  await page.locator('.part-line', { hasText: 'Rear shelf' }).getByRole('button').first().click()
  await expect(field(page, 'Depth')).toHaveValue('4')
}

test('create a project, add a part, save it and find it after a reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await page.locator('.dialog').getByLabel('Name').fill('Smoke shelf')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('button', { name: 'Add part' }).click()
  await page.locator('.dialog input[name=length]').fill(`2' 6"`)
  await page.getByRole('button', { name: 'Add to design' }).click()
  await expect(field(page, 'Length')).toHaveValue('30')
  await page.getByTitle(/^Save/).click()
  await expect(page.getByText(/Rev \d+ · On this device/)).toBeVisible()
  await page.reload()
  await expect(field(page, 'Length').or(page.locator('.part-line')).first()).toBeVisible()
  await page.goto('/')
  await expect(page.locator('.project-card', { hasText: 'Smoke shelf' })).toBeVisible()
})

test('edits keep typed precision, explain bad input and undo', async ({ page }) => {
  await openExample(page)
  await field(page, 'Thickness').fill('23/32')
  await field(page, 'Thickness').press('Enter')
  await expect(field(page, 'Thickness')).toHaveValue('23/32')
  await field(page, 'Depth').fill('wide')
  await field(page, 'Depth').press('Enter')
  await expect(page.locator('.inspector').getByRole('alert')).toContainText('Depth')
  await expect(field(page, 'Depth')).toHaveValue('wide')
  await field(page, 'Depth').press('Escape')
  await undo(page)
  await expect(field(page, 'Thickness')).toHaveValue('1')
})

test('Back asks before unsaved changes are lost', async ({ page }) => {
  await openExample(page)
  await field(page, 'Depth').fill('5')
  await field(page, 'Depth').press('Enter')
  await page.evaluate(() => history.back())
  const dialog = page.getByRole('dialog', { name: /Save changes/ })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(field(page, 'Depth')).toHaveValue('5')
  await page.evaluate(() => history.back())
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('.gallery')).toBeVisible()
})

test('all drawing sheets open and the page never scrolls sideways', async ({ page }) => {
  await openExample(page)
  await page.getByTitle('Print drawings').click()
  await page.getByLabel('Drawing sheets').selectOption('all')
  await expect(page.locator('.preview')).toContainText('04 / Assembly')
  await expect(page.locator('.preview')).toContainText('Rear shelf')
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(wide).toBeLessThanOrEqual(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.preview')).toHaveCount(0)
})
