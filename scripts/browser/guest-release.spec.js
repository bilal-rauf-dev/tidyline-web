import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ context }) => {
  await context.route(/^https:\/\//, (route) => route.abort())
})

async function startGuest(page) {
  await page.goto('/board')
  await page.getByRole('button', { name: 'Start as guest' }).click()
}

async function quickAdd(page, text) {
  await page.keyboard.press('q')
  const input = page.getByRole('textbox', { name: 'Quick add task' })
  await input.fill(text)
  await input.press('Enter')
}

test('workspace shortcuts keep one dialog open and Escape restores focus', async ({ page }) => {
  await startGuest(page)
  const opener = page.getByRole('button', { name: /Open command palette/ })
  await opener.press('Enter')
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true })
  const search = palette.getByRole('textbox', { name: 'Command search' })
  await expect(search).toBeFocused()

  await page.keyboard.press('Shift+Tab')
  await expect(palette.getByRole('button').last()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
  await expect(opener).toBeFocused()

  await opener.press('q')
  const quickAddDialog = page.getByRole('dialog', { name: 'Quick Add Task' })
  const input = quickAddDialog.getByRole('textbox', { name: 'Quick add task' })
  await expect(input).toBeFocused()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(input).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(quickAddDialog).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('import rejects malformed data and replaces tasks only after confirmation', async ({ page }) => {
  await startGuest(page)
  await quickAdd(page, 'Original workspace task tomorrow')
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await navigation.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Your data/ }).click()

  const imported = { id: 'test-import', title: 'Imported workspace task', deadline: '2099-01-01' }
  const importInput = page.locator('input[type=file]')
  const setImport = (task) => importInput.setInputFiles({
    name: 'tasks.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([task])),
  })
  const review = page.getByRole('region', { name: 'Review task import' })

  await setImport({ ...imported, reminders: [null] })
  await expect(page.getByText(/invalid reminder/i)).toBeVisible()
  await expect(review).toHaveCount(0)
  await setImport(imported)
  await expect(review).toContainText('replace 1 existing task')
  await review.getByRole('button', { name: 'Cancel', exact: true }).click()
  await navigation.getByRole('link', { name: 'Board' }).click()
  await expect(page.getByRole('button', { name: 'Edit Original workspace task' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit Imported workspace task' })).toHaveCount(0)

  await navigation.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Your data/ }).click()
  await setImport(imported)
  await review.getByRole('button', { name: 'Replace tasks' }).click()
  await navigation.getByRole('link', { name: 'Board' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Edit Imported workspace task' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit Original workspace task' })).toHaveCount(0)
})

test('task recovery downloads the unchanged unreadable snapshot', async ({ page }) => {
  const original = '{"incomplete":'
  await page.addInitScript((raw) => {
    if (sessionStorage.getItem('test:seeded-recovery')) return
    localStorage.setItem('tidyline:tasks', raw)
    sessionStorage.setItem('test:seeded-recovery', 'yes')
  }, original)
  await page.goto('/board')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Your saved tasks need attention.' })).toBeVisible()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download original data' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('tidyline-unreadable-tasks.json')
  expect(await readFile(await download.path(), 'utf8')).toBe(original)
})

test('a keyboard user can schedule and adjust a task without dragging', async ({ page }) => {
  await startGuest(page)
  await quickAdd(page, 'Keyboard planning task tomorrow for 30m')
  await page.keyboard.press('Control+k')
  const commands = page.getByRole('textbox', { name: 'Command search' })
  await commands.pressSequentially('Go to Day planner')
  await commands.press('Enter')
  await expect(page.getByRole('heading', { name: 'Day planner' })).toBeVisible()

  const start = page.getByLabel('Start time for Keyboard planning task')
  const schedule = page.getByRole('button', { name: 'Schedule', exact: true })
  await start.focus()
  // Native time inputs can have separate Tab stops for hours, minutes, and AM/PM.
  for (let tabs = 0; tabs < 5 && !await schedule.evaluate((button) => button === document.activeElement); tabs++) {
    await page.keyboard.press('Tab')
  }
  await expect(schedule).toBeFocused()
  await page.keyboard.press('Enter')
  const scheduled = page.getByRole('region', { name: 'Adjust scheduled tasks' })
  const minutes = scheduled.getByLabel('Minutes')
  await expect(minutes).toHaveValue('30')
  await minutes.press('ArrowUp')
  await expect(minutes).toHaveValue('45')
  await page.keyboard.press('Tab')
  await expect(scheduled.getByRole('button', { name: 'Save', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(scheduled.getByRole('button', { name: 'Save', exact: true })).toBeFocused()
  await page.reload()
  await expect(minutes).toHaveValue('45')
})

test.describe('narrow touch viewport', () => {
  test.use({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, timezoneId: 'UTC' })

  test('all seven routes fit the viewport in light and dark themes', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await startGuest(page)
    const nav = page.getByRole('navigation', { name: 'Main navigation' })
    await page.getByRole('button', { name: 'Open navigation' }).tap()
    await nav.getByRole('link', { name: 'Settings' }).tap()

    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark' }).tap()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      for (const label of ['Home', 'Board', 'Calendar', 'Day planner', 'Someday / Maybe', 'Analytics', 'Settings']) {
        await page.getByRole('button', { name: 'Open navigation' }).tap()
        await nav.getByRole('link', { name: label, exact: true }).tap()
        const content = label === 'Home'
          ? page.getByRole('region', { name: 'Home dashboard' })
          : page.getByRole('heading', { name: label, exact: true })
        await expect(content).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${theme} ${label}`).toBeLessThanOrEqual(320)
      }
    }
  })

  test('planner and calendar controls work without dragging', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-05T12:00:00Z'))
    await startGuest(page)
    await quickAdd(page, 'Touch planning task tomorrow for 30m')
    const nav = page.getByRole('navigation', { name: 'Main navigation' })

    await page.getByRole('button', { name: 'Open navigation' }).tap()
    await nav.getByRole('link', { name: 'Day planner' }).tap()
    await page.getByRole('button', { name: 'Schedule', exact: true }).tap()
    const scheduled = page.getByRole('region', { name: 'Adjust scheduled tasks' })
    await expect(scheduled.getByLabel('Start time')).toHaveValue('09:00')
    await scheduled.getByLabel('Minutes').fill('45')
    await scheduled.getByRole('button', { name: 'Save', exact: true }).tap()
    await page.reload()
    await expect(scheduled.getByLabel('Minutes')).toHaveValue('45')
    await scheduled.getByRole('button', { name: 'Remove', exact: true }).tap()
    await expect(page.getByRole('button', { name: 'Schedule', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

    await page.getByRole('button', { name: 'Open navigation' }).tap()
    await nav.getByRole('link', { name: 'Calendar' }).tap()
    const sourceDay = page.getByRole('button', { name: 'Dec 6, 2026, Touch planning task', exact: true })
    await sourceDay.tap()
    await expect(sourceDay).toHaveAttribute('aria-pressed', 'true')
    const move = page.getByRole('region', { name: 'Tasks due Dec 6, 2026' })
    await move.getByLabel('Move to').fill('2026-12-07')
    await move.getByRole('button', { name: 'Move task' }).tap()
    await page.reload()
    const destination = page.getByRole('button', { name: 'Dec 7, 2026, Touch planning task', exact: true })
    await destination.tap()
    await expect(destination).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: 'Tasks due Dec 7, 2026' })).toContainText('Touch planning task')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })
})
