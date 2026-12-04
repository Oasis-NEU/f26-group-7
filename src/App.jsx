import { lazy } from 'react'
import { Route, Routes } from 'react-router'
import {
  RequireAuth,
  RequireLoggedOut,
  RequireOnboarded,
} from './components/Guards'
import AppLayout from './layouts/AppLayout'
import AuthLayout from './layouts/AuthLayout'
import Home from './pages/Home'
import NotFound from './pages/NotFound'

// Pages download when first visited, so the first load is only what Home
// needs. (Home and Not found are small and come straight away.)
const Admin = lazy(() => import('./pages/Admin'))
const CreateEvent = lazy(() => import('./pages/CreateEvent'))
const EventDetail = lazy(() => import('./pages/EventDetail'))
const Explore = lazy(() => import('./pages/Explore'))
const Friends = lazy(() => import('./pages/Friends'))
const Login = lazy(() => import('./pages/Login'))
const Messages = lazy(() => import('./pages/Messages'))
const NewPassword = lazy(() => import('./pages/NewPassword'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Onboarding = lazy(() => import('./pages/Onboarding'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Profile = lazy(() => import('./pages/Profile'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Settings = lazy(() => import('./pages/Settings'))
const Signup = lazy(() => import('./pages/Signup'))
const Styleguide = lazy(() => import('./pages/Styleguide'))
const UserProfile = lazy(() => import('./pages/UserProfile'))
const Welcome = lazy(() => import('./pages/Welcome'))

// Every page on the site. Pages inside a layout route share its frame;
// pages inside a guard route only show when the guard allows it.
export default function App() {
  return (
    <Routes>
      {/* Logged-in people finish onboarding before anything else. */}
      <Route element={<RequireOnboarded />}>
        <Route element={<AppLayout />}>
          {/* Anyone can see these. */}
          <Route index element={<Home />} />
          <Route path="explore" element={<Explore />} />
          <Route path="events/:id" element={<EventDetail />} />
          <Route path="u/:username" element={<UserProfile />} />
          <Route path="styleguide" element={<Styleguide />} />
          <Route path="privacy" element={<Privacy />} />

          {/* These need an account. */}
          <Route element={<RequireAuth />}>
            <Route path="events/new" element={<CreateEvent />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:conversationId" element={<Messages />} />
            <Route path="friends" element={<Friends />} />
            <Route path="profile" element={<Profile />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="settings" element={<Settings />} />
            <Route path="admin" element={<Admin />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>

      <Route element={<AuthLayout />}>
        <Route path="welcome" element={<Welcome />} />
        {/* The emailed reset link logs you in, so no guard here. */}
        <Route path="new-password" element={<NewPassword />} />
        <Route element={<RequireLoggedOut />}>
          <Route path="login" element={<Login />} />
          <Route path="signup" element={<Signup />} />
          <Route path="reset-password" element={<ResetPassword />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route path="onboarding" element={<Onboarding />} />
        </Route>
      </Route>
    </Routes>
  )
}
