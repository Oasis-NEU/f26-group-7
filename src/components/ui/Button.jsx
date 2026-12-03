import { Link } from 'react-router'

// Solid is for the main action on a screen; outline is for the rest.
const VARIANTS = {
  solid: 'border-ink bg-ink text-on-ink',
  outline: 'border-ink',
}

function classes(variant, className = '') {
  return `inline-flex items-center justify-center gap-2 border-2 px-4 py-3 text-[15px] font-bold disabled:opacity-50 aria-disabled:opacity-50 ${VARIANTS[variant]} ${className}`
}

// `busy`: looks disabled and ignores presses while something saves, but
// (unlike `disabled`) keeps keyboard focus, so a button pressed with the
// keyboard can be pressed again once it's done. For buttons people press
// repeatedly, like Going and Interested.
export function Button({
  variant = 'solid',
  type = 'button',
  className,
  busy = false,
  onClick,
  ...props
}) {
  return (
    <button
      type={type}
      className={classes(variant, className)}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault()
        else onClick?.(event)
      }}
      {...props}
    />
  )
}

// Looks like a button but goes somewhere. `to` is a page on this site;
// `href` is another website, which opens in a new tab.
export function ButtonLink({ variant = 'solid', className, href, ...props }) {
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className={classes(variant, className)}
        {...props}
      />
    )
  }
  return <Link className={classes(variant, className)} {...props} />
}
