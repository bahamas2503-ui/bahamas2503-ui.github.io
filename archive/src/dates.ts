import type { Entry } from './types'

export function activityLabel(type: Entry['type']) {
  switch (type) {
    case 'book': return 'Дата прочтения'
    case 'film':
    case 'series': return 'Дата просмотра'
    case 'play': return 'Дата посещения'
    case 'other': return 'Дата события'
  }
}

// Only "today" depends on the device's time zone. A diary day is a civil date.
export function dateKey(date: Date) {
  const part = (n: number) => String(n).padStart(2, '0')
  return [date.getFullYear(), part(date.getMonth() + 1), part(date.getDate())].join('-')
}

export function today() { return dateKey(new Date()) }

export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const dayFormat = new Intl.DateTimeFormat('ru-RU', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
})

export function formatDay(day: string) {
  return dayFormat.format(new Date(day + 'T00:00:00Z'))
}
