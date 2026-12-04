import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { fetchMyProfile } from '../lib/profiles'
import { supabase } from '../lib/supabase'
import { AuthContext } from '../lib/useAuth'

// { profile, failed }: `failed` when it couldn't be loaded (the network,
// say), which isn't the same as having no profile yet.
async function loadProfile() {
  try {
    return { profile: await fetchMyProfile(), failed: false }
  } catch (error) {
    console.error(error)
    return { profile: null, failed: true }
  }
}

// Keeps track of who's logged in and their profile, for the whole site.
// Supabase remembers logins in the browser, so a refresh stays logged in.
export default function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileFailed, setProfileFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  })

  // An email link that didn't work (used already, or over an hour old)
  // comes back as "#error=...&error_code=otp_expired" on whatever page
  // Supabase chose. Show the page that says so and offers a new link.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    if (hash.get('error_code') || hash.get('error')) {
      navigateRef.current('/new-password', { replace: true })
    }
  }, [])

  useEffect(() => {
    let currentUserId

    // Runs once at the start (with the saved login, if any), then on every
    // log in, log out and token refresh.
    const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession)

      // A "Forgot your password?" link logged you in: choose the new
      // password, wherever the link landed. (Supabase sends it to the
      // home page instead when /new-password isn't on its Redirect URLs.)
      if (event === 'PASSWORD_RECOVERY') {
        setTimeout(() => navigateRef.current('/new-password', { replace: true }), 0)
      }

      const userId = newSession?.user?.id ?? null
      // A token refresh (about hourly) keeps the same person logged in.
      if (userId === currentUserId) return
      currentUserId = userId

      if (!userId) {
        setProfile(null)
        setProfileFailed(false)
        setLoading(false)
        return
      }

      setLoading(true)
      // Calling Supabase inside this listener can freeze it, so load the
      // profile right after instead.
      setTimeout(async () => {
        const loaded = await loadProfile()
        if (currentUserId !== userId) return // logged out meanwhile
        setProfile(loaded.profile)
        setProfileFailed(loaded.failed)
        setLoading(false)
      }, 0)
    })

    return () => data.subscription.unsubscribe()
  }, [])

  // Pages call this after saving profile changes (and "Try again" after
  // the profile didn't load).
  const refreshProfile = useCallback(async () => {
    const loaded = await loadProfile()
    // A failed refresh keeps the profile already loaded, if there is one.
    setProfile((before) => (loaded.failed ? before : loaded.profile))
    setProfileFailed(loaded.failed)
  }, [])

  const value = useMemo(
    () => ({
      loading,
      user: session?.user ?? null,
      profile,
      profileFailed,
      refreshProfile,
    }),
    [loading, session, profile, profileFailed, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
