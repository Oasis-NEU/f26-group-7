import { bostonTime } from './dates'
import { NICHES } from './niches'
import { findStop } from './stops'
import { supabase } from './supabase'

// Posting your own event (migration 0014). It waits as "pending" until an
// admin approves it; until then only you can see it.

// The same limits the database enforces (migration 0019).
export const MAX_TITLE = 120
export const MAX_DESCRIPTION = 600
export const MAX_VENUE = 120
export const MAX_ADDRESS = 200

export const EMPTY_POST = {
  title: '',
  niche: '',
  description: '',
  date: '', // "2026-12-10"
  start: '', // "19:00"
  end: '', // optional
  venue: '',
  address: '',
  stop: '',
  walk: '5',
  free: true,
  priceMin: '',
  priceMax: '',
  adultsOnly: false,
}

// A date and time on Boston's clock: "2026-12-10" + "19:00". (The event
// is in Boston, wherever the person posting it is.)
function at(date, time) {
  if (!date || !time) return null
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const moment = bostonTime(year, month, day, hour, minute)
  return Number.isNaN(moment.getTime()) ? null : moment
}

function money(text) {
  if (text === '' || text === null || text === undefined) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : NaN
}

// What's wrong with a post, field by field ({} when nothing is).
export function postProblems(post, now = new Date()) {
  const problems = {}
  const title = post.title.trim()
  if (!title) problems.title = 'Give it a name.'
  else if (title.length > MAX_TITLE)
    problems.title = `At most ${MAX_TITLE} characters.`

  if (!NICHES.includes(post.niche) || post.niche === 'All') {
    problems.niche = 'Pick the niche that fits best.'
  }
  if (post.description.length > MAX_DESCRIPTION) {
    problems.description = `At most ${MAX_DESCRIPTION} characters.`
  }

  const starts = at(post.date, post.start)
  if (!starts) problems.start = 'When does it start?'
  else if (starts <= now) problems.start = 'It has to start in the future.'
  const ends = post.end ? at(post.date, post.end) : null
  if (starts && ends && ends <= starts) {
    problems.end = 'It has to end after it starts (same day).'
  }

  if (!post.venue.trim()) problems.venue = 'Where is it?'
  else if (post.venue.trim().length > MAX_VENUE) {
    problems.venue = `At most ${MAX_VENUE} characters.`
  }
  if (post.address.trim().length > MAX_ADDRESS) {
    problems.address = `At most ${MAX_ADDRESS} characters.`
  }
  if (!findStop(post.stop)) problems.stop = 'Pick the nearest stop.'
  const walk = Number(post.walk)
  if (!Number.isInteger(walk) || walk < 1 || walk > 30) {
    problems.walk = 'Between 1 and 30 minutes.'
  }

  if (!post.free) {
    const low = money(post.priceMin)
    const high = money(post.priceMax)
    if (low === null || Number.isNaN(low) || low < 0) {
      problems.price = 'Enter the price in dollars.'
    } else if (Number.isNaN(high) || (high !== null && high < low)) {
      problems.price = 'The top price can’t be below the lowest.'
    }
  }
  return problems
}

// The database row for a post (once postProblems finds nothing). It's
// pinned at its nearest stop.
export function toEventRow(post, userId) {
  const stop = findStop(post.stop)
  const starts = at(post.date, post.start)
  const ends = post.end ? at(post.date, post.end) : null
  const low = post.free ? 0 : money(post.priceMin)
  const high = post.free ? 0 : (money(post.priceMax) ?? low)
  return {
    title: post.title.trim(),
    niche: post.niche,
    description: post.description.trim() || null,
    venue: post.venue.trim(),
    address: post.address.trim() || null,
    stop: stop.name,
    line: stop.line,
    neighborhood: stop.area,
    walk_minutes: Number(post.walk),
    lat: stop.lat,
    lng: stop.lng,
    start_at: starts.toISOString(),
    ends_at: ends ? ends.toISOString() : null,
    price_min: low,
    price_max: high,
    is_free: high === 0,
    adults_only: post.adultsOnly,
    status: 'pending',
    source: 'user',
    submitted_by: userId,
  }
}

// Posts it; resolves with the new event's id.
export async function postEvent(post, userId) {
  const { data, error } = await supabase
    .from('events')
    .insert(toEventRow(post, userId))
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

// The events you've posted, newest first: { id, title, status, start }.
export async function fetchMyPosts(userId) {
  const { data, error } = await supabase
    .from('events')
    .select('id,title,status,start_at')
    .eq('submitted_by', userId)
    .order('start_at', { ascending: false })
  if (error) throw error
  return data.map((row) => ({
    id: row.id,
    title: row.title,
    status: row.status,
    start: new Date(row.start_at),
  }))
}

// "Waiting for approval", "Published" or "Not approved".
export function postStatus(status) {
  if (status === 'published') return 'Published'
  if (status === 'rejected') return 'Not approved'
  return 'Waiting for approval'
}
