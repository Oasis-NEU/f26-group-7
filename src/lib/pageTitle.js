import { useEffect } from 'react'

// The browser tab's title: "(3) Explore · Espial". Each page names itself
// with usePageTitle; the header adds how many messages and notifications
// are unread. (Screen readers announce the title on a new page too.)

let page = null
let unread = 0

function show() {
  const count = unread > 0 ? `(${unread > 99 ? '99+' : unread}) ` : ''
  document.title = `${count}${page ? `${page} · ` : ''}Espial`
}

// `title` is the page's name ("Explore", an event's title), or null for
// just "Espial".
export function usePageTitle(title) {
  useEffect(() => {
    page = title || null
    show()
  }, [title])
}

// How many things are unread, for the "(3)" at the front.
export function useUnreadInTitle(count) {
  useEffect(() => {
    unread = count
    show()
    return () => {
      unread = 0
      show()
    }
  }, [count])
}
