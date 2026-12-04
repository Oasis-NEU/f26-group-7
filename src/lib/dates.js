// Small helpers for showing dates and times the way Espial writes them.
//
// Everything is on Boston's clock, wherever the visitor is: "Tonight",
// "this weekend" and "8 PM" mean Boston's, since that's where the events
// are. (A student home in California for break still sees 8 PM for an
// 8 PM show.)

export const BOSTON = 'America/New_York'

const PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: BOSTON,
  hourCycle: 'h23',
  weekday: 'short',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
})
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

// What Boston's clock and calendar say at this moment:
// { year, month (1-12), day, hour (0-23), minute, weekday (0 Sunday) }
export function bostonParts(date) {
  const parts = {}
  for (const { type, value } of PARTS.formatToParts(date)) parts[type] = value
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    weekday: WEEKDAYS[parts.weekday],
  }
}

// The moment Boston's clock shows this date and time. Months count from
// 1; a day past the month's end rolls into the next month, as with Date.
export function bostonTime(year, month, day, hour = 0, minute = 0) {
  const wanted = Date.UTC(year, month - 1, day, hour, minute)
  // Boston is 4 or 5 hours behind UTC, depending on daylight saving: guess
  // 5, see what Boston's clock says then, and correct (twice covers the
  // days the clocks change).
  let guess = wanted + 5 * 3_600_000
  for (let i = 0; i < 2; i++) {
    const shown = bostonParts(new Date(guess))
    guess +=
      wanted -
      Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute)
  }
  return new Date(guess)
}

// Midnight at the start of the Boston day this moment is in.
export function startOfDay(date) {
  const { year, month, day } = bostonParts(date)
  return bostonTime(year, month, day)
}

// The same Boston clock time, `days` later (or earlier).
export function addDays(date, days) {
  const { year, month, day, hour, minute } = bostonParts(date)
  return bostonTime(year, month, day + days, hour, minute)
}

// "2026-11-20": the Boston day a moment is in, for comparing and as a key.
export function dayKey(date) {
  const { year, month, day } = bostonParts(date)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// The hour on Boston's clock (0-23), for "Tonight" (5 PM on).
export function bostonHour(date) {
  return bostonParts(date).hour
}

// A date `days` from today at a set time, on Boston's clock.
// daysFromNow(0, 0) is midnight at the start of today.
export function daysFromNow(days, hour, minute = 0) {
  const { year, month, day } = bostonParts(new Date())
  return bostonTime(year, month, day + days, hour, minute)
}

export function isSameDay(a, b) {
  return dayKey(a) === dayKey(b)
}

// "Today", "Tomorrow", or the weekday: "Friday"
export function dayLabel(date) {
  const today = new Date()
  const tomorrow = daysFromNow(1, 0)
  if (isSameDay(date, today)) return 'Today'
  if (isSameDay(date, tomorrow)) return 'Tomorrow'
  return date.toLocaleDateString('en-US', { weekday: 'long', timeZone: BOSTON })
}

// "Oct 7"
export function shortDate(date) {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: BOSTON,
  })
}

// "Sat, Oct 10"
export function longDate(date) {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: BOSTON,
  })
}

// "8 PM" or "7:30 PM"
export function formatTime(date) {
  const time = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: BOSTON,
  })
  return time.replace(':00', '')
}

// "Sat, Nov 14, 5–7 PM", "Sat, Nov 14, 11 PM–1 AM", or just
// "Sat, Nov 14, 7 PM" when the end isn't known.
export function timeRange(start, end) {
  const day = longDate(start)
  const from = formatTime(start)
  if (!end) return `${day}, ${from}`

  const to = formatTime(end)
  // Say PM once when both times share it: "5–7 PM", not "5 PM–7 PM".
  const samePeriod = from.slice(-2) === to.slice(-2) && isSameDay(start, end)
  return `${day}, ${samePeriod ? from.slice(0, -3) : from}–${to}`
}

// Turns a list of events into one group per day:
// [{ date, events: [...] }, ...]
export function groupByDay(events) {
  const groups = []
  for (const event of events) {
    const last = groups[groups.length - 1]
    if (last && isSameDay(last.date, event.start)) {
      last.events.push(event)
    } else {
      groups.push({ date: event.start, events: [event] })
    }
  }
  return groups
}
