import { Navigate, useParams } from 'react-router'
import EventList from '../components/EventList'
import BlockButton from '../components/BlockButton'
import FriendButton from '../components/FriendButton'
import ReportButton from '../components/ReportButton'
import { Button } from '../components/ui/Button'
import FormError from '../components/ui/FormError'
import Avatar from '../components/ui/Avatar'
import { useAuth } from '../lib/useAuth'
import { useBlockActions, useHaveBlocked } from '../lib/useBlocks'
import { usePerson, useTheirUpcoming } from '../lib/useFriends'
import { usePageTitle } from '../lib/pageTitle'

function Page({ children }) {
  return (
    <main className="mx-auto max-w-content px-4 py-12 md:px-10">
      {children}
    </main>
  )
}

// Their upcoming Going and Interested events, when their privacy setting
// lets you see them. The database decides; this only shows the answer,
// without saying which setting they chose.
function TheirEvents({ person, name }) {
  const { user } = useAuth()
  const events = useTheirUpcoming(person.id)

  if (!user) {
    return <p className="text-lg">Log in to see what {name} is going to.</p>
  }
  if (events.isPending) return <p>Loading their events…</p>
  if (events.isError) return <p>Their events didn’t load. Try refreshing.</p>

  const { visible, going, interested } = events.data
  if (!visible) {
    return (
      <p className="text-lg">
        @{person.username} hasn’t shared their plans with you.
      </p>
    )
  }

  const groups = [
    ['Going', going],
    ['Interested', interested],
  ].filter(([, list]) => list.length > 0)
  if (groups.length === 0) {
    return <p className="text-lg">Nothing coming up yet.</p>
  }

  return (
    <div className="grid gap-8">
      {groups.map(([label, list]) => (
        <section key={label}>
          <h3 className="mb-1 text-lg font-extrabold">
            {label} ({list.length})
          </h3>
          <EventList events={list} />
        </section>
      ))}
    </div>
  )
}

// Shown instead of the friend button and their plans when you've blocked
// them.
function Blocked({ person }) {
  const actions = useBlockActions()
  return (
    <div className="grid justify-items-start gap-3">
      <p className="text-lg font-bold">You blocked @{person.username}.</p>
      <Button
        variant="outline"
        disabled={actions.busy}
        onClick={() => actions.unblock(person.id)}
      >
        Unblock
      </Button>
      <FormError>{actions.error && 'That didn’t work. Try again.'}</FormError>
    </div>
  )
}

// Someone's public profile: /u/:username.
export default function UserProfile() {
  const { username } = useParams()
  usePageTitle(`@${username}`)
  const { user } = useAuth()
  const query = usePerson(username)
  const blocked = useHaveBlocked(query.data?.id)

  if (query.isPending) {
    return (
      <Page>
        <p>Loading…</p>
      </Page>
    )
  }
  if (query.isError) {
    return (
      <Page>
        <h1 className="text-display font-extrabold">
          This profile didn’t load
        </h1>
        <p className="mt-6 text-lg">Try refreshing the page.</p>
      </Page>
    )
  }

  const person = query.data
  if (!person) {
    return (
      <Page>
        <h1 className="text-display font-extrabold text-balance">
          No one by that name
        </h1>
        <p className="mt-6 text-lg">
          There’s no one called @{username} on Espial.
        </p>
      </Page>
    )
  }
  // Your own page is your profile.
  if (user && person.id === user.id) return <Navigate to="/profile" replace />

  const name = person.displayName || person.username

  return (
    <Page>
      <div className="flex flex-wrap items-end gap-6">
        <Avatar name={name} src={person.avatarUrl} size="lg" />
        <div className="min-w-0">
          <h1 className="text-display font-extrabold text-balance">{name}</h1>
          <p className="mt-2 text-lg">
            @{person.username}
            {person.school && `, ${person.school}`}
          </p>
        </div>
      </div>

      {person.bio && <p className="mt-6 max-w-2xl text-lg">{person.bio}</p>}

      {person.favoriteNiches.length > 0 && (
        <ul className="mt-6 flex flex-wrap gap-2" aria-label="Favorite niches">
          {person.favoriteNiches.map((niche) => (
            <li
              key={niche}
              className="border-2 border-ink px-2.5 py-1 text-sm font-bold"
            >
              {niche}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8">
        {blocked ? (
          <Blocked person={person} />
        ) : (
          <FriendButton person={person} />
        )}
      </div>

      {!blocked && (
        <section className="mt-12 border-t-2 border-ink pt-6">
          <h2 className="mb-5 text-title font-extrabold">Upcoming</h2>
          <TheirEvents person={person} name={name} />
        </section>
      )}

      {user && (
        <div className="mt-12 flex gap-4">
          {!blocked && <BlockButton person={person} />}
          <ReportButton
            kind="person"
            targetId={person.id}
            what={`@${person.username}`}
          />
        </div>
      )}
    </Page>
  )
}
