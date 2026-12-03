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
  await new Promise((resolve, reject) => {
    client
      .channel(`live-check-${name}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (change) => heard.push(change.new.body),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          reject(new Error(`${name} couldn't listen: ${status}`))
        }
      })
  })
  return { client, heard }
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
for (const { client } of [ana, dev, cleo, visitor]) {
  await client.removeAllChannels()
}

const failed = results.filter((passed) => !passed).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
