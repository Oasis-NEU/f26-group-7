import { useSyncExternalStore } from 'react'

function subscribe(onChange) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

// A bar under the header while the browser is offline, so nothing looks
// broken for no reason. Pages reload by themselves once it's back.
export default function OfflineNotice() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  )
  // Always there (empty while online), so screen readers announce the
  // message when it appears.
  return (
    <div aria-live="polite" data-testid="offline-notice">
      {!online && (
        <p className="border-b-2 border-ink bg-alert px-4 py-2 text-center text-[15px] font-bold text-coal">
          You’re offline. Showing what was already loaded; it’ll update when
          you’re back.
        </p>
      )}
    </div>
  )
}
