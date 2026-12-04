import { Suspense, useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import ErrorBoundary from './ErrorBoundary'

// "Skip to content": the first thing a keyboard user reaches, hidden until
// it has focus. It jumps past the header to the page.
export function SkipLink() {
  return (
    <a
      href="#content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:border-2 focus:border-ink focus:bg-paper focus:px-4 focus:py-2 focus:font-bold focus:text-ink"
    >
      Skip to content
    </a>
  )
}

// Where the page goes in a layout: the skip link's target, a crash
// catcher, and something to show while the page's code downloads (pages
// load when first visited).
//
// Following a link to another page starts it at the top, with keyboard
// and screen-reader focus on it (as a full page load would). Back and
// Forward keep the browser's own scroll position, and changing filters
// (the same page, a new address) doesn't move anything. Neither does
// opening another chat in Messages, where the list stays beside the chat.
function pageOf(pathname) {
  return pathname.startsWith('/messages') ? '/messages' : pathname
}

export function PageSlot() {
  const page = pageOf(useLocation().pathname)
  const navigation = useNavigationType()
  const content = useRef(null)
  const first = useRef(true)

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (navigation === 'POP') return
    window.scrollTo(0, 0)
    content.current?.focus({ preventScroll: true })
  }, [page, navigation])

  return (
    <div id="content" ref={content} tabIndex={-1} className="outline-none">
      <ErrorBoundary>
        <Suspense fallback={<p className="sr-only">Loading…</p>}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
