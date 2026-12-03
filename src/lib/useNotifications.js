import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import {
  fetchNotifications,
  fetchUnreadNotifications,
  markAllNotificationsRead,
  watchNotifications,
} from './notifications'
import { fetchMyPosts, postEvent } from './submit'
import { useAuth } from './useAuth'

const NOTIFICATIONS = ['notifications']

// Reloads notifications when a new one arrives.
function useLive(enabled) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!enabled) return undefined
    return watchNotifications(() =>
      queryClient.invalidateQueries({ queryKey: NOTIFICATIONS }),
    )
  }, [enabled, queryClient])
}

export function useNotifications() {
  const { user } = useAuth()
  useLive(Boolean(user))
  return useQuery({
    queryKey: [...NOTIFICATIONS, 'list', user?.id],
    queryFn: fetchNotifications,
    enabled: Boolean(user),
  })
}

// How many you haven't read, for the bell, kept up to date.
export function useUnreadNotifications() {
  const { user } = useAuth()
  useLive(Boolean(user))
  return useQuery({
    queryKey: [...NOTIFICATIONS, 'unread', user?.id],
    queryFn: fetchUnreadNotifications,
    enabled: Boolean(user),
  })
}

export function useMarkAllRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: [...NOTIFICATIONS, 'unread'] }),
  })
}

// post.mutateAsync(form) resolves with the new event's id.
export function usePostEvent() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (post) => postEvent(post, user.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['my-posts'] }),
  })
}

export function useMyPosts() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['my-posts', user?.id],
    queryFn: () => fetchMyPosts(user.id),
    enabled: Boolean(user),
  })
}
