import { Link } from 'react-router'

// The bottom of every page: privacy, and where events come from.
export default function Footer() {
  return (
    <footer className="mx-auto max-w-content px-4 pt-10 pb-8 md:px-10">
      <div className="flex flex-wrap gap-x-6 gap-y-2 border-t-2 border-ink pt-4 text-sm">
        <span className="font-bold">Espial</span>
        <Link to="/privacy" className="underline">
          Privacy
        </Link>
        <Link to="/privacy#sources" className="underline">
          Where events come from
        </Link>
        {/* JamBase's attribution rule for its concert data. */}
        <a
          href="https://www.jambase.com"
          target="_blank"
          rel="nofollow noreferrer"
          className="underline"
        >
          Concert data powered by JamBase
        </a>
      </div>
    </footer>
  )
}
