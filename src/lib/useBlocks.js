import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { blockPerson, fetchMyBlocks, unblockPerson } from './blocks'
import { useAuth } from './useAuth'

const BLOCKS = ['blocks']

// The people you've blocked.
export function useMyBlocks() {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...BLOCKS, user?.id],
    queryFn: fetchMyBlocks,
    enabled: Boolean(user),
  })
}

// Whether you've blocked this person: true, false, or null while loading.
export function useHaveBlocked(theirId) {
  const blocks = useMyBlocks()
  if (!blocks.data) return null
  return blocks.data.some((person) => person.id === theirId)
}

// Block and unblock, each taking the other person's id. Blocking ends a
// friendship, so friends, chats and searches reload too.
export function useBlockActions() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: ({ block, theirId }) =>
      block ? blockPerson(user.id, theirId) : unblockPerson(user.id, theirId),
    onSettled: () => {
      for (const queryKey of [BLOCKS, ['friends'], ['chats']]) {
        queryClient.invalidateQueries({ queryKey })
      }
    },
  })
  return {
    block: (theirId, options) =>
      mutation.mutate({ block: true, theirId }, options),
    unblock: (theirId, options) =>
      mutation.mutate({ block: false, theirId }, options),
    busy: mutation.isPending,
    error: mutation.error,
  }
}
