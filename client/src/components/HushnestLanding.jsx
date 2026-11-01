import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Moon, Pause, Play, Sun, X } from 'lucide-react'
import AuthCard from './AuthCard.jsx'
import './HushnestLanding.css'

const slides = [
  {
    hero: true, late: true, duration: 5200, kicker: 'Meet Hushnest',
    title: 'Chat, *privately.', description: 'A calmer way to talk. Watch how it works.',
  },
  {
    duration: 6500, kicker: '01 · Your number stays yours',
    title: 'No phone number. *Just six digits.',
    description: 'Share a private ID. People find you, and you decide who gets in.',
    demo: 'id',
  },
  {
    duration: 7000, kicker: '02 · Private by default',
    title: 'Messages that *vanish* when you say.',
    description: 'Turn on disappearing messages: 24 hours, 7 days or 90 days.',
    demo: 'disappearing',
  },
  {
    duration: 8000, kicker: '03 · Chat made easy',
    title: 'Swipe to reply. *Tap to react.',
    description: 'Quick replies, reactions, typing and read ticks, all quiet and fast.',
    demo: 'chat',
  },
  {
    duration: 6500, kicker: '04 · Everything in one place',
    title: 'Photos, links and *docs,* sorted.',
    description: 'Open a friend’s profile and find all shared media, links and documents separately.',
    demo: 'shared',
  },
  {
    duration: 6000, kicker: '05 · Talk face to face',
    title: 'Voice or video, *one tap.',
    description: 'No links to paste, no setup. Just ring.',
    demo: 'call',
  },
  {
    duration: 7000, kicker: '06 · Yours to control',
    title: 'Block. Mute. *Your rules.',
    description: 'Blocked chats stay in your list, muted chats show a banner, just like you’d expect.',
    demo: 'controls',
  },
  {
    duration: 5500, kicker: '07 · Day or night',
    title: 'Calm in *both* light and dark.',
    description: 'Switch the whole app with a single button.',
    demo: 'theme',
  },
  {
    hero: true, duration: 0, kicker: 'Ready when you are',
    title: 'Say hello with *six digits.', description: 'Private. Calm. Yours.',
  },
]

function Logo() {
  return (
    <div className="hn-logo" aria-label="Hushnest">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="3" y="3" width="58" height="58" rx="18" />
        <path d="M20 20h24a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H33l-8 7v-7h-5a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4z" />
        <circle cx="26" cy="30.5" r="2" /><circle cx="32" cy="30.5" r="2" /><circle cx="38" cy="30.5" r="2" />
      </svg>
      <div>{'Hushnest'.split('').map((letter, index) => <span key={index} style={{ '--i': index }}>{letter}</span>)}</div>
    </div>
  )
}

