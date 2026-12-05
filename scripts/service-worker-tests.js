import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const listeners = new Map()
const stores = new Map()
const shownNotifications = []
const openedWindows = []
const windowClients = []
let offline = false
let networkStatus = 200

function cacheFor(name) {
  if (!stores.has(name)) stores.set(name, new Map())
  const entries = stores.get(name)
  const key = (request) => {
    if (typeof request === 'string') return request
    const url = new URL(request.url)
    return url.pathname + url.search
  }
  return {
    addAll: async (urls) => {
      for (const url of urls) {
        const headers = url.startsWith('/assets/') ? { Vary: 'Origin' } : undefined
        entries.set(url, new Response(`cached:${url}`, { headers }))
      }
    },
    match: async (request) => {
      const response = entries.get(key(request))
      // Precache requests for these assets have no Origin header.
      if (response?.headers.get('vary') === 'Origin' && request.headers?.origin) return null
      return response?.clone() ?? null
    },
    put: async (request, response) => { entries.set(key(request), response.clone()) },
  }
}

const context = {
  self: {
    location: { origin: 'http://localhost' },
    addEventListener: (name, handler) => listeners.set(name, handler),
    skipWaiting: async () => {},
    registration: {
      showNotification: async (title, options) => shownNotifications.push({ title, options }),
    },
    clients: {
      claim: async () => {},
      matchAll: async () => windowClients,
      openWindow: async (url) => { openedWindows.push(url) },
    },
  },
  caches: {
    open: async (name) => cacheFor(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  },
  fetch: async (request) => {
    if (offline) throw new Error('network unavailable')
    return new Response(`network:${request.url}`, { status: networkStatus })
  },
  Response,
  URL,
}

vm.runInNewContext(await readFile('dist/sw.js', 'utf8'), context)
assert.equal(listeners.has('install'), true)
assert.equal(listeners.has('fetch'), true)
assert.equal(listeners.has('push'), true)

let installWork
listeners.get('install')({ waitUntil: (promise) => { installWork = promise } })
await installWork
const cacheName = [...stores.keys()][0]
const entries = stores.get(cacheName)
assert.equal(entries.has('/'), true)
assert.equal([...entries.keys()].some((url) => url.endsWith('.js')), true)
assert.equal([...entries.keys()].some((url) => url.endsWith('.css')), true)

let statusWork
let statusMessage
listeners.get('message')({
  data: { type: 'tidyline:offline-status' },
  ports: [{ postMessage: (message) => { statusMessage = message } }],
  waitUntil: (promise) => { statusWork = promise },
})
await statusWork
assert.equal(statusMessage.ready, true)

offline = true
async function fetchThroughWorker(path, mode = 'navigate', headers = {}) {
  let responsePromise
  listeners.get('fetch')({
    request: { method: 'GET', mode, url: `http://localhost${path}`, headers },
    respondWith: (promise) => { responsePromise = promise },
  })
  return responsePromise ? await responsePromise : null
}

const route = await fetchThroughWorker('/board')
assert.equal(await route.text(), 'cached:/')

offline = false
networkStatus = 503
const unavailableRoute = await fetchThroughWorker('/settings')
assert.equal(await unavailableRoute.text(), 'cached:/')

offline = true
networkStatus = 200
for (const assetPath of [...entries.keys()].filter((url) => url.startsWith('/assets/'))) {
  const headers = { origin: 'http://localhost' }
  const asset = await fetchThroughWorker(assetPath, 'cors', headers)
  assert.equal(await asset.text(), `cached:${assetPath}`)
  await assert.rejects(fetchThroughWorker(`${assetPath}?modified=1`, 'cors', headers), /network unavailable/)
}
assert.equal(await fetchThroughWorker('/api/tasks', 'same-origin'), null)

let pushWork
listeners.get('push')({
  data: { json: () => ({
    title: 'Submit report', body: 'Due today', taskId: 'task-1',
    reminderId: 'rel:60', url: '/board?expand=task-1',
  }) },
  waitUntil: (promise) => { pushWork = promise },
})
await pushWork
assert.equal(shownNotifications.length, 1)
assert.equal(shownNotifications[0].title, 'Submit report')
assert.equal(shownNotifications[0].options.data.url, '/board?expand=task-1')

async function clickNotification(action, data = shownNotifications[0].options.data) {
  let clickWork
  listeners.get('notificationclick')({
    action,
    notification: { data, close: () => {} },
    waitUntil: (promise) => { clickWork = promise },
  })
  await clickWork
}

await clickNotification('')
assert.deepEqual(openedWindows, ['http://localhost/board?expand=task-1'])

const actions = []
const navigations = []
const focused = []
function windowClient(name, isFocused) {
  const client = {
    focused: isFocused,
    postMessage: (message) => actions.push([name, message.action, message.taskId, message.reminderId]),
    navigate: async (url) => {
      navigations.push([name, url])
      return client
    },
    focus: async () => { focused.push(name) },
  }
  return client
}

windowClients.push(windowClient('other', false), windowClient('active', true))
await clickNotification('complete')
await clickNotification('snooze')
assert.deepEqual(actions, [
  ['active', 'complete', 'task-1', 'rel:60'],
  ['active', 'snooze', 'task-1', 'rel:60'],
])
assert.deepEqual(navigations, [])
await clickNotification('')
await clickNotification('', { url: '/\\example.invalid' })
assert.deepEqual(navigations, [
  ['active', 'http://localhost/board?expand=task-1'],
  ['active', 'http://localhost/board'],
])
assert.deepEqual(focused, ['active', 'active'])
windowClients[1].navigate = async () => { throw new Error('Window closed') }
await clickNotification('')
assert.equal(openedWindows.at(-1), 'http://localhost/board?expand=task-1')
assert.equal(openedWindows.length, 2)

console.log('ok    Production worker restores cached routes and handles background reminders')
