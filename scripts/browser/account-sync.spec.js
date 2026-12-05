import { expect, test } from '@playwright/test'

const accountId = '11111111-1111-4111-8111-111111111111'
const taskId = '22222222-2222-4222-8222-222222222222'
const accountApi = 'https://account-test.invalid/**'

function createTaskApi(beforeUpdate) {
  const saved = new Map([[taskId, {
    id: taskId,
    user_id: accountId,
    title: 'Shared task',
    deadline: '2099-01-01',
    created_at: '2026-01-01T00:00:00Z',
    revision: 1,
  }]])

  async function serveTasks(request, url) {
    const id = url.searchParams.get('id')?.slice(3)
    if (request.method() === 'GET') return id ? [saved.get(id)].filter(Boolean) : [...saved.values()]

    const row = request.postDataJSON()
    if (request.method() === 'POST') {
      saved.set(row.id, row)
      return row
    }

    expect(request.method()).toBe('PATCH')
    await beforeUpdate?.(row)
    if (url.searchParams.get('revision') !== `eq.${saved.get(id)?.revision}`) return []
    saved.set(id, row)
    return [row]
  }

  return { saved, serveTasks }
}

async function useTestAccount(context, serveTasks) {
  await context.addInitScript((id) => {
    if (localStorage.getItem('sb-account-test-auth-token')) return
    localStorage.setItem('sb-account-test-auth-token', JSON.stringify({
      access_token: 'test-session',
      refresh_token: 'test-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id, email: 'test@example.invalid', user_metadata: { full_name: 'Test account' } },
    }))
  }, accountId)

  await context.route(/^https:\/\//, (route) => route.abort())
  await context.route(accountApi, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, PATCH, POST, OPTIONS',
    }

    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.pathname === '/rest/v1/user_settings') {
      return route.fulfill({ json: [{ user_id: accountId }], headers })
    }
    if (url.pathname === '/rest/v1/tasks') {
      return route.fulfill({ json: await serveTasks(request, url), headers })
    }
    return route.fulfill({ status: 501, headers })
  })
}

async function renameTask(page, from, to) {
  await page.getByRole('button', { name: `Edit ${from}`, exact: true }).click()
  const editor = page.locator('.task-edit-form')
  await editor.getByRole('textbox', { name: 'Task name' }).fill(to)
  await editor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: `Edit ${to}`, exact: true })).toBeVisible()
}

test('a conflict copy preserves the edit queued while sync is in flight', async ({ browser, context, page, baseURL }) => {
  let releaseFirstEdit
  const waitForRemoteEdit = new Promise((resolve) => { releaseFirstEdit = resolve })
  const { saved, serveTasks } = createTaskApi(async (row) => {
    if (row.title === 'First local edit') await waitForRemoteEdit
  })

  const secondDevice = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  try {
    await useTestAccount(context, serveTasks)
    await useTestAccount(secondDevice, serveTasks)
    const otherPage = await secondDevice.newPage()
    await Promise.all([page.goto('/board'), otherPage.goto('/board')])

    const firstWrite = page.waitForRequest((request) =>
      new URL(request.url()).pathname === '/rest/v1/tasks' && request.method() === 'PATCH')
    await renameTask(page, 'Shared task', 'First local edit')
    await firstWrite

    await renameTask(page, 'First local edit', 'Latest local edit')
    await renameTask(otherPage, 'Shared task', 'Newer account edit')
    await expect.poll(() => saved.get(taskId).title).toBe('Newer account edit')
    releaseFirstEdit()

    await expect(page.getByText('1 conflicting change was found.', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit Latest local edit (conflict copy)', exact: true })).toBeVisible()
    await expect.poll(() => [...saved.values()].map(({ title }) => title).sort())
      .toEqual(['Latest local edit (conflict copy)', 'Newer account edit'])

    await otherPage.reload()
    await expect(otherPage.getByRole('button', { name: 'Edit Latest local edit (conflict copy)', exact: true })).toBeVisible()
    await expect(otherPage.getByRole('button', { name: 'Edit Newer account edit', exact: true })).toBeVisible()
  } finally {
    releaseFirstEdit()
    await secondDevice.close()
  }
})

test('a queued account edit survives reload and can be retried', async ({ context, page }) => {
  const { saved, serveTasks } = createTaskApi()
  await useTestAccount(context, serveTasks)
  await page.goto('/board')
  await expect(page.getByRole('button', { name: 'Edit Shared task' })).toBeVisible()

  const blockBackend = (route) => route.abort('internetdisconnected')
  await context.route(accountApi, blockBackend)
  await renameTask(page, 'Shared task', 'Edited while sync was unavailable')
  await expect(page.getByText('Account sync is paused.', { exact: false })).toBeVisible()
  expect(saved.get(taskId).title).toBe('Shared task')

  await page.reload()
  // The SDK retries account reads before the app falls back to the local copy.
  await expect(page.getByRole('button', { name: 'Edit Edited while sync was unavailable' }))
    .toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('1 change saved in this browser.', { exact: false })).toBeVisible()
  await expect(page.getByText('Account sync is paused.', { exact: false })).toBeVisible()

  await context.unroute(accountApi, blockBackend)
  await page.getByRole('button', { name: 'Retry sync' }).click()
  await expect.poll(() => saved.get(taskId)).toMatchObject({
    title: 'Edited while sync was unavailable',
    revision: 2,
  })
  await expect(page.getByRole('button', { name: 'Retry sync' })).toHaveCount(0)
})
