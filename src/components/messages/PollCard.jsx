import { pollResults } from '../../lib/plans'
import { useAuth } from '../../lib/useAuth'
import { useClosePoll, useVote } from '../../lib/useMessages'
import FormError from '../ui/FormError'

const firstName = (person) =>
  (person.displayName || person.username).split(' ')[0]

// A poll in a chat: each option with a bar, its votes and who voted. Tap an
// option to vote, a different one to change, or yours again to take your
// vote back. Its maker can close it; a closed poll shows the result.
export default function PollCard({ poll, people }) {
  const { user } = useAuth()
  const voteFor = useVote()
  const close = useClosePoll()
  const { options, mine, total } = pollResults(poll, user.id)
  const busy = voteFor.isPending || close.isPending
  const nameOf = (id) => {
    const person = people.get(id)
    return person ? (id === user.id ? 'you' : firstName(person)) : 'someone'
  }

  function choose(optionId) {
    voteFor.mutate({
      poll: poll.id,
      optionId: optionId === mine ? null : optionId,
      hasVoted: poll.voters.includes(user.id),
    })
  }

  return (
    <div className="mt-1 grid min-w-60 gap-2 text-left">
      <p className="font-bold [overflow-wrap:anywhere]">{poll.question}</p>
      <ul className="grid gap-1.5" aria-label={`Poll: ${poll.question}`}>
        {options.map((option) => {
          const share = total ? Math.round((option.count / total) * 100) : 0
          return (
            <li key={option.id}>
              <button
                type="button"
                disabled={poll.closed}
                // While a vote saves: ignore presses, but keep focus.
                aria-disabled={busy || undefined}
                aria-pressed={option.mine}
                onClick={() => !busy && choose(option.id)}
                className={`relative grid w-full overflow-hidden border-2 border-current px-3 py-1.5 text-left disabled:cursor-default ${
                  option.mine ? 'font-bold' : ''
                }`}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 bg-current opacity-20"
                  style={{ width: `${share}%` }}
                />
                <span className="relative flex justify-between gap-3">
                  <span className="[overflow-wrap:anywhere]">
                    {option.mine && '✓ '}
                    {option.label}
                    {poll.closed && option.leading && ' · Top choice'}
                  </span>
                  <span className="shrink-0">{option.count}</span>
                </span>
                {option.voters.length > 0 && (
                  <span className="relative text-xs font-normal">
                    {option.voters.map(nameOf).join(', ')}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="flex flex-wrap items-center gap-x-3 text-xs">
        <span>
          {total} {total === 1 ? 'vote' : 'votes'}
          {poll.closed && ' · Closed'}
        </span>
        {!poll.closed && poll.createdBy === user.id && (
          <button
            type="button"
            disabled={busy}
            onClick={() => close.mutate(poll.id)}
            className="font-bold underline"
          >
            Close poll
          </button>
        )}
      </p>
      <FormError>
        {(voteFor.error || close.error) && 'That didn’t save. Try again.'}
      </FormError>
    </div>
  )
}
