import { useState } from 'react'
import FriendButton from '../components/FriendButton'
import PersonRow from '../components/PersonRow'
import EmptyState from '../components/ui/EmptyState'
import Select from '../components/ui/Select'
import TextField from '../components/ui/TextField'
import { suggestionReason } from '../lib/friends'
import { SCHOOLS } from '../lib/schools'
import { useAuth } from '../lib/useAuth'
import { useMyCircle, usePeopleSearch, useSuggestions } from '../lib/useFriends'
import { usePageTitle } from '../lib/pageTitle'

// "Other" and "Not a student" aren't places to find people from.
const SCHOOL_CHOICES = [
  { value: '', label: 'Any school' },
  ...SCHOOLS.filter(
    (school) => !['Other', 'Not a student'].includes(school),
  ).map((school) => ({ value: school, label: school })),
]

function Section({ title, count, children }) {
  return (
    <section className="border-t-2 border-ink pt-6 pb-10">
      <h2 className="mb-2 text-title font-extrabold">
        {title}
        {count !== undefined && ` (${count})`}
      </h2>
      {children}
    </section>
  )
}

function People({ people, note }) {
  return (
    <ul>
      {people.map((person) => (
        <PersonRow key={person.id} person={person} note={note?.(person)}>
          <FriendButton person={person} small />
        </PersonRow>
      ))}
    </ul>
  )
}

function FindPeople() {
  const { profile } = useAuth()
  const [text, setText] = useState('')
  const startSchool = SCHOOL_CHOICES.some((c) => c.value === profile?.school)
    ? profile.school
    : ''
  const [school, setSchool] = useState(startSchool)
  const search = usePeopleSearch({ text, school })

  const byName = text.trim().length >= 2

  let results
  if (search.isPending) results = <p className="py-4">Searching…</p>
  else if (search.isError) {
    results = <p className="py-4">That search didn’t work. Try again.</p>
  } else if (search.data.length === 0) {
    results = (
      <p className="py-4">
        {byName ? 'No one by that name yet.' : 'No one here yet.'}
      </p>
    )
  } else results = <People people={search.data} />

  return (
    <Section title="Find people">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Name or username"
          hint="Searches every school."
          placeholder="ana, sample_ben…"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Select
          label="Or browse a school"
          hint={
            byName ? 'Clear the name to browse.' : 'Any school lists everyone.'
          }
          disabled={byName}
          options={SCHOOL_CHOICES}
          value={school}
          onChange={(event) => setSchool(event.target.value)}
        />
      </div>
      <div className="mt-2">{results}</div>
    </Section>
  )
}

function Suggestions() {
  const suggestions = useSuggestions()
  const list = suggestions.data ?? []
  if (list.length === 0) return null

  const reasons = new Map(list.map((s) => [s.person.id, suggestionReason(s)]))
  return (
    <Section title="People you might know">
      <People
        people={list.map((s) => s.person)}
        note={(person) => reasons.get(person.id)}
      />
    </Section>
  )
}

// Your friends, friend requests, finding people, and suggestions.
export default function Friends() {
  usePageTitle('Friends')
  const circle = useMyCircle()

  let mine
  if (circle.isPending) mine = <p className="pb-10">Loading your friends…</p>
  else if (circle.isError) {
    mine = <p className="pb-10">Your friends didn’t load. Try refreshing.</p>
  } else {
    const { friends, received, sent } = circle.data
    mine = (
      <>
        {received.length > 0 && (
          <Section title="Friend requests" count={received.length}>
            <People people={received} />
          </Section>
        )}
        <Section title="Your friends" count={friends.length}>
          {friends.length > 0 ? (
            <People people={friends} />
          ) : (
            <EmptyState
              title="No friends yet"
              message="Find people by name or school below. Once you're friends, you'll see which events they're going to, if they share them."
            />
          )}
        </Section>
        {sent.length > 0 && (
          <Section title="Requests you sent" count={sent.length}>
            <People people={sent} />
          </Section>
        )}
      </>
    )
  }

  return (
    <main className="mx-auto max-w-content px-4 py-12 md:px-10">
      <h1 className="text-display font-extrabold text-balance">Friends</h1>
      <p className="mt-4 mb-10 max-w-2xl text-lg">
        See which events your friends are going to, and plan around them.
      </p>
      {mine}
      <Suggestions />
      <FindPeople />
    </main>
  )
}