function MessageDemo({ kind }) {
  const [light, setLight] = useState(false)
  const [callStatus, setCallStatus] = useState('Calling…')
  const [enabled, setEnabled] = useState([false, false, false])

  useEffect(() => {
    if (kind !== 'call') return undefined
    const ring = window.setTimeout(() => setCallStatus('Ringing…'), 1200)
    const connected = window.setTimeout(() => setCallStatus('0:00'), 2800)
    return () => { window.clearTimeout(ring); window.clearTimeout(connected) }
  }, [kind])

  useEffect(() => {
    if (kind !== 'controls') return undefined
    const timers = [1200, 3000, 4800].map((delay, index) => window.setTimeout(
      () => setEnabled((current) => current.map((value, item) => item === index || value)),
      delay,
    ))
    return () => timers.forEach(window.clearTimeout)
  }, [kind])

  useEffect(() => {
    if (kind !== 'theme') return undefined
    const timer = window.setInterval(() => setLight((current) => !current), 1600)
    return () => window.clearInterval(timer)
  }, [kind])

  if (kind === 'id') {
    return <div className="hn-phone hn-demo-id"><div className="hn-mid"><small>Instead of</small><span className="hn-old">+91 98765 43210</span><small>Your ID</small><div className="hn-digits">{'482196'.split('').map((digit, index) => <span key={index} style={{ '--i': index }}>{digit}</span>)}</div></div></div>
  }
  if (kind === 'disappearing') {
    return <div className="hn-phone"><Header subtitle="⏱ Disappearing: 24h" /><div className="hn-messages"><span className="hn-chip hn-pop" style={{ '--delay': '.2s' }}>You turned on disappearing messages</span><div className="hn-bubble in hn-vanish" style={{ '--delay': '.9s' }}>Meet at the café?</div><div className="hn-bubble out hn-vanish" style={{ '--delay': '1.8s' }}>On my way ☺</div></div></div>
  }
  if (kind === 'chat') {
    return <div className="hn-phone"><Header subtitle="Online" /><div className="hn-messages"><div className="hn-bubble in hn-pop" style={{ '--delay': '.3s' }}>Dinner at 8?<span className="hn-reaction hn-pop" style={{ '--delay': '3s' }}>❤️</span></div><div className="hn-bubble out hn-pop" style={{ '--delay': '1.6s' }}><span className="hn-quote">↩ Dinner at 8?</span>Perfect, see you there</div><div className="hn-bubble in hn-pop hn-typing-bubble" style={{ '--delay': '3.8s' }} aria-label="Someone is typing"><i /><i /><i /></div></div></div>
  }
  if (kind === 'shared') {
    return <div className="hn-phone"><Header subtitle="Shared with you" /><div className="hn-shared">{[['🖼', 'Media', '24'], ['🔗', 'Links', '8'], ['📄', 'Docs', '5']].map(([icon, label, count], index) => <div className="hn-row hn-pop" style={{ '--delay': `${index * .7 + .3}s` }} key={label}><span>{icon} {label}</span><b>{count}</b></div>)}</div></div>
  }
  if (kind === 'call') {
    return <div className="hn-phone hn-call-demo"><div className="hn-mid"><div className="hn-call-avatar">P</div><b>papee</b><span>{callStatus}</span></div><div className="hn-call-controls"><span>🎙</span><span>📷</span><span>🔊</span><span className="end">✕</span></div></div>
  }
  if (kind === 'controls') {
    const labels = ['Block contact', 'Mute notifications', 'Disappearing messages']
    return <div className="hn-phone hn-settings-demo"><Header subtitle={enabled[0] ? 'Blocked' : 'Online'} /><div className="hn-settings">
      {labels.map((label, index) => <div key={label}>{label}<button className={`hn-switch${enabled[index] ? ' on' : ''}`} type="button" aria-label={label} aria-pressed={enabled[index]} /></div>)}
      <small>{enabled[2] ? 'New messages vanish after 24h.' : enabled[1] ? 'Muted. Chat stays, sounds don’t.' : enabled[0] ? 'Blocked. They can’t reach you.' : 'Everything open'}</small>
    </div></div>
  }
  return <div className="hn-phone" data-demo-theme={light ? 'light' : 'dark'}><Header subtitle="Online" trailing={light ? '☀' : '☾'} /><div className="hn-messages"><div className="hn-bubble in">Love the new look</div><div className="hn-bubble out">Calm, right?</div></div></div>
}

function Header({ subtitle, trailing }) {
  return <div className="hn-demo-header"><span className="hn-avatar">P</span><div><b>papee</b><small>{subtitle}</small></div>{trailing && <span className="hn-trailing">{trailing}</span>}</div>
}

