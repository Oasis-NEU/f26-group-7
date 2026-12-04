import { Link } from 'react-router'
import { usePageTitle } from '../lib/pageTitle'

function Section({ id, title, children }) {
  return (
    <section
      id={id}
      className="grid gap-3 border-t-2 border-ink pt-6 pb-10 text-[17px]"
    >
      <h2 className="text-title font-extrabold">{title}</h2>
      {children}
    </section>
  )
}

const external = (href, text) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="font-bold underline"
  >
    {text}
  </a>
)

// /privacy: what Espial keeps, who sees it, and where the events and map
// come from. Linked from the footer of every page.
export default function Privacy() {
  usePageTitle('Privacy and sources')
  return (
    <main className="mx-auto max-w-content px-4 py-12 md:px-10">
      <div className="max-w-2xl">
        <h1 className="text-display font-extrabold text-balance">
          Privacy and sources
        </h1>
        <p className="mt-6 text-lg">
          Espial is a student project for finding small events near the T in
          Boston. There are no ads, and nothing is sold or shared for marketing.
        </p>

        <div className="mt-10">
          <Section title="What we keep">
            <ul className="grid list-disc gap-2 pl-5">
              <li>
                Your account: email and password (the password is stored
                scrambled, by Supabase, our database host).
              </li>
              <li>
                Your profile: name, username, photo, bio, school, favorite
                niches, home T stop, and your privacy and notification settings.
              </li>
              <li>
                What you do: events you’re going to, interested in or saved,
                friends and requests, chats and their messages, plan answers and
                poll votes, events you post, reports and blocks.
              </li>
            </ul>
          </Section>

          <Section title="Who sees what">
            <ul className="grid list-disc gap-2 pl-5">
              <li>
                Anyone can see your name, username, photo, bio, school and
                niches.
              </li>
              <li>
                Your home stop, settings, saved events, blocks and reports are
                only ever yours. (Admins see reports, never who you blocked.)
              </li>
              <li>
                The events you’re going to or interested in follow your privacy
                setting: everyone logged in, friends, or only you. Blocked
                people never see them.
              </li>
              <li>Only a chat’s members can read it.</li>
              <li>Counts like “12 going” and Trending never say who.</li>
            </ul>
            <p>
              The database enforces all of this, not just the website. Change
              your settings in{' '}
              <Link to="/settings" className="font-bold underline">
                Settings
              </Link>
              .
            </p>
          </Section>

          <Section title="Other services your browser talks to">
            <ul className="grid list-disc gap-2 pl-5">
              <li>
                {external('https://vercel.com', 'Vercel')} hosts the website,
                and like any website host sees your IP address when you visit.
              </li>
              <li>
                {external('https://supabase.com', 'Supabase')} stores everything
                above.
              </li>
              <li>
                The map’s streets come from{' '}
                {external('https://openfreemap.org', 'OpenFreeMap')}, which sees
                your IP address when the map loads, like any website.
              </li>
              <li>
                Google Maps and Google Calendar only when you click “Directions”
                or “Add to Google Calendar”.
              </li>
            </ul>
            <p>No cookies or trackers for advertising or analytics.</p>
          </Section>

          <Section title="Deleting your account">
            <p>
              In{' '}
              <Link to="/settings" className="font-bold underline">
                Settings
              </Link>
              , Delete account removes your account and everything that’s yours,
              straight away. Events you posted that are already published stay,
              without your name.
            </p>
          </Section>

          <Section id="sources" title="Where events come from">
            <ul className="grid list-disc gap-2 pl-5">
              <li>
                The public event calendars of Northeastern, MassArt, Suffolk,
                Emmanuel, Boston University, MIT and Boston College. Each event
                links back to its calendar.
              </li>
              <li>
                Calendars that organizations publish for anyone to subscribe to:
                the Downtown Boston Alliance, Fenway Community Center, Emerson
                Theatres, Boston Lyric Opera, New England Conservatory and
                Northeastern’s Snell Library, and the Boston Public Library’s
                events feed.
              </li>
              <li>
                Concerts from {external('https://www.jambase.com', 'JamBase')},
                linking to their ticket pages.
              </li>
              <li>
                Ticketmaster’s Discovery API, once it’s switched on. Those
                events link back to Ticketmaster.
              </li>
              <li>Events people post here, after an admin approves them.</li>
            </ul>
            <p>
              Espial checks its sources twice a day and only keeps events for as
              long as they’re coming up. If you run an event and want it changed
              or taken down, use Report on its page and we’ll act within a day.
            </p>
          </Section>

          <Section title="Map credits">
            <p>
              T lines and stops: MBTA data provided by the Massachusetts
              Department of Transportation (
              {external('https://www.mbta.com/developers', 'MassDOT')}). Map:{' '}
              {external('https://openfreemap.org', 'OpenFreeMap')} ©{' '}
              {external('https://openmaptiles.org', 'OpenMapTiles')}, data from{' '}
              {external(
                'https://www.openstreetmap.org/copyright',
                'OpenStreetMap',
              )}{' '}
              contributors. Event addresses are placed on the map with
              OpenStreetMap’s Nominatim search. Espial isn’t affiliated with or
              endorsed by any of them.
            </p>
          </Section>
        </div>
      </div>
    </main>
  )
}
