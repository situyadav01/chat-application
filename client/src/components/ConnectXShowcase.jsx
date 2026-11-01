import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownLeft, ArrowUpRight, BellOff, Check, CheckCheck, Clock3, Copy, LockKeyhole,
  MessageCircle, Mic, Moon, Phone, Search, Shield, Sun, Users, Video,
} from 'lucide-react'
import './ConnectXShowcase.css'

const scenes = [
  {
    label: 'Private ID',
    title: 'Your ID. Your identity.',
    description: 'Find your people with a simple six-digit ID—no phone number required.',
    chips: ['6-digit private ID', 'No phone number needed', 'Roll a fresh one anytime'],
    icon: LockKeyhole,
  },
  {
    label: 'Real-time chat',
    title: 'Conversations that flow.',
    description: 'Chat in real time, see when someone is typing, and share the moments that matter.',
    chips: ['Soft, calm theme', 'Typing indicator & ticks', 'Reply, react, share photos'],
    icon: MessageCircle,
  },
  {
    label: 'Privacy controls',
    title: 'You choose who gets in.',
    description: 'Set boundaries for every connection, right from your conversation.',
    chips: ['Block like WhatsApp', 'Mute with a banner', 'Disappearing messages'],
    icon: Shield,
  },
  {
    label: 'Voice & video',
    title: 'A little closer, wherever you are.',
    description: 'Move from messages to a call, with simple controls close at hand.',
    chips: ['Voice & video calls', 'Mute, camera, speaker', 'Call history in chat'],
    icon: Phone,
  },
  {
    label: 'Your account',
    title: 'Private by choice. Simple by design.',
    description: 'Your account stays yours, with thoughtful privacy and a look that feels right.',
    chips: ['Just your email', 'Your ID reserved', 'Light & dark theme'],
    icon: Sun,
  },
]

const durations = [7500, 11000, 12000, 9000, 9000]

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false
}

