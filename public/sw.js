/*
 * Notification actions are forwarded to an open page, which owns task state.
 * Production builds also precache the app shell and assets for offline reload.
 */

const CACHE_ENABLED = false /* BUILD_CACHE_ENABLED */
const CACHE_NAME = 'tidyline-shell-dev' /* BUILD_CACHE_NAME */
const PRECACHE_URLS = [] /* BUILD_PRECACHE */

self.addEventListener('install', (event) => {
  if (!CACHE_ENABLED) {
    self.skipWaiting()
    return
  }
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (CACHE_ENABLED) {
      const names = await caches.keys()
      await Promise.all(names
        .filter((name) => name.startsWith('tidyline-shell-') && name !== CACHE_NAME)
        .map((name) => caches.delete(name)))
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  if (!CACHE_ENABLED || event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)
      const cachedShell = await cache.match('/')

      try {
        const response = await fetch(event.request)
        return response.ok ? response : cachedShell || response
      } catch {
        return cachedShell || Response.error()
      }
    })())
    return
  }

  const staticAsset = url.pathname.startsWith('/assets/') ||
    ['/manifest.webmanifest', '/logo.svg', '/logo.png', '/icons.svg', '/future_banner.png'].includes(url.pathname)
  if (!staticAsset) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    // Look up fingerprinted build files the same way they were precached.
    // Their script and stylesheet requests can carry an Origin header that
    // the install request did not, which matters when the server varies on it.
    const precachedAsset = !url.search && url.pathname.startsWith('/assets/') &&
      PRECACHE_URLS.includes(url.pathname)
    const cached = await cache.match(precachedAsset ? url.pathname : event.request)
    if (cached) return cached
    const response = await fetch(event.request)
    if (response.ok) await cache.put(event.request, response.clone())
    return response
  })())
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'tidyline:offline-status' || !event.ports?.[0]) return
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    const entries = await Promise.all(PRECACHE_URLS.map((url) => cache.match(url)))
    event.ports[0].postMessage({ ready: CACHE_ENABLED && entries.every(Boolean) })
  })())
})

function reminderPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/board'
  try {
    const url = new URL(value, self.location.origin)
    if (url.origin === self.location.origin) return `${url.pathname}${url.search}${url.hash}`
  } catch { /* Use the Board for an invalid notification URL. */ }
  return '/board'
}

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {}
    try {
      payload = event.data?.json() ?? {}
    } catch {
      payload = { body: event.data?.text() ?? '' }
    }

    const taskId = typeof payload.taskId === 'string' ? payload.taskId : null
    const reminderId = typeof payload.reminderId === 'string' ? payload.reminderId : 'background'
    const url = reminderPath(payload.url)

    await self.registration.showNotification(payload.title || 'TidyLine reminder', {
      body: payload.body || 'A task reminder is due.',
      tag: taskId ? `${taskId}:${reminderId}` : `tidyline:${reminderId}`,
      icon: '/logo.png',
      timestamp: Date.parse(payload.scheduledFor) || undefined,
      data: { taskId, reminderId, url },
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  const { action } = event
  const data = event.notification.data || {}

  event.notification.close()

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      const client = clientList.find((entry) => entry.focused) ?? clientList[0]
      const targetUrl = new URL(reminderPath(data.url), self.location.origin).href

      if (client && data.taskId && (action === 'complete' || action === 'snooze')) {
        client.postMessage({
          source: 'tidyline-notification',
          action,
          taskId: data.taskId,
          reminderId: data.reminderId,
        })
        return
      }

      let openedClient
      try {
        openedClient = await client?.navigate?.(targetUrl)
      } catch { /* The selected window may have closed during navigation. */ }
      if (openedClient) {
        await openedClient.focus()
      } else {
        await self.clients.openWindow?.(targetUrl)
      }
    })(),
  )
})
