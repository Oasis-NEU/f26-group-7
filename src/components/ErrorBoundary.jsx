import { Component } from 'react'
import { useLocation } from 'react-router'
import { Button, ButtonLink } from './ui/Button'

// What shows when a page crashes, instead of a blank screen. A page that
// failed to download (often after the site was updated) shows this too;
// reloading fixes it.
function Crashed() {
  return (
    <main className="mx-auto max-w-content px-4 py-12 md:px-10">
      <h1 className="text-display font-extrabold text-balance">
        Something went wrong
      </h1>
      <p className="mt-6 text-lg">
        This page hit a problem. Reloading usually fixes it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <ButtonLink to="/" variant="outline" reloadDocument>
          Back to events
        </ButtonLink>
      </div>
    </main>
  )
}

class Boundary extends Component {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  componentDidCatch(error, info) {
    console.error(error, info.componentStack)
  }

  render() {
    return this.state.crashed ? <Crashed /> : this.props.children
  }
}

// Catches a crash in the page it wraps. Going to another page starts
// fresh, so one broken page doesn't break the rest.
export default function ErrorBoundary({ children }) {
  const { pathname } = useLocation()
  return <Boundary key={pathname}>{children}</Boundary>
}
