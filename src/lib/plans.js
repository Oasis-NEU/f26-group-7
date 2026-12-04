import { supabase } from './supabase'
import { afterDrop } from './realtime'

// Plans (a chat about one event, where everyone answers In, Maybe or Out)
// and polls in group and plan chats (migration 0013). Only a chat's members
// can see or vote, and only your friends can be invited.

export const ANSWERS = [
  { value: 'in', label: 'In' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'out', label: 'Out' },
]

// A plan's members by answer: { in, maybe, out, waiting }, each a list of
// people (waiting: hasn't answered).
export function planSummary(members, answers) {
  const summary = { in: [], maybe: [], out: [], waiting: [] }
  for (const person of members) {
    summary[answers[person.id] ?? 'waiting'].push(person)
  }
  return summary
}

// A new plan for an event with some of your friends: its chat's id.
export async function createPlan(eventId, memberIds, note = '') {
  const { data, error } = await supabase.rpc('create_plan', {
    event: eventId,
    members: memberIds,
    note: note.trim() || null,
  })
  if (error) throw error
  return data
}

// Your answer to a plan: 'in', 'maybe', 'out', or null to take it back.
export async function setPlanAnswer(chatId, myId, answer) {
  const { error } = await supabase
    .from('conversation_members')
    .update({ plan_answer: answer })
    .eq('conversation_id', chatId)
    .eq('user_id', myId)
  if (error) throw error
}

// One poll in the shape pages use.
export function toPoll(row) {
  return {
    id: row.id,
    question: row.question,
    createdBy: row.created_by,
    closed: row.closed_at !== null,
    options: [...(row.options ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((option) => ({ id: option.id, label: option.label })),
    // Only votes for an option; a taken-back vote has none.
    votes: (row.votes ?? [])
      .filter((vote) => vote.option_id !== null)
      .map((vote) => ({ userId: vote.user_id, optionId: vote.option_id })),
    // Who has a vote row at all (voted, even if since taken back).
    voters: (row.votes ?? []).map((vote) => vote.user_id),
  }
}

// How a poll stands: each option with its votes, who voted for it, and
// whether it's yours; your current choice; the total; and which options
// lead (for a closed poll's result).
export function pollResults(poll, myId) {
  const options = poll.options.map((option) => {
    const voters = poll.votes
      .filter((vote) => vote.optionId === option.id)
      .map((vote) => vote.userId)
    return {
      ...option,
      count: voters.length,
      voters,
      mine: voters.includes(myId),
    }
  })
  const top = Math.max(0, ...options.map((option) => option.count))
  return {
    options: options.map((option) => ({
      ...option,
      leading: top > 0 && option.count === top,
    })),
    mine: poll.votes.find((vote) => vote.userId === myId)?.optionId ?? null,
    total: poll.votes.length,
  }
}

// A chat's polls, by id.
export async function fetchPolls(chatId) {
  const { data, error } = await supabase
    .from('polls')
    .select(
      'id,question,created_by,closed_at,options:poll_options(id,label,position),votes:poll_votes(user_id,option_id)',
    )
    .eq('conversation_id', chatId)
  if (error) throw error
  return new Map(data.map((row) => [row.id, toPoll(row)]))
}

// A poll in a group or plan chat: its id. Blank options are dropped.
export async function createPoll(chatId, question, options) {
  const { data, error } = await supabase.rpc('create_poll', {
    conversation: chatId,
    question: question.trim(),
    options: options.map((option) => option.trim()).filter(Boolean),
  })
  if (error) throw error
  return data
}

// Votes for an option, changes your vote, or (optionId null) takes it
// back. `hasVoted` says whether you already have a vote row to change.
export async function vote(poll, myId, optionId, hasVoted) {
  const { error } = hasVoted
    ? await supabase
        .from('poll_votes')
        .update({ option_id: optionId, voted_at: new Date().toISOString() })
        .eq('poll_id', poll)
        .eq('user_id', myId)
    : await supabase
        .from('poll_votes')
        .insert({ poll_id: poll, user_id: myId, option_id: optionId })
  if (error) throw error
}

export async function closePoll(poll) {
  const { error } = await supabase.rpc('close_poll', { poll })
  if (error) throw error
}

let channels = 0

// Calls onChange whenever a vote or poll changes in chats you're in (the
// database only sends those). Returns a function that stops listening.
export function watchPolls(onChange) {
  channels += 1
  const channel = supabase
    .channel(`polls-${channels}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'poll_votes' },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'polls' },
      () => onChange(),
    )
    .subscribe(afterDrop(onChange))
  return () => supabase.removeChannel(channel)
}
