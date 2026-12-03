import { supabase } from './supabase'

// Reporting an event, a person or a message (migration 0015). Only the
// person who reported and admins can see a report; the person reported
// never does.

export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'misleading', label: 'Wrong or misleading' },
  { value: 'unsafe', label: 'Not safe' },
  { value: 'other', label: 'Something else' },
]

export const MAX_DETAILS = 500

// The label for a reason: "Wrong or misleading".
export function reasonLabel(reason) {
  return REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason
}

const TARGET_COLUMN = {
  event: 'event_id',
  person: 'person_id',
  message: 'message_id',
}

// The row for a report of `kind` ('event', 'person' or 'message') about
// the thing with id `targetId`.
export function toReportRow({ kind, targetId, reason, details }, myId) {
  return {
    reporter_id: myId,
    kind,
    [TARGET_COLUMN[kind]]: targetId,
    reason,
    details: details.trim() || null,
  }
}

export async function sendReport(report, myId) {
  const { error } = await supabase
    .from('reports')
    .insert(toReportRow(report, myId))
  if (error) throw error
}
