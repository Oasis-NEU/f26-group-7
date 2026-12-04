import { useParams } from 'react-router'
import ChatView from '../components/messages/ChatView'
import Inbox from '../components/messages/Inbox'
import NewChat from '../components/messages/NewChat'
import { usePageTitle } from '../lib/pageTitle'

// Your chats (/messages) and one chat (/messages/:conversationId). On wide
// screens the list stays beside the open chat; on phones it's one or the
// other.
export default function Messages() {
  usePageTitle('Messages')
  const { conversationId } = useParams()
  const chatId = conversationId ? Number(conversationId) : null

  return (
    <main className="mx-auto max-w-content px-4 py-10 md:px-10">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className={chatId ? 'hidden lg:block' : ''}>
          {/* Smaller than other pages' titles: it shares the width with a chat. */}
          <h1 className="text-4xl font-extrabold">Messages</h1>
          <div className="mt-4 mb-6">
            <NewChat />
          </div>
          <Inbox activeId={chatId} />
        </div>
        <div className={chatId ? '' : 'hidden lg:block'}>
          {chatId ? (
            <ChatView key={chatId} chatId={chatId} />
          ) : (
            <p className="text-lg lg:pt-4">
              Pick a chat, or start one with a friend.
            </p>
          )}
        </div>
      </div>
    </main>
  )
}
