// Checks that live updates follow the chat rules: when someone posts in a
// chat, only the chat's members hear about it, the same way the website
// listens (supabase-js realtime, with the public key). Uses the sample
// people (supabase/sample_people.py).
//
//   node supabase/check_live.js
//
// Prints PASS or FAIL for each check and ends with exit code 1 if any
// fail. The test message is deleted afterward.

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'

const here = (file) => new URL(file, import.meta.url)

// KEY=value lines from an .env file.
function readEnv(file) {
  const values = {}
  for (const line of readFileSync(here(file), 'utf8').split('\n')) {
    const match = line.match(/^([A-Z_]+)=(.*)$/)
    if (match) values[match[1]] = match[2].trim()
  }
  return values
}

const site = readEnv('../.env')
const engine = readEnv('../engine/.env')
const people = JSON.parse(
  readFileSync(here('../engine/data/sample-people.json')),
)
const SUPABASE_URL = site.VITE_SUPABASE_URL
const PUBLIC_KEY = site.VITE_SUPABASE_ANON_KEY

const results = []
function check(rule, passed) {
  results.push(passed)
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${rule}`)
}

// A connection signed in as one sample person (or logged out), listening
// for new messages the way the website does. `heard` collects their text.
async function listener(name, key) {
  const client = createClient(SUPABASE_URL, PUBLIC_KEY, {
    auth: { persistSession: false },
  })
  if (key) {
    const { error } = await client.auth.signInWithPassword({
      email: people[key].email,
      password: people[key].password,
    })
    if (error) throw error
  }
  const heard = []
  const votes = []
  const notes = []
  await new Promise((resolve, reject) => {
    client
      .channel(`live-check-${name}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (change) => heard.push(change.new.body),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'poll_votes' },
        (change) => votes.push(change.new),
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (change) => notes.push(change.new),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          reject(new Error(`${name} couldn't listen: ${status}`))
        }
      })
  })
  return { client, heard, votes, notes }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const ana = await listener('ana', 'ana')
const dev = await listener('dev', 'dev')
const cleo = await listener('cleo', 'cleo')
const visitor = await listener('visitor', null)

// Ben posts in the Fenway crew group (Ana, Ben and Dev; not Cleo).
const ben = createClient(SUPABASE_URL, PUBLIC_KEY, {
  auth: { persistSession: false },
})
await ben.auth.signInWithPassword({
  email: people.ben.email,
  password: people.ben.password,
})
const text = `Live check ${Date.now()}`
const { data: sent, error } = await ben
  .from('messages')
  .insert({
    conversation_id: people.chats.group,
    sender_id: people.ben.id,
    body: text,
  })
  .select('id')
  .single()
if (error) throw error

await sleep(5000)

console.log('Live updates')
check('Ana, in the group, hears the new message', ana.heard.includes(text))
check('Dev, in the group, hears it too', dev.heard.includes(text))
check('Cleo, not in the group, hears nothing', !cleo.heard.includes(text))
// Supabase tells logged-out listeners only that something they can't see
// happened: an empty record marked "401 Unauthorized", with no text,
// sender or chat. So the rule is that no message text reaches them.
check(
  'A logged-out visitor gets no message text',
  visitor.heard.every((body) => body === undefined),
)

// Tidy up with the secret key.
const admin = createClient(SUPABASE_URL, engine.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
})
await admin.from('messages').delete().eq('id', sent.id)

// Dev changes his vote in the plan's poll (Ana, Ben and Dev; not Cleo).
const poll = people.chats.poll
const { data: options } = await admin
  .from('poll_options')
  .select('id')
  .eq('poll_id', poll)
  .order('position')
const { data: before } = await admin
  .from('poll_votes')
  .select('option_id')
  .eq('poll_id', poll)
  .eq('user_id', people.dev.id)
  .single()
const dev2 = createClient(SUPABASE_URL, PUBLIC_KEY, {
  auth: { persistSession: false },
})
await dev2.auth.signInWithPassword({
  email: people.dev.email,
  password: people.dev.password,
})
const changeTo = options.find((o) => o.id !== before.option_id).id
await dev2
  .from('poll_votes')
  .update({ option_id: changeTo })
  .eq('poll_id', poll)
  .eq('user_id', people.dev.id)

await sleep(5000)

console.log('Live votes')
check(
  'Ana, in the plan, hears the new vote',
  ana.votes.some(
    (v) => v.user_id === people.dev.id && v.option_id === changeTo,
  ),
)
check('Cleo, not in the plan, hears nothing', cleo.votes.length === 0)
check(
  'A logged-out visitor gets no vote details',
  visitor.votes.every((v) => !v.user_id && !v.option_id),
)

await admin
  .from('poll_votes')
  .update({ option_id: before.option_id })
  .eq('poll_id', poll)
  .eq('user_id', people.dev.id)
// Dev sends Ana a friend request, which notifies her (and no one else).
await dev2
  .from('friendships')
  .insert({ requester_id: people.dev.id, addressee_id: people.ana.id })

await sleep(5000)

console.log('Live notifications')
check(
  'Ana hears her new notification',
  ana.notes.some(
    (n) => n.kind === 'friend_request' && n.actor_id === people.dev.id,
  ),
)
check('Cleo hears nothing', cleo.notes.length === 0)
check('Dev (who sent it) hears nothing', dev.notes.length === 0)
check(
  'A logged-out visitor gets no notification details',
  visitor.notes.every((n) => !n.kind && !n.user_id),
)

await admin
  .from('friendships')
  .delete()
  .eq('requester_id', people.dev.id)
  .eq('addressee_id', people.ana.id)
await admin
  .from('notifications')
  .delete()
  .eq('kind', 'friend_request')
  .eq('actor_id', people.dev.id)

for (const { client } of [ana, dev, cleo, visitor]) {
  await client.removeAllChannels()
}

const failed = results.filter((passed) => !passed).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
