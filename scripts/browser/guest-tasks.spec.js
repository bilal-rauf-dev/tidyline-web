import { expect, test } from '@playwright/test'

test.beforeEach(async ({ context, page }) => {
  await context.route(/^https:\/\//, (route) => route.abort())
  await page.goto('/board')
  await page.getByRole('button', { name: 'Start as guest' }).click()
  await expect(page.getByRole('heading', { name: 'Board', exact: true })).toBeVisible()
})

test('guest tasks can be edited after an offline reload', async ({ context, page }) => {
  await page.keyboard.press('q')
  const quickAdd = page.getByRole('textbox', { name: 'Quick add task' })
  await quickAdd.fill('Review offline task tomorrow plan today')
  await quickAdd.press('Enter')
  await expect(page.getByRole('button', { name: "Remove Review offline task from today's plan" })).toBeVisible()

  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await navigation.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('Core files saved', { exact: true })).toBeVisible()

  await context.setOffline(true)
  await expect(page.getByText('An offline copy is available.', { exact: false })).toBeVisible()
  const [stylesheet, settingsResponse] = await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('.css')),
    page.reload(),
  ])
  expect(settingsResponse.fromServiceWorker()).toBe(true)
  expect(stylesheet.fromServiceWorker()).toBe(true)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(page.getByText('You appear offline.', { exact: false })).toBeVisible()

  await navigation.getByRole('link', { name: 'Board' }).click()
  await page.getByRole('button', { name: 'Edit Review offline task' }).click()
  const editor = page.locator('.task-edit-form')
  await editor.getByRole('textbox', { name: 'Task name' }).fill('Edited while offline')
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  const boardResponse = await page.reload()
  expect(boardResponse.fromServiceWorker()).toBe(true)
  await expect(page.getByRole('button', { name: "Remove Edited while offline from today's plan" })).toBeVisible()
})

test('a timed draft survives a failed save and clears after a retry', async ({ page }) => {
  await page.keyboard.press('q')
  const quickAdd = page.getByRole('textbox', { name: 'Quick add task' })
  await quickAdd.fill('Review timed task tomorrow 8pm !high plan today remind 1h before')
  await quickAdd.press('Shift+Enter')
  const form = page.getByRole('region', { name: 'Add task' })
  await expect(form.getByLabel('Due time, optional')).toHaveValue('20:00')

  await page.evaluate(() => {
    const originalSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'tidyline:tasks') {
        Storage.prototype.setItem = originalSetItem
        throw new DOMException('Test storage quota', 'QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    }
  })

  await form.getByRole('button', { name: 'Save task' }).click()
  await expect(page.getByText(/Could not save this change in the browser/)).toBeVisible()
  await expect(form.getByRole('textbox', { name: 'Task name' })).toHaveValue('Review timed task')
  await expect(page).toHaveURL(/deadlineTime=20%3A00/)
  await expect(page.getByRole('button', { name: 'Edit Review timed task' })).toHaveCount(0)

  await form.getByRole('button', { name: 'Save task' }).click()
  await expect(page).toHaveURL(/\/board\?add=1$/)
  await expect(form.getByLabel('Due time, optional')).toHaveValue('')
  await expect(page.getByRole('button', { name: "Remove Review timed task from today's plan" })).toBeVisible()
  await expect(page.getByText('Due at 8:00 PM', { exact: true })).toBeVisible()
})
