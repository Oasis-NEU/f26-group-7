import { useState } from 'react'
import { useBlockActions } from '../lib/useBlocks'
import { Button } from './ui/Button'
import FormError from './ui/FormError'
import Modal from './ui/Modal'

// "Block" on someone's profile, with a confirmation saying what it does.
export default function BlockButton({ person }) {
  const [open, setOpen] = useState(false)
  const actions = useBlockActions()
  const name = person.displayName || person.username

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm text-muted underline underline-offset-2 hover:text-ink"
      >
        Block
      </button>
      {open && (
        <Modal
          open
          onClose={() => setOpen(false)}
          title={`Block @${person.username}?`}
        >
          <div className="grid gap-4">
            <ul className="grid list-disc gap-1 pl-5 text-[15px]">
              <li>
                You won’t be friends any more, and neither of you can send a
                request.
              </li>
              <li>{name} can’t message you one-to-one.</li>
              <li>{name} can’t see what you’re going to.</li>
              <li>You won’t see each other in search or suggestions.</li>
            </ul>
            <p className="text-[15px]">
              They aren’t told. You can unblock them in Settings.
            </p>
            <FormError>
              {actions.error && 'That didn’t work. Try again.'}
            </FormError>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={actions.busy}
                onClick={() =>
                  actions.block(person.id, { onSuccess: () => setOpen(false) })
                }
              >
                Block
              </Button>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
