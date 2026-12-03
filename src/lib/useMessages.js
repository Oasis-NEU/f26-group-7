import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import {
  addToGroup,
  createGroup,
  fetchChat,
  fetchInbox,
  fetchMessages,
  fetchUnreadTotal,
  leaveGroup,
  markRead,
  sendMessage,
  startDirect,
  watchMessages,
} from './messages'
import {
  closePoll,
  createPlan,
  createPoll,
  fetchPolls,
  setPlanAnswer,
  vote,
  watchPolls,
} from './plans'
import { useAuth } from './useAuth'

// Everything about chats reloads together when a message arrives.
const CHATS = ['chats']

// Reloads chats whenever a message arrives in any of yours.
function useLiveChats(enabled) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!enabled) return undefined
    return watchMessages(() =>
      queryClient.invalidateQueries({ queryKey: CHATS }),
    )
  }, [enabled, queryClient])
}

// Your chats, newest first, kept up to date.
export function useInbox() {
  const { user } = useAuth()
  useLiveChats(Boolean(user))
  return useQuery({
    queryKey: [...CHATS, 'inbox', user?.id],
    queryFn: fetchInbox,
    enabled: Boolean(user),
  })
}

// Your unread messages in all, for the header, kept up to date.
export function useUnreadTotal() {
  const { user } = useAuth()
  useLiveChats(Boolean(user))
  return useQuery({
    queryKey: [...CHATS, 'unread', user?.id],
    queryFn: fetchUnreadTotal,
    enabled: Boolean(user),
  })
}

export function useChat(chatId) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [...CHATS, 'chat', String(chatId), user?.id],
    queryFn: () => fetchChat(chatId),
    enabled: Boolean(user && chatId),
  })
}

// A chat's messages, with new ones added as they arrive.
export function useMessages(chatId) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const key = [...CHATS, 'messages', String(chatId), user?.id]

  useEffect(() => {
    if (!user || !chatId) return undefined
    return watchMessages(
      () => queryClient.invalidateQueries({ queryKey: CHATS }),
      { chatId },
    )
  }, [user, chatId, queryClient])

  return useQuery({
    queryKey: key,
    queryFn: () => fetchMessages(chatId),
    enabled: Boolean(user && chatId),
  })
}

// Marks a chat read up to its newest message whenever that changes while
// it's open. `latest` is the newest message (or null when there are none).
export function useMarkRead(chatId, latest) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!user || !chatId || latest === undefined) return
    markRead(chatId, user.id, latest?.createdAt ?? null).then(
      () => {
        queryClient.invalidateQueries({ queryKey: [...CHATS, 'inbox'] })
        queryClient.invalidateQueries({ queryKey: [...CHATS, 'unread'] })
      },
      () => {}, // Not being marked read isn't worth interrupting anyone.
    )
  }, [user, chatId, latest, queryClient])
}

// A mutation that reloads chats afterward.
function useChatAction(action) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: action,
    onSettled: () => queryClient.invalidateQueries({ queryKey: CHATS }),
  })
}

// send.mutate({ body, eventId? }) posts to the chat.
export function useSend(chatId) {
  const { user } = useAuth()
  return useChatAction(({ body, eventId, toChatId }) =>
    sendMessage({
      chatId: toChatId ?? chatId,
      senderId: user.id,
      body,
      eventId,
    }),
  )
}

// start.mutateAsync(friendId) resolves with the one-to-one chat's id.
export function useStartDirect() {
  return useChatAction((friendId) => startDirect(friendId))
}

// create.mutateAsync({ title, memberIds }) resolves with the group's id.
export function useCreateGroup() {
  return useChatAction(({ title, memberIds }) => createGroup(title, memberIds))
}

export function useAddToGroup(chatId) {
  return useChatAction((personId) => addToGroup(chatId, personId))
}

export function useLeaveGroup(chatId) {
  const { user } = useAuth()
  return useChatAction(() => leaveGroup(chatId, user.id))
}

// A chat's polls (a Map by id), kept up to date as votes come in.
export function useChatPolls(chatId) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const key = [...CHATS, 'polls', String(chatId), user?.id]

  useEffect(() => {
    if (!user || !chatId) return undefined
    return watchPolls(() =>
      queryClient.invalidateQueries({ queryKey: [...CHATS, 'polls'] }),
    )
  }, [user, chatId, queryClient])

  return useQuery({
    queryKey: key,
    queryFn: () => fetchPolls(chatId),
    enabled: Boolean(user && chatId),
  })
}

// vote.mutate({ poll, optionId, hasVoted }); optionId null takes it back.
export function useVote() {
  const { user } = useAuth()
  return useChatAction(({ poll, optionId, hasVoted }) =>
    vote(poll, user.id, optionId, hasVoted),
  )
}

export function useClosePoll() {
  return useChatAction((poll) => closePoll(poll))
}

// create.mutateAsync({ question, options }) resolves with the poll's id.
export function useCreatePoll(chatId) {
  return useChatAction(({ question, options }) =>
    createPoll(chatId, question, options),
  )
}

// create.mutateAsync({ eventId, memberIds, note }) resolves with the plan
// chat's id.
export function useCreatePlan() {
  return useChatAction(({ eventId, memberIds, note }) =>
    createPlan(eventId, memberIds, note),
  )
}

// answer.mutate('in' | 'maybe' | 'out' | null) for a plan you're in.
export function usePlanAnswer(chatId) {
  const { user } = useAuth()
  return useChatAction((answer) => setPlanAnswer(chatId, user.id, answer))
}
