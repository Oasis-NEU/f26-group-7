import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../lib/useAuth'
import { useConnection, useFriendActions } from '../lib/useFriends'
import { useStartDirect } from '../lib/useMessages'
import { CheckIcon } from './Icons'
import { Button, ButtonLink } from './ui/Button'
import FormError from './ui/FormError'
import { errorText } from '../lib/errors'

const SMALL = 'px-3 py-1.5 text-sm'

// The friend button for one person, showing where the two of you stand:
// Add friend, Request sent (Cancel), Accept / Decline, or Friends
// (Unfriend). Logged out, a way to log in that comes back here.
export default function FriendButton({ person, small = false }) {
  const { user } = useAuth()
  const location = useLocation()
  const link = useConnection(person.id)
  const actions = useFriendActions()
  const navigate = useNavigate()
  const start = useStartDirect()
  const size = small ? SMALL : ''

  if (!user) {
    return (
      <ButtonLink
        to="/login"
        state={{ from: location.pathname }}
        className={size}
      >
        Log in to add friends
      </ButtonLink>
    )
  }
  if (person.id === user.id) {
    return (
      <ButtonLink to="/settings" variant="outline" className={size}>
        Edit profile
      </ButtonLink>
    )
  }

  const buttons = {
    none: (
      <Button
        className={size}
        disabled={actions.busy}
        onClick={() => actions.send(person.id)}
      >
        Add friend
      </Button>
    ),
    sent: (
      <Button
        variant="outline"
        className={size}
        disabled={actions.busy}
        onClick={() => actions.remove(person.id)}
      >
        Request sent · Cancel
      </Button>
    ),
    received: (
      <>
        <Button
          className={size}
          disabled={actions.busy}
          onClick={() => actions.accept(person.id)}
        >
          Accept
        </Button>
        <Button
          variant="outline"
          className={size}
          disabled={actions.busy}
          onClick={() => actions.remove(person.id)}
        >
          Decline
        </Button>
      </>
    ),
    friends: (
      <>
        <Button
          className={size}
          disabled={start.isPending}
          onClick={() =>
            start.mutate(person.id, {
              onSuccess: (chatId) => navigate(`/messages/${chatId}`),
            })
          }
        >
          Message
        </Button>
        <span
          className={`inline-flex items-center gap-2 border-2 border-ink px-4 py-3 text-[15px] font-bold ${size}`}
        >
          <CheckIcon className="size-4" />
          Friends
        </span>
        <Button
          variant="outline"
          className={size}
          disabled={actions.busy}
          onClick={() => actions.remove(person.id)}
        >
          Unfriend
        </Button>
      </>
    ),
  }

  return (
    <div className="grid justify-items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {link === null ? (
          <Button className={size} disabled>
            …
          </Button>
        ) : (
          buttons[link]
        )}
      </div>
      <FormError>
        {errorText(actions.error) ?? errorText(start.error)}
      </FormError>
    </div>
  )
}
