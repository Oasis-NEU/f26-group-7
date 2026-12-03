import { Suspense } from 'react'
import { Outlet } from 'react-router'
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
export function PageSlot() {
  return (
    <div id="content" tabIndex={-1} className="outline-none">
      <ErrorBoundary>
        <Suspense fallback={<p className="sr-only">Loading…</p>}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
