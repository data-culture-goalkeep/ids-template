import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Button, Notice } from '../components/ui'

export function SignIn() {
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
    if (error) setError(error.message)
  }
  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12">
      <p className="text-sm font-medium text-forest">Goalkeep IDS</p>
      <h1 className="mt-1 text-3xl font-bold leading-tight">Enroll and track your program’s participants</h1>
      <p className="mt-3 text-ink-soft">Sign in with the Google account your organization registered for you.</p>
      <Button className="mt-8 w-full" onClick={go}>Sign in with Google</Button>
      {error && <div className="mt-4"><Notice kind="error">{error}</Notice></div>}
    </main>
  )
}

export function NotSetUp({ email, onSignOut, error }: { email?: string; onSignOut: () => void; error?: string | null }) {
  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12">
      <h1 className="text-2xl font-bold">{error ? 'Something went wrong' : 'Your account isn’t set up yet'}</h1>
      <p className="mt-3 text-ink-soft">
        {error ?? <>You signed in as <strong className="text-ink">{email}</strong>, but no one has added this email to the IDS. Ask your admin to add you, then sign in again.</>}
      </p>
      <Button variant="quiet" className="mt-8" onClick={onSignOut}>Sign out</Button>
    </main>
  )
}
