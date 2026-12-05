import { validateTaskCollection } from './tasksIO.js'

const VERSION = 1

export function accountSyncKey(userId) {
  return `tidyline:account:${userId}:sync-v1`
}

function emptyState() {
  return { version: VERSION, snapshot: [], operations: [], hasSnapshot: false }
}

function validateOperation(operation) {
  if (!operation || typeof operation !== 'object' ||
      typeof operation.id !== 'string' || !operation.id.trim()) {
    throw new Error('The saved sync queue contains an invalid operation')
  }
  if (operation.kind === 'upsert' || operation.kind === 'replace') {
    validateTaskCollection(operation.tasks)
    if (operation.kind === 'upsert' && operation.expectedRevisions !== undefined) {
      const revisions = operation.expectedRevisions
      if (!revisions || typeof revisions !== 'object' || Array.isArray(revisions) ||
          operation.tasks.some((task) =>
            !Number.isInteger(revisions[task.id]) || revisions[task.id] < 0)) {
        throw new Error('The saved sync queue contains invalid task revisions')
      }
    }
  } else if (operation.kind === 'delete') {
    if (!Array.isArray(operation.ids) ||
        !operation.ids.every((id) => typeof id === 'string' && id.length > 0)) {
      throw new Error('The saved sync queue contains invalid task IDs')
    }
    if (operation.expectedRevisions !== undefined) {
      const revisions = operation.expectedRevisions
      if (!revisions || typeof revisions !== 'object' || Array.isArray(revisions) ||
          operation.ids.some((id) =>
            !Number.isInteger(revisions[id]) || revisions[id] < 0)) {
        throw new Error('The saved sync queue contains invalid task revisions')
      }
    }
  } else {
    throw new Error('The saved sync queue contains an unknown operation')
  }
  return operation
}

export function readAccountSyncState(storage, userId) {
  const raw = storage.getItem(accountSyncKey(userId))
  if (raw === null) return emptyState()
  const parsed = JSON.parse(raw)
  if (!parsed || parsed.version !== VERSION || !Array.isArray(parsed.operations)) {
    throw new Error('The saved account task cache has an unsupported format')
  }
  validateTaskCollection(parsed.snapshot)
  parsed.operations.forEach(validateOperation)
  return { ...parsed, hasSnapshot: true }
}

function writeAccountSyncState(storage, userId, state) {
  storage.setItem(accountSyncKey(userId), JSON.stringify({
    version: VERSION,
    snapshot: state.snapshot,
    operations: state.operations,
  }))
}

export function enqueueAccountOperation(storage, userId, snapshot, operation) {
  return enqueueAccountOperations(storage, userId, snapshot, [operation])
}

export function enqueueAccountOperations(storage, userId, snapshot, operations) {
  validateTaskCollection(snapshot)
  operations.forEach(validateOperation)
  const current = readAccountSyncState(storage, userId)
  const next = {
    version: VERSION,
    snapshot,
    operations: [...current.operations, ...operations],
    hasSnapshot: true,
  }
  writeAccountSyncState(storage, userId, next)
  return next
}

function withoutTask(operation, taskId) {
  if (operation.kind === 'replace') return operation
  if (operation.kind === 'upsert') {
    const tasks = operation.tasks.filter((task) => task.id !== taskId)
    if (tasks.length === 0) return null
    const expectedRevisions = Object.fromEntries(
      Object.entries(operation.expectedRevisions ?? {}).filter(([id]) => id !== taskId),
    )
    return { ...operation, tasks, expectedRevisions }
  }
  const ids = operation.ids.filter((id) => id !== taskId)
  if (ids.length === 0) return null
  const expectedRevisions = Object.fromEntries(
    Object.entries(operation.expectedRevisions ?? {}).filter(([id]) => id !== taskId),
  )
  return { ...operation, ids, expectedRevisions }
}

/**
 * Resolve a stale write without losing either device's content. The current
 * server row keeps the original ID. A stale local edit becomes a visibly
 * labelled copy with a fresh ID; a stale delete simply restores the newer
 * server row. Later queued writes for the stale ID are removed because the
 * copy already contains the newest local snapshot.
 */
export function resolveAccountTaskConflict(
  storage,
  userId,
  { operationId, taskId, remoteTask, createConflictCopy },
) {
  const current = readAccountSyncState(storage, userId)
  if (current.operations[0]?.id !== operationId) {
    throw new Error('The saved sync queue changed while a conflict was being resolved')
  }

  // Use the snapshot that supplies the queued operations being removed. An
  // edit can change this snapshot while the conflicting request is in flight.
  const localTask = current.snapshot.find((task) => task.id === taskId)
  const conflictCopy = localTask ? createConflictCopy?.(localTask) : null
  const remaining = current.operations
    .map((operation) => withoutTask(operation, taskId))
    .filter(Boolean)
  const snapshot = current.snapshot.filter((task) => task.id !== taskId)
  if (remoteTask) snapshot.push(remoteTask)

  if (conflictCopy) {
    snapshot.unshift(conflictCopy)
    remaining.unshift({
      id: crypto.randomUUID(),
      kind: 'upsert',
      tasks: [conflictCopy],
      expectedRevisions: { [conflictCopy.id]: 0 },
    })
  }

  const next = { ...current, snapshot, operations: remaining, hasSnapshot: true }
  writeAccountSyncState(storage, userId, next)
  return { ...next, conflictTitle: localTask?.title ?? remoteTask?.title ?? 'Task' }
}

export function acknowledgeAccountOperation(storage, userId, operationId) {
  const current = readAccountSyncState(storage, userId)
  if (current.operations[0]?.id !== operationId) {
    throw new Error('The saved sync queue changed while an operation was in flight')
  }
  const next = { ...current, operations: current.operations.slice(1) }
  writeAccountSyncState(storage, userId, next)
  return next
}

export function cacheAccountSnapshot(storage, userId, snapshot) {
  validateTaskCollection(snapshot)
  const current = readAccountSyncState(storage, userId)
  const next = { ...current, snapshot, hasSnapshot: true }
  writeAccountSyncState(storage, userId, next)
  return next
}

export function cacheCleanAccountSnapshot(storage, userId, snapshot) {
  validateTaskCollection(snapshot)
  const current = readAccountSyncState(storage, userId)
  if (current.operations.length > 0) return null
  const next = { ...current, snapshot, hasSnapshot: true }
  writeAccountSyncState(storage, userId, next)
  return next
}

export function applyAccountOperations(tasks, operations) {
  return operations.reduce((current, operation) => {
    if (operation.kind === 'replace') return operation.tasks
    if (operation.kind === 'delete') {
      const ids = new Set(operation.ids)
      return current.filter((task) => !ids.has(task.id))
    }
    const incoming = new Map(operation.tasks.map((task) => [task.id, task]))
    const existingIds = new Set(current.map((task) => task.id))
    const added = operation.tasks.filter((task) => !existingIds.has(task.id))
    return [...added, ...current.map((task) => incoming.get(task.id) ?? task)]
  }, tasks)
}
