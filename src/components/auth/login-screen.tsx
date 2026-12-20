import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

export function LoginScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [needsSetup, setNeedsSetup] = useState(false)

  useEffect(() => {
    fetch('/api/auth-check')
      .then((r) => r.json())
      .then((d) => {
        if (d.needsSetup) { setNeedsSetup(true); setMode('signup') }
      })
      .catch(() => {})
      .finally(() => setReady(true))
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: mode, email: email.trim(), name: name.trim(), password }),
      })
      const data = await res.json().catch(() => ({}))
      if (data.ok) {
        window.location.reload()
        return
      }
      setError(data.error || 'Kuch ghalat ho gaya, dobara try karein')
    } catch {
      setError('Connection nahi bana, dobara try karein')
    }
    setLoading(false)
  }

  const inputCls =
    'w-full rounded-xl border border-black/10 bg-white/80 px-4 py-3 text-[15px] text-neutral-900 placeholder-neutral-400 outline-none transition-all duration-200 focus:border-violet-500 focus:ring-4 focus:ring-violet-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white'

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#f6f6f8] px-4 py-8 dark:bg-[#0b0b10]">
      <div
        className={`w-full max-w-[400px] transition-all duration-500 ease-out ${ready ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`}
      >
        <div className="rounded-3xl bg-white p-7 shadow-[0_20px_60px_rgba(0,0,0,0.08)] ring-1 ring-black/5 sm:p-8 dark:bg-[#15151d] dark:ring-white/10">
          <div className="mb-6 flex flex-col items-center text-center">
            <img src="/logo-icon.png" alt="Nexora" className="mb-3 h-14 w-14 rounded-2xl" />
            <h1 className="text-[22px] font-bold tracking-tight text-neutral-900 dark:text-white">Nexora</h1>
            <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
              {needsSetup
                ? 'Pehla account banayein — aap owner honge'
                : mode === 'signup'
                  ? 'Naya account banayein'
                  : 'Apne account mein login karein'}
            </p>
          </div>

          {!needsSetup && (
            <div className="mb-5 grid grid-cols-2 rounded-xl bg-neutral-100 p-1 dark:bg-white/5">
              {(['login', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMode(m); setError('') }}
                  className={`rounded-lg py-2 text-sm font-medium transition-all duration-200 ${
                    mode === m
                      ? 'bg-white text-neutral-900 shadow-sm dark:bg-white/10 dark:text-white'
                      : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                  }`}
                >
                  {m === 'login' ? 'Login' : 'Sign up'}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'signup' && (
              <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Naam (optional)" autoComplete="name" className={inputCls} disabled={loading} />
            )}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="Email" autoComplete="email" required autoFocus className={inputCls} disabled={loading} />
            <div className="relative">
              <input type={showPw ? 'text' : 'password'} value={password}
                onChange={(e) => setPassword(e.target.value)} placeholder="Password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required minLength={mode === 'signup' ? 8 : 1} className={`${inputCls} pr-16`} disabled={loading} />
              <button type="button" onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-neutral-400 transition-colors hover:text-neutral-700 dark:hover:text-neutral-200">
                {showPw ? 'Hide' : 'Show'}
              </button>
            </div>
            {mode === 'signup' && (
              <p className="px-1 text-xs text-neutral-400">Password kam az kam 8 characters</p>
            )}
            {error && (
              <div className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 ring-1 ring-red-100 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/20">
                {error}
              </div>
            )}
            <button type="submit" disabled={loading || !email || !password}
              className="w-full rounded-xl bg-violet-600 py-3 text-[15px] font-semibold text-white transition-all duration-200 hover:bg-violet-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50">
              {loading ? 'Ek lamha…' : mode === 'signup' ? 'Account banayein' : 'Login karein'}
            </button>
          </form>
        </div>
        <p className="mt-5 text-center text-xs text-neutral-400">Nexora — Your AI workforce, on autopilot</p>
      </div>
    </div>
  )
}
