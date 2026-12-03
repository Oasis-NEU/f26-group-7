import { Link } from 'react-router'
import Avatar from './ui/Avatar'

// One person in a list: photo, name and @username linking to their page,
// their school, an optional note ("2 friends in common"), and any buttons
// passed as children.
export default function PersonRow({ person, note, children }) {
  const name = person.displayName || person.username
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-rule-light py-4 first:border-t-0">
      <Avatar name={name} src={person.avatarUrl} />
      <div className="min-w-0 flex-1">
        <Link
          to={`/u/${person.username}`}
          className="text-lg font-bold hover:underline"
        >
          {name}
        </Link>
        <p className="text-[15px] text-muted">
          @{person.username}
          {person.school && `, ${person.school}`}
        </p>
        {note && <p className="mt-1 text-[15px]">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </li>
  )
}
