import { ArrowRight, Check, LockKeyhole, MessageCircle, Moon, Phone, ShieldCheck, Sun, X } from 'lucide-react'
import { useState } from 'react'
import AuthCard from './AuthCard.jsx'
import './HushnestLanding.css'

function Mark({ size = 28 }) {
  return <span className="hn-mark" style={{ width: size, height: size }}><MessageCircle size={size * .56} strokeWidth={2.4} /></span>
}

export default function HushnestLanding({ onAuthenticated, theme, onToggleTheme }) {
  const [authMode, setAuthMode] = useState(null)

  return <main className="hushnest-screen" data-theme={theme}>
    <nav className="hn-nav" aria-label="Hushnest navigation">
      <button className="hn-brand" type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Mark /><span>hushnest</span></button>
      <div className="hn-nav-actions"><button className="hn-login" type="button" onClick={() => setAuthMode('login')}>Log in</button><button className="hn-theme" type="button" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button></div>
    </nav>

    <section className="hn-hero">
      <div className="hn-hero-copy"><p className="hn-eyebrow"><i /> A quieter place to talk</p><h1>Conversations,<br /><em>kept close.</em></h1><p className="hn-lead">Hushnest is a private space for the people you choose. Find each other with a six-digit ID — no phone number needed.</p><div className="hn-hero-actions"><button className="hn-primary" type="button" onClick={() => setAuthMode('signup')}>Create your space <ArrowRight size={18} /></button><button className="hn-secondary" type="button" onClick={() => setAuthMode('login')}>I have an account</button></div><div className="hn-assurance"><span><Check size={14} /> Your ID, not your number</span><span><Check size={14} /> You choose who connects</span></div></div>
      <div className="hn-product-preview" aria-label="Hushnest chat preview"><div className="hn-preview-top"><span className="hn-avatar">AM</span><span><b>Aanya</b><small><i /> Online</small></span><Phone size={17} /></div><div className="hn-preview-messages"><p className="them">Did you reach home okay?<time>8:42 PM</time></p><p className="me">Just got in. Thanks for checking in.<time>8:43 PM <Check size={12} /></time></p><p className="them">Good. Rest well 🌙<time>8:43 PM</time></p></div><div className="hn-preview-compose"><span>Write a message</span><b><ArrowRight size={15} /></b></div><div className="hn-id-card"><span>YOUR HUSHNEST ID</span><strong>482 196</strong><small>Share it only with people you trust.</small></div></div>
    </section>

    <section className="hn-details"><article><span className="hn-detail-icon"><LockKeyhole size={19} /></span><h2>Private starts with control.</h2><p>Your phone number stays out of the conversation. Your Hushnest ID is all you need to connect.</p></article><article className="hn-detail-id"><span>HOW YOU CONNECT</span><strong>482 196</strong><p>A six-digit ID, made for sharing with intention.</p></article><article><span className="hn-detail-icon"><ShieldCheck size={20} /></span><h2>Made for your circle.</h2><p>Accept requests, mute distractions, and block whenever you need to. Your space, your rules.</p></article></section>

    <section className="hn-closing"><div><p className="hn-eyebrow"><i /> Ready when you are</p><h2>Make room for the conversations that matter.</h2></div><button className="hn-primary" type="button" onClick={() => setAuthMode('signup')}>Start chatting <ArrowRight size={18} /></button></section>
    <footer className="hn-footer"><span><Mark size={22} /> hushnest</span><small>Private chat, on your terms.</small></footer>

    {authMode && <div className="hn-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setAuthMode(null)}><section className="hn-auth-sheet" role="dialog" aria-modal="true" aria-label={authMode === 'signup' ? 'Create account' : 'Log in'}><button className="hn-close" type="button" aria-label="Close" onClick={() => setAuthMode(null)}><X size={18} /></button><AuthCard initialMode={authMode} onAuthenticated={onAuthenticated} /></section></div>}
  </main>
}
