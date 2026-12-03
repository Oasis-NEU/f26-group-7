// What to tell someone when something they did didn't work.
//
// Errors written for people pass through: ours ("There's already a request
// between you two."), the database's ("Slow down: that's more than 20
// messages in a minute.", "You can only add your friends."). Technical
// ones (a security rule's wording, a dropped connection) become
// `fallback`, which says what didn't happen.

const TECHNICAL =
  /row-level security|violates|duplicate key|permission denied|null value|invalid input|syntax|JWT|schema cache|relation|column|function .*does not exist|Failed to fetch|NetworkError|Load failed|timeout/i

export function errorText(error, fallback = 'That didn’t work. Try again.') {
  if (!error) return null
  const message = error.message ?? ''
  if (!message || TECHNICAL.test(message)) return fallback
  return message
}
