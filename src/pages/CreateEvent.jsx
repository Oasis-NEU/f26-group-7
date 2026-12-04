import { useState } from 'react'
import { Link } from 'react-router'
import NarrowPage from '../components/NarrowPage'
import { Button, ButtonLink } from '../components/ui/Button'
import Checkbox from '../components/ui/Checkbox'
import FormError from '../components/ui/FormError'
import Select from '../components/ui/Select'
import TextField from '../components/ui/TextField'
import { NICHES } from '../lib/niches'
import { STOP_OPTIONS } from '../lib/stops'
import {
  EMPTY_POST,
  MAX_ADDRESS,
  MAX_DESCRIPTION,
  MAX_TITLE,
  MAX_VENUE,
  postProblems,
} from '../lib/submit'
import { usePostEvent } from '../lib/useNotifications'
import { errorText } from '../lib/errors'

const NICHE_OPTIONS = [
  { value: '', label: 'Choose one' },
  ...NICHES.filter((n) => n !== 'All').map((n) => ({ value: n, label: n })),
]

// Posting an event you're hosting. It waits until an admin approves it.
export default function CreateEvent() {
  const post = usePostEvent()
  const [form, setForm] = useState(EMPTY_POST)
  const [problems, setProblems] = useState({})
  const [postedId, setPostedId] = useState(null)

  const set = (field) => (event) => {
    const { type, checked, value } = event.target
    setForm((now) => ({
      ...now,
      [field]: type === 'checkbox' ? checked : value,
    }))
  }

  async function submit(event) {
    event.preventDefault()
    const found = postProblems(form)
    setProblems(found)
    if (Object.keys(found).length) return
    try {
      setPostedId(await post.mutateAsync(form))
    } catch {
      // Shown below.
    }
  }

  if (postedId) {
    return (
      <NarrowPage title="Thanks!">
        <p className="text-lg">
          “{form.title.trim()}” will show on Espial once it’s approved. You’ll
          get a notification when it is. Until then, only you can see it.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink to={`/events/${postedId}`}>See your event</ButtonLink>
          <ButtonLink to="/profile" variant="outline">
            Your posts
          </ButtonLink>
        </div>
      </NarrowPage>
    )
  }

  return (
    <NarrowPage title="Post an event">
      <p className="mb-8 text-lg">
        Hosting something small? Share it. It shows up once it’s approved.
      </p>
      <form onSubmit={submit} noValidate className="grid gap-5">
        <TextField
          label="Name"
          maxLength={MAX_TITLE}
          value={form.title}
          onChange={set('title')}
          error={problems.title}
        />
        <Select
          label="Niche"
          options={NICHE_OPTIONS}
          value={form.niche}
          onChange={set('niche')}
          error={problems.niche}
        />
        <TextField
          label="About it (optional)"
          multiline
          maxLength={MAX_DESCRIPTION}
          value={form.description}
          onChange={set('description')}
          error={problems.description}
        />
        <div className="grid gap-5 sm:grid-cols-3">
          <TextField
            label="Date"
            type="date"
            value={form.date}
            onChange={set('date')}
          />
          <TextField
            label="Starts"
            type="time"
            value={form.start}
            onChange={set('start')}
            error={problems.start}
          />
          <TextField
            label="Ends (optional)"
            type="time"
            value={form.end}
            onChange={set('end')}
            error={problems.end}
          />
        </div>
        <TextField
          label="Venue"
          placeholder="Back room of a record shop"
          value={form.venue}
          onChange={set('venue')}
          error={problems.venue}
          maxLength={MAX_VENUE}
        />
        <TextField
          label="Address (optional)"
          placeholder="Westland Ave, Boston"
          value={form.address}
          onChange={set('address')}
          error={problems.address}
          maxLength={MAX_ADDRESS}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label="Nearest T stop"
            options={STOP_OPTIONS}
            value={form.stop}
            onChange={set('stop')}
            error={problems.stop}
          />
          <TextField
            label="Walk from the stop (minutes)"
            type="number"
            min={1}
            max={30}
            value={form.walk}
            onChange={set('walk')}
            error={problems.walk}
          />
        </div>
        <fieldset className="grid gap-3">
          <legend className="mb-1 font-bold">Price</legend>
          <Checkbox label="Free" checked={form.free} onChange={set('free')} />
          {!form.free && (
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="From ($)"
                type="number"
                min={0}
                value={form.priceMin}
                onChange={set('priceMin')}
                error={problems.price}
              />
              <TextField
                label="Up to ($, optional)"
                type="number"
                min={0}
                value={form.priceMax}
                onChange={set('priceMax')}
              />
            </div>
          )}
        </fieldset>
        <Checkbox
          label="21+ only"
          checked={form.adultsOnly}
          onChange={set('adultsOnly')}
        />
        <FormError>
          {Object.keys(problems).length > 0 && 'Check the fields above.'}
          {errorText(post.error, 'Your event didn’t post. Try again.')}
        </FormError>
        <Button type="submit" disabled={post.isPending}>
          {post.isPending ? 'Posting…' : 'Post for approval'}
        </Button>
        <p className="text-sm text-muted">
          Posts are checked before they show. See your posts on{' '}
          <Link to="/profile" className="underline">
            your profile
          </Link>
          .
        </p>
      </form>
    </NarrowPage>
  )
}
