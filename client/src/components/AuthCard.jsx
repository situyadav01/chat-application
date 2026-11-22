import { useEffect, useState } from 'react'
import { ArrowRight, Eye, EyeOff, Mail, Lock, UserRound } from 'lucide-react'

export default function AuthCard({ onAuthenticated, initialMode = 'signup' }) {
  const [mode, setMode] = useState(initialMode)
  const [showPassword, setShowPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeIsError, setNoticeIsError] = useState(false)
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [user, setUser] = useState(null)
  const isSignup = mode === 'signup'

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!data?.user) return
        setUser(data.user)
        onAuthenticated(data.user)
      })
      .catch(() => {})
  }, [])

  function changeMode(nextMode) {
    setMode(nextMode)
    setNotice('')
    setNoticeIsError(false)
    setErrors({})
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const name = formData.get('name')?.trim()
    const email = isSignup ? formData.get('email').trim() : ''
    const rawIdentifier = isSignup ? '' : formData.get('identifier').trim()
    // Let people paste or type an ID the way it is commonly displayed: 123 456 or 123-456.
    const compactId = rawIdentifier.replace(/[\s-]/g, '')
    const identifier = /^\d{6}$/.test(compactId) ? compactId : rawIdentifier
    const password = formData.get('password')
    const nextErrors = {}

    if (isSignup && !name) nextErrors.name = 'Please enter your name.'
    if (isSignup && !email) nextErrors.email = 'Please enter your email address.'
    else if (isSignup && !/^\S+@\S+\.\S+$/.test(email)) nextErrors.email = 'Enter a valid email address.'
    if (!isSignup && !identifier) nextErrors.identifier = 'Enter your Hushnest ID, email, or username.'
    if (!password) nextErrors.password = 'Please enter your password.'
    else if (isSignup && password.length < 8) nextErrors.password = 'Use at least 8 characters.'

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setNotice('Please fix the highlighted fields and try again.')
      setNoticeIsError(true)
      return
    }

    setIsSubmitting(true)
    setNotice('')
    setNoticeIsError(false)

    try {
      const response = await fetch(`/api/auth/${isSignup ? 'signup' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, email, identifier, password }),
      })
      const data = await response.json()

      if (!response.ok) {
        setNotice(data.message || 'Something went wrong. Please try again.')
        setNoticeIsError(true)
        return
      }

      form.reset()
      setUser(data.user)
      onAuthenticated(data.user)
      setNotice(isSignup
        ? `Welcome to Hushnest, ${data.user.name}. Your ID is ${data.user.connectXId}.`
        : `Welcome back, ${data.user.name}.`)
    } catch {
      setNotice('Could not reach the server. Check that the backend is running.')
      setNoticeIsError(true)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    !user &&
    <section className={`auth-card ${isSignup ? 'auth-card--signup' : 'auth-card--login'}`}>
      <div className="auth-heading">
        <div className="eyebrow"><span className="status-dot" /> {isSignup ? 'YOUR PEOPLE, YOUR SPACE' : 'SECURE SIGN IN'}</div>
        <h2>{isSignup ? <>Make room for<br />better conversations.</> : 'Welcome back.'}</h2>
        <p>{isSignup ? 'Create your account and get your own Hushnest ID.' : 'Sign in with your six-digit Hushnest ID, email, or username.'}</p>
      </div>

      <div className="auth-tabs" role="tablist" aria-label="Account type">
        <button className={isSignup ? 'active' : ''} onClick={() => changeMode('signup')} type="button" role="tab" aria-selected={isSignup} aria-controls="auth-form">Create account</button>
        <button className={!isSignup ? 'active' : ''} onClick={() => changeMode('login')} type="button" role="tab" aria-selected={!isSignup} aria-controls="auth-form">Log in</button>
      </div>

      <form id="auth-form" onSubmit={handleSubmit} noValidate>
        {isSignup && (
          <label className="field">
            <span>Your name</span>
            <div className={`input-wrap ${errors.name ? 'input-error' : ''}`}><UserRound size={18} /><input name="name" autoComplete="name" placeholder="e.g. Situ Kumar" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'name-error' : undefined} /></div>
            {errors.name && <small id="name-error" className="field-error">{errors.name}</small>}
          </label>
        )}
        <label className="field">
          <span>{isSignup ? 'Email address' : 'Hushnest ID, email, or username'}</span>
          <div className={`input-wrap ${errors.email || errors.identifier ? 'input-error' : ''}`}>
            {isSignup ? <Mail size={18} /> : <UserRound size={18} />}
            <input type={isSignup ? 'email' : 'text'} name={isSignup ? 'email' : 'identifier'} autoComplete={isSignup ? 'email' : 'username'} autoCapitalize="none" spellCheck="false" placeholder={isSignup ? 'you@example.com' : 'e.g. 123456, you@example.com, or @username'} aria-invalid={Boolean(errors.email || errors.identifier)} aria-describedby={errors.email ? 'email-error' : errors.identifier ? 'identifier-error' : undefined} />
          </div>
          {errors.email && <small id="email-error" className="field-error">{errors.email}</small>}
          {errors.identifier && <small id="identifier-error" className="field-error">{errors.identifier}</small>}
          {!isSignup && <small className="field-hint">Your ID is six digits. Spaces or dashes are accepted.</small>}
        </label>
        <label className="field">
          <span>Password</span>
          <div className={`input-wrap ${errors.password ? 'input-error' : ''}`}>
            <Lock size={18} />
            <input type={showPassword ? 'text' : 'password'} name="password" autoComplete={isSignup ? 'new-password' : 'current-password'} placeholder="At least 8 characters" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'password-error' : undefined} />
            <button className="icon-button" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(v => !v)}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors.password && <small id="password-error" className="field-error">{errors.password}</small>}
        </label>
        <button className="submit-button" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Please wait...' : isSignup ? 'Create my account' : 'Log in'} <ArrowRight size={18} /></button>
      </form>
      {notice && <p className={`notice ${noticeIsError ? 'notice-error' : ''}`} role="status">{notice}</p>}
      <p className="form-footnote">By continuing, you agree to use Hushnest respectfully and keep your account secure.</p>
    </section>
  )
}
