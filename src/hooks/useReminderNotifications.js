import { useEffect, useRef } from 'react'
import { getNotificationPermission, notifyReminder } from '../utils/notifications'
import { formatDeadline } from '../utils/dates'
import { reminderInstances } from '../utils/reminders'

const CHECK_INTERVAL_MS = 15000
export const SNOOZE_MINUTES = 10

function notificationKey(taskId, reminderId) {
  return JSON.stringify([taskId, reminderId])
}

export function useReminderNotifications(tasks, { onComplete, enabled = true } = {}) {
  const snoozedRef = useRef(new Map())
  const tasksRef = useRef(tasks)

  // Kept in sync via an effect so the checker always sees the latest tasks
  // without the interval needing to restart on every task change.
  useEffect(() => {
    tasksRef.current = tasks
  }, [tasks])

  // Notification action buttons are handled by the worker, which forwards the
  // click here because task state lives in localStorage, not in the worker.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return undefined
    }

    function handleMessage(event) {
      const data = event.data

      if (!data || data.source !== 'tidyline-notification') {
        return
      }

      if (data.action === 'complete' && data.taskId) {
        onComplete?.(data.taskId)
      }

      if (data.action === 'snooze' && data.taskId && data.reminderId) {
        snoozedRef.current.set(notificationKey(data.taskId, data.reminderId), {
          taskId: data.taskId,
          reminderId: data.reminderId,
          dueAt: Date.now() + SNOOZE_MINUTES * 60000,
        })
      }
    }

    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage)
  }, [onComplete])

  useEffect(() => {
    if (!enabled) return undefined
    let lastCheckedAt = Date.now()

    function checkReminders() {
      const now = Date.now()
      if (now <= lastCheckedAt) return
      const windowStart = lastCheckedAt
      lastCheckedAt = now
      if (getNotificationPermission() !== 'granted') return

      tasksRef.current.forEach((task) => {
        if (task.done || task.archived || !task.deadline) {
          return
        }

        task.reminders.forEach((reminder) => {
          if (snoozedRef.current.has(notificationKey(task.id, reminder.id))) return

          reminderInstances(task, reminder, windowStart, now).forEach((instance) => {
            if (instance.at <= windowStart || instance.at > now) return
            notifyReminder({
              title: task.title,
              body: `Deadline: ${formatDeadline(task.deadline, task.deadlineTime)}`,
              taskId: task.id,
              reminderId: reminder.id,
            })
          })
        })
      })

      // Fire any snoozes whose time has come.
      snoozedRef.current.forEach(({ dueAt, taskId, reminderId }, key) => {
        if (now < dueAt) return
        snoozedRef.current.delete(key)
        const task = tasksRef.current.find((entry) => entry.id === taskId)
        if (!task || task.done || task.archived || !task.deadline ||
            !task.reminders.some((reminder) => reminder.id === reminderId)) return
        notifyReminder({
          title: task.title,
          body: `Snoozed reminder — deadline ${formatDeadline(task.deadline, task.deadlineTime)}`,
          taskId,
          reminderId,
        })
      })
    }

    const id = setInterval(checkReminders, CHECK_INTERVAL_MS)
    return () => clearInterval(id)
  }, [enabled])
}
