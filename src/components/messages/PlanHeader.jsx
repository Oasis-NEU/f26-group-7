import { ANSWERS, planSummary } from '../../lib/plans'
import { useAuth } from '../../lib/useAuth'
import { usePlanAnswer } from '../../lib/useMessages'
import { Button } from '../ui/Button'
import FormError from '../ui/FormError'
import EventCard from './EventCard'

const nameOf = (person, me) =>
  person.id === me ? 'You' : person.displayName || person.username

// The top of a plan's chat: its event, its note, your answer, and where
// everyone stands.
export default function PlanHeader({ chat }) {
  const { user } = useAuth()
  const answer = usePlanAnswer(chat.id)
  const mine = chat.answers[user.id] ?? null
  const summary = planSummary(chat.members, chat.answers)
  const groups = [
    ['In', summary.in],
    ['Maybe', summary.maybe],
    ['Out', summary.out],
    ['Hasn’t answered', summary.waiting],
  ].filter(([, people]) => people.length > 0)

  return (
    <section
      aria-label="The plan"
      className="grid gap-3 border-b-2 border-ink pb-4"
    >
      {chat.event && <EventCard event={chat.event} />}
      {chat.note && <p className="[overflow-wrap:anywhere]">{chat.note}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">Are you in?</span>
        {ANSWERS.map(({ value, label }) => (
          <Button
            key={value}
            variant={mine === value ? 'solid' : 'outline'}
            aria-pressed={mine === value}
            disabled={answer.isPending}
            className="px-3 py-1.5 text-sm"
            onClick={() => answer.mutate(mine === value ? null : value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <ul className="grid gap-0.5 text-sm">
        {groups.map(([label, people]) => (
          <li key={label}>
            <span className="font-bold">{label}:</span>{' '}
            {people.map((person) => nameOf(person, user.id)).join(', ')}
          </li>
        ))}
      </ul>
      <FormError>{answer.error && 'That didn’t save. Try again.'}</FormError>
    </section>
  )
}
