import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Button, Notice } from '../components/ui'
import { useT } from '../lib/i18n'

export function SignIn() {
  const [error, setError] = useState<string | null>(null)
  const t = useT()
  const go = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
    if (error) setError(error.message)
  }
  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12">
      <p className="text-sm font-medium text-forest">{t('signin.brand')}</p>
      <h1 className="mt-1 text-3xl font-bold leading-tight">{t('signin.title')}</h1>
      <p className="mt-3 text-ink">{t('signin.what')}</p>
      <p className="mt-6 text-[14px] text-ink-soft">{t('signin.sub')}</p>
      <Button className="mt-3 w-full" onClick={go}>{t('signin.button')}</Button>
      {error && <div className="mt-4"><Notice kind="error">{error}</Notice></div>}
    </main>
  )
}

export function NotSetUp({ email, onSignOut, error }: { email?: string; onSignOut: () => void; error?: string | null }) {
  const t = useT()
  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-12">
      <h1 className="text-2xl font-bold">{error ? t('signin.wrong') : t('signin.notSetUp')}</h1>
      <p className="mt-3 text-ink-soft">
        {error ?? t('signin.notSetUpBody', { email: email ?? '' })}
      </p>
      <Button variant="quiet" className="mt-8" onClick={onSignOut}>{t('signin.signOut')}</Button>
    </main>
  )
}