export default function HushnestLanding({ onAuthenticated, theme, onToggleTheme }) {
  const [current, setCurrent] = useState(0)
  const [autoplay, setAutoplay] = useState(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [authMode, setAuthMode] = useState(null)
  const touchStart = useRef(null)
  const slide = slides[current]

  function goTo(index) {
    setCurrent(Math.max(0, Math.min(slides.length - 1, index)))
  }

  useEffect(() => {
    if (!autoplay || authMode !== null || !slide.duration) return undefined
    const timer = window.setTimeout(() => goTo(current + 1), slide.duration)
    return () => window.clearTimeout(timer)
  }, [autoplay, authMode, current, slide.duration])

  useEffect(() => {
    function onKeyDown(event) {
      if (authMode !== null || /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) return
      if (event.key === 'ArrowRight') goTo(current + 1)
      if (event.key === 'ArrowLeft') goTo(current - 1)
      if (event.key === ' ') { event.preventDefault(); setAutoplay((value) => !value) }
      if (event.key === 'Escape') setAuthMode(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [authMode, current])

  function openAuth(mode) {
    setAuthMode(mode)
  }

  function handlePointerDown(event) {
    touchStart.current = { x: event.clientX, y: event.clientY }
  }

  function handlePointerUp(event) {
    if (!touchStart.current) return
    const dx = event.clientX - touchStart.current.x
    const dy = event.clientY - touchStart.current.y
    touchStart.current = null
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) goTo(current + (dx < 0 ? 1 : -1))
  }

  return (
    <main className="hushnest-screen" data-theme={theme} onPointerDown={handlePointerDown} onPointerUp={handlePointerUp}>
      <div className="hn-progress" aria-label={`Intro slide ${current + 1} of ${slides.length}`}>
        {slides.map((item, index) => <i key={index}><b key={`${current}-${index}`} className={index < current ? 'complete' : index === current && autoplay && item.duration ? 'running' : ''} style={{ '--duration': `${item.duration}ms` }} /></i>)}
      </div>
      <header className="hn-topbar">
        <div className="hn-brand"><i />Hushnest</div>
        <div className="hn-toolbar">
          <button type="button" className="hn-icon-button" onClick={() => setAutoplay((value) => !value)} aria-label={autoplay ? 'Pause slideshow' : 'Play slideshow'}>{autoplay ? <Pause size={15} /> : <Play size={15} />}</button>
          <button type="button" className="hn-icon-button" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</button>
          <button type="button" className="hn-skip" onClick={() => { setAutoplay(false); goTo(slides.length - 1) }}>Skip</button>
        </div>
      </header>

      <section className="hn-visual" aria-live="polite">
        {slide.hero
          ? <Logo key={`logo-${current}`} />
          : <MessageDemo key={`${current}-${slide.demo}`} kind={slide.demo} />}
      </section>

      <section className="hn-copy" key={`copy-${current}`}>
        <div className="hn-kicker">{slide.kicker}</div>
        <h1 className={slide.late ? 'late' : ''}>{slide.title.split(' ').map((word, index) => {
          const emphasized = word.startsWith('*')
          return <span key={`${word}-${index}`} className={`hn-word${emphasized ? ' emphasis' : ''}`} style={{ '--i': index }}>{word.replace(/^\*|\*$/g, '')}</span>
        })}</h1>
        <p>{slide.description}</p>
      </section>

      <footer className="hn-actions">
        {current > 0 && <button className="hn-nav-arrow" type="button" aria-label="Previous slide" onClick={() => goTo(current - 1)}><ArrowLeft size={17} /></button>}
        {current === slides.length - 1
          ? <button className="hn-primary" type="button" onClick={() => openAuth('signup')}>Get started <ArrowRight size={17} /></button>
          : <span className="hn-slide-count">{String(current + 1).padStart(2, '0')} <i>/</i> {String(slides.length).padStart(2, '0')}</span>}
        {current === slides.length - 1
          ? <button type="button" className="hn-text-button" onClick={() => goTo(0)}>Replay ↻</button>
          : <button className="hn-nav-arrow" type="button" aria-label="Next slide" onClick={() => goTo(current + 1)}><ArrowRight size={17} /></button>}
        <button className="hn-text-button hn-login-link" type="button" onClick={() => openAuth('login')}>I already have an account <ArrowRight size={13} /></button>
      </footer>

      {authMode && <div className="hn-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setAuthMode(null); if (autoplay) setAutoplay(true) } }}>
        <section className="hn-auth-sheet" role="dialog" aria-modal="true" aria-label={authMode === 'signup' ? 'Create account' : 'Log in'}>
          <button className="hn-close" type="button" aria-label="Close" onClick={() => setAuthMode(null)}><X size={18} /></button>
          <AuthCard initialMode={authMode} onAuthenticated={onAuthenticated} />
        </section>
      </div>}
    </main>
  )
}
