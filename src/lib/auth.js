import { removeAvatar } from './profiles'
import { supabase } from './supabase'

// Supabase's error messages are written for developers. These are the
// ones people actually run into, in plain words.
export function authErrorMessage(error) {
  const message = error?.message ?? ''
  if (error?.status === 429 || /rate limit/i.test(message)) {
    return 'Too many tries. Wait a minute and try again.'
  }
  if (/invalid login credentials/i.test(message)) {
    return 'That email and password don’t match.'
  }
  if (/already registered|already exists/i.test(message)) {
    return 'There’s already an account with that email. Try logging in.'
  }
  if (/email not confirmed/i.test(message)) {
    return 'Check your email and click the link to confirm your account first.'
  }
  if (/password/i.test(message)) return message
  return 'Something went wrong. Try again.'
}

// Makes an account. `session` is null when Supabase is set to make people
// confirm their email first.
export async function signUp({ name, email, password }) {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      // The sign-up trigger copies this into the new profile.
      data: { display_name: name.trim() },
      // The confirmation email's link comes back to this site (the live
      // one, or this computer while developing). It has to be on the
      // project's Redirect URLs list.
      emailRedirectTo: window.location.origin,
    },
  })
  if (error) throw new Error(authErrorMessage(error))
  return { session: data.session }
}

export async function logIn({ email, password }) {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) throw new Error(authErrorMessage(error))
}

export async function logOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw new Error(authErrorMessage(error))
}

// "Forgot your password?": emails a link that opens /new-password, logged
// in, to choose a new one. Supabase answers the same whether or not
// there's an account with that email, so nobody can use this to find out
// who has one. (The link's address has to be on the project's Redirect URLs
// list: Supabase → Authentication → URL Configuration.)
export async function sendPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/new-password`,
  })
  if (error) throw new Error(authErrorMessage(error))
}

// Sets a new password for whoever's logged in (from Settings, or after
// the emailed link).
export async function setNewPassword(password) {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw new Error(authErrorMessage(error))
}

// Deletes your account and everything that's yours (migration 0016), then
// logs this browser out. Your photo goes first, from storage (the database
// can't reach it).
export async function deleteMyAccount() {
  const { data } = await supabase.auth.getUser()
  const userId = data?.user?.id
  if (userId) {
    // No photo is fine; it's the account that matters.
    await removeAvatar(userId).catch(() => {})
  }
  const { error } = await supabase.rpc('delete_my_account')
  if (error) throw new Error('Your account wasn’t deleted. Try again.')
  // The account's gone, so only this browser's copy of the login remains.
  await supabase.auth.signOut({ scope: 'local' })
}