function PhoneScene({ index, onNavigate, onFocusCapture, onBlurCapture, onMouseEnter, onMouseLeave, onWheel, onPointerDown, onPointerUp }) {
  const sceneContent = [
    <div className="cx-demo-id" key="id">
      <span className="cx-demo-eyebrow">MY HUSHNEST ID</span>
      <div className="cx-demo-avatar">SK</div>
      <strong>Situ Kumar</strong>
      <span className="cx-demo-handle">@situcodex_</span>
      <div className="cx-demo-number">482&nbsp; 196 <button type="button" aria-label="Copy private ID"><Copy size={14} /></button></div>
      <label className="cx-demo-search"><Search size={15} /><input aria-label="Find a friend by ID" placeholder="Find a friend by ID" maxLength={6} inputMode="numeric" /></label>
      <div className="cx-demo-note"><LockKeyhole size={14} /> Your phone number stays private</div>
    </div>,
    <div className="cx-demo-chat" key="chat">
      <div className="cx-demo-contact"><span className="cx-demo-avatar small">AM</span><span><b>Alex Morgan</b><small>typing…</small></span><Phone size={16} /></div>
      <span className="cx-demo-day">TODAY, 10:42 AM</span>
      <p className="cx-demo-bubble received">Hey! Did you see the photos from yesterday?</p>
      <p className="cx-demo-bubble sent">Just saw them — that was such a good day <span>❤️</span><small>10:43 <CheckCheck size={12} /></small></p>
      <div className="cx-demo-reaction">❤️ &nbsp; 1</div>
      <p className="cx-demo-bubble received">We should do it again soon!</p>
      <div className="cx-demo-composer"><span>＋</span><span>Write a message</span><ArrowUpRight size={15} /></div>
    </div>,
    <div className="cx-demo-privacy" key="privacy">
      <div className="cx-demo-contact"><span className="cx-demo-avatar small">AM</span><span><b>Alex Morgan</b><small>Connection settings</small></span><Shield size={16} /></div>
      <div className="cx-demo-banner"><BellOff size={15} /><span><b>Notifications muted</b><small>Until tomorrow at 9:00 AM</small></span></div>
      <div className="cx-demo-setting"><span><b>Block contact</b><small>They can't call or message you</small></span><span className="cx-demo-switch" /></div>
      <div className="cx-demo-setting"><span><b>Disappearing messages</b><small>Messages disappear after</small></span><span className="cx-demo-value">7 days <ArrowUpRight size={12} /></span></div>
      <div className="cx-demo-setting"><span><b>Read receipts</b><small>Share when you've read a message</small></span><span className="cx-demo-switch on" /></div>
    </div>,
    <div className="cx-demo-calls" key="calls">
      <div className="cx-demo-contact"><span className="cx-demo-avatar small">AM</span><span><b>Alex Morgan</b><small>Hushnest call</small></span><Phone size={16} /></div>
      <div className="cx-demo-call-avatar">AM</div>
      <strong>Alex Morgan</strong>
      <span className="cx-demo-call-status">Connected · 08:42</span>
      <div className="cx-demo-call-actions"><span><Mic size={16} /><small>Mute</small></span><span><Video size={16} /><small>Camera</small></span><span><Phone size={16} /><small>Speaker</small></span></div>
      <div className="cx-demo-history"><Clock3 size={14} /><span><b>Call history</b><small><ArrowDownLeft size={11} /> Today, 10:18 AM · 8 min</small></span><Check size={14} /></div>
    </div>,
    <div className="cx-demo-account" key="account">
      <div className="cx-demo-avatar">SK</div>
      <strong>Situ Kumar</strong>
      <span className="cx-demo-handle">Your private account</span>
      <div className="cx-demo-account-row"><span><b>Email</b><small>s***@mail.com</small></span><Check size={15} /></div>
      <div className="cx-demo-account-row"><span><b>Hushnest ID</b><small>482 196 · Reserved for you</small></span><LockKeyhole size={15} /></div>
      <div className="cx-demo-theme"><span><Sun size={15} /> Light</span><span className="selected"><Moon size={15} /> Dark</span></div>
      <span className="cx-demo-secure"><Shield size={13} /> Your account, your rules</span>
    </div>,
  ]

  return (
    <div className="cx-phone-wrap" onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      <div className="cx-phone" onFocusCapture={onFocusCapture} onBlurCapture={onBlurCapture} onWheel={onWheel} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <div className="cx-phone-hardware"><div className="cx-phone-camera" /></div>
        <div className="cx-phone-screen">
          <div className="cx-phone-status"><span>9:41</span><span>●●● &nbsp; ▰</span></div>
          <div className="cx-phone-topbar"><span className="cx-app-mark"><MessageCircle size={16} /></span><b>hushnest</b><span className="cx-online-dot" /></div>
          <div className="cx-phone-scene" key={index}>
            {sceneContent[index]}
          </div>
          <nav className="cx-phone-dock" aria-label="Hushnest preview scenes">
            {scenes.map(({ label, icon: Icon }, sceneIndex) => (
              <button key={label} type="button" className={index === sceneIndex ? 'active' : ''} onClick={() => onNavigate(sceneIndex)} aria-label={`Show ${label} scene`} aria-current={index === sceneIndex ? 'step' : undefined}>
                <Icon size={16} />
              </button>
            ))}
          </nav>
          <div className="cx-phone-home" />
        </div>
      </div>
      <span className="cx-phone-glow" aria-hidden="true" />
    </div>
  )
}

