import { expect, test } from '@playwright/test'

test.use({ timezoneId: 'UTC' })

async function startGuestWithNotifications(page, context, requestedPermission) {
  await context.route(/^https:\/\//, (route) => route.abort())
  await page.clock.install({ time: new Date('2026-12-05T18:58:00Z') })
  await page.addInitScript((permission) => {
    let currentPermission = 'default'
    Object.defineProperty(Notification, 'permission', { get: () => currentPermission })
    Notification.requestPermission = async () => {
      currentPermission = permission
      return permission
    }
    window.testNotifications = []
    ServiceWorkerRegistration.prototype.showNotification = async (title, options) => {
      window.testNotifications.push({ title, ...options })
    }
    localStorage.setItem('tidyline:notificationSound', 'off')
  }, requestedPermission)

  await page.goto('/board')
  await page.getByRole('button', { name: 'Start as guest' }).click()
  await page.keyboard.press('q')
  const quickAdd = page.getByRole('textbox', { name: 'Quick add task' })
  await quickAdd.fill('Timed reminder today 8pm remind 1h before')
  await quickAdd.press('Enter')
  await expect(page.getByRole('button', { name: 'Edit Timed reminder' })).toBeVisible()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page.getByText('Core files saved', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Allow notifications' }).click()
}

test('an upcoming relative reminder fires at the explicit due time offset and snoozes once', async ({ page, context }) => {
  await startGuestWithNotifications(page, context, 'granted')
  await expect(page.getByText('Allowed', { exact: true })).toBeVisible()
  const deliveries = () => page.evaluate(() => window.testNotifications)

  await page.clock.fastForward(60_000)
  expect(await deliveries()).toHaveLength(0)
  await page.clock.fastForward(75_000)
  await expect.poll(deliveries).toMatchObject([{
    title: 'Timed reminder',
    body: 'Deadline: Dec 5, 2026 at 8:00 PM',
    data: { reminderId: 'rel:60' },
  }])

  const [{ data }] = await deliveries()
  await page.evaluate((notification) => {
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {
      data: { source: 'tidyline-notification', action: 'snooze', ...notification },
    }))
  }, data)
  await page.clock.fastForward(9 * 60_000)
  expect(await deliveries()).toHaveLength(1)
  await page.clock.fastForward(75_000)
  await expect.poll(deliveries).toMatchObject([
    { data },
    { body: 'Snoozed reminder — deadline Dec 5, 2026 at 8:00 PM', data },
  ])
  await page.clock.fastForward(30_000)
  expect(await deliveries()).toHaveLength(2)
})

test('a denied permission leaves the reminder scheduled without displaying a notification', async ({ page, context }) => {
  await startGuestWithNotifications(page, context, 'denied')
  await expect(page.getByText('Blocked in browser settings', { exact: true })).toBeVisible()
  await page.clock.fastForward(135_000)
  expect(await page.evaluate(() => window.testNotifications)).toHaveLength(0)
  await page.getByRole('link', { name: 'Board', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit Timed reminder' })).toBeVisible()
})

test('a page notification opens its task if worker display fails', async ({ page, context }) => {
  await startGuestWithNotifications(page, context, 'granted')
  await page.evaluate(() => {
    ServiceWorkerRegistration.prototype.showNotification = async () => {
      throw new Error('Test worker display failure')
    }
    window.Notification = class {
      static permission = 'granted'

      constructor() {
        window.testFallbackNotification = this
      }

      close() {}
    }
  })
  await page.clock.fastForward(135_000)
  await expect.poll(() => page.evaluate(() => typeof window.testFallbackNotification?.onclick)).toBe('function')
  await page.evaluate(() => window.testFallbackNotification.onclick())
  await expect(page).toHaveURL(/\/board\?expand=/)
  await expect(page.getByRole('dialog', { name: 'Timed reminder' })).toBeVisible()
})
