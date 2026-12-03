import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchEngineRuns,
  fetchPendingPosts,
  fetchReports,
  handleReport,
  reviewPost,
} from './admin'
import { useAuth } from './useAuth'

const ADMIN = ['admin']

function useIsAdmin() {
  const { profile } = useAuth()
  return profile?.role === 'admin'
}

export function usePendingPosts() {
  return useQuery({
    queryKey: [...ADMIN, 'pending'],
    queryFn: fetchPendingPosts,
    enabled: useIsAdmin(),
  })
}

export function useEngineRuns() {
  return useQuery({
    queryKey: [...ADMIN, 'runs'],
    queryFn: () => fetchEngineRuns(),
    enabled: useIsAdmin(),
  })
}

export function useReports() {
  return useQuery({
    queryKey: [...ADMIN, 'reports'],
    queryFn: fetchReports,
    enabled: useIsAdmin(),
  })
}

// Approving, turning down and handling reports reload the admin page and
// any event lists (an approved event joins them; a taken-down one leaves).
function useAdminAction(mutationFn) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ADMIN })
      queryClient.invalidateQueries({ queryKey: ['events'] })
    },
  })
}

// review.mutate({ eventId, decision: 'published' | 'rejected' })
export function useReview() {
  return useAdminAction(({ eventId, decision }) =>
    reviewPost(eventId, decision),
  )
}

// handle.mutate({ reportId, action: 'dismiss' | 'take_down' })
export function useHandleReport() {
  return useAdminAction(({ reportId, action }) =>
    handleReport(reportId, action),
  )
}