export default function ConnectXShowcase() {
  const [sceneIndex, setSceneIndex] = useState(0)
  const [autoplay, setAutoplay] = useState(() => !prefersReducedMotion())
  const [timerVersion, setTimerVersion] = useState(0)
  const [pauseReasons, setPauseReasons] = useState({ phone: false, list: false, input: false })
  const pauseReasonsRef = useRef({ phone: false, list: false, input: false })
  const gestureRef = useRef(null)
  const lastWheelAtRef = useRef(0)
  const isPaused = Object.values(pauseReasons).some(Boolean)
  const scene = scenes[sceneIndex]

  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!preference) return undefined
    const onPreferenceChange = (event) => {
      if (event.matches) setAutoplay(false)
    }
    if (preference.addEventListener) preference.addEventListener('change', onPreferenceChange)
    else preference.addListener(onPreferenceChange)
    return () => {
      if (preference.removeEventListener) preference.removeEventListener('change', onPreferenceChange)
      else preference.removeListener(onPreferenceChange)
    }
  }, [])

  useEffect(() => {
    if (!autoplay || isPaused) return undefined
    const timer = window.setTimeout(() => {
      setSceneIndex((current) => (current + 1) % scenes.length)
      setTimerVersion((current) => current + 1)
    }, durations[sceneIndex])
    return () => window.clearTimeout(timer)
  }, [autoplay, isPaused, sceneIndex, timerVersion])

  function navigateTo(index) {
    setSceneIndex((index + scenes.length) % scenes.length)
    setTimerVersion((current) => current + 1)
  }

  function setPauseReason(reason, value) {
    const current = pauseReasonsRef.current
    if (current[reason] === value) return
    const next = { ...current, [reason]: value }
    pauseReasonsRef.current = next
    if (Object.values(current).some(Boolean) && !Object.values(next).some(Boolean)) {
      setTimerVersion((version) => version + 1)
    }
    setPauseReasons(next)
  }

  function toggleAutoplay() {
    setAutoplay((current) => !current)
    setTimerVersion((current) => current + 1)
  }

  function handleKeyDown(event) {
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault()
      navigateTo(sceneIndex + 1)
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault()
      navigateTo(sceneIndex - 1)
    }
  }

  function handleWheel(event) {
    const now = Date.now()
    if (Math.abs(event.deltaY) < 30 || now - lastWheelAtRef.current < 700) return
    event.preventDefault()
    lastWheelAtRef.current = now
    navigateTo(sceneIndex + (event.deltaY > 0 ? 1 : -1))
  }

  function handlePointerDown(event) {
    if (event.target.closest('button, input, textarea, select')) return
    gestureRef.current = { x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function handlePointerUp(event) {
    if (!gestureRef.current) return
    const deltaX = event.clientX - gestureRef.current.x
    const deltaY = event.clientY - gestureRef.current.y
    gestureRef.current = null
    if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY)) {
      navigateTo(sceneIndex + (deltaX < 0 ? 1 : -1))
    }
  }

  function handlePhoneFocus(event) {
    if (event.target.matches('input, textarea, select, [contenteditable="true"]')) setPauseReason('input', true)
  }

  function handlePhoneBlur(event) {
    if (!event.target.matches('input, textarea, select, [contenteditable="true"]')) return
    if (event.relatedTarget instanceof Element && event.relatedTarget.matches('input, textarea, select, [contenteditable="true"]')) return
    setPauseReason('input', false)
  }

  return (
    <section className="cx-showcase" aria-labelledby="cx-showcase-title" tabIndex={0} onKeyDown={handleKeyDown}>
      <div className="cx-showcase-heading">
        <div><span className="cx-kicker">A CLOSER LOOK</span><h2 id="cx-showcase-title">Connection, on your terms.</h2></div>
        <button className="cx-autoplay-toggle" type="button" onClick={toggleAutoplay} aria-label={autoplay ? 'Pause autoplay' : 'Play autoplay'} title={autoplay ? 'Pause autoplay' : 'Play autoplay'}>{autoplay ? '⏸' : '▶'}</button>
      </div>
      <div className="cx-showcase-layout">
        <div className="cx-showcase-device">
          <PhoneScene
            index={sceneIndex}
            onNavigate={navigateTo}
            onFocusCapture={handlePhoneFocus}
            onBlurCapture={handlePhoneBlur}
            onMouseEnter={() => setPauseReason('phone', true)}
            onMouseLeave={() => setPauseReason('phone', false)}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
          />
        </div>
        <div className="cx-showcase-copy">
          <span className="cx-scene-count">0{sceneIndex + 1} <span>/ 05</span></span>
          <h3>{scene.title}</h3>
          <p>{scene.description}</p>
          <div className={`cx-progress${autoplay && !isPaused ? '' : ' paused'}`} aria-hidden="true">
            <span key={`${sceneIndex}-${timerVersion}`} style={{ '--scene-duration': `${durations[sceneIndex]}ms` }} />
          </div>
          <ul className="cx-detail-chips" aria-label={`${scene.label} details`}>
            {scene.chips.map((chip, index) => <li key={chip} style={{ '--chip-index': index }}>{chip}</li>)}
          </ul>
          <nav className="cx-scene-index" aria-label="Choose a preview scene" onMouseEnter={() => setPauseReason('list', true)} onMouseLeave={() => setPauseReason('list', false)}>
            {scenes.map((item, index) => (
              <button key={item.label} type="button" className={sceneIndex === index ? 'active' : ''} onClick={() => navigateTo(index)} aria-current={sceneIndex === index ? 'step' : undefined}>
                <span>0{index + 1}</span><b>{item.label}</b><ArrowUpRight size={14} />
              </button>
            ))}
          </nav>
        </div>
      </div>
    </section>
  )
}
