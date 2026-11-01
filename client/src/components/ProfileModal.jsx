import { Check, Copy, LogOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './ProfileModal.css'

const themes = {
  nebula: ['#7c5cff', '#22d3ee', '#f472b6', '#a78bfa'], sunset: ['#f97316', '#f43f5e', '#facc15', '#fb923c'],
  ocean: ['#0ea5e9', '#6366f1', '#2dd4bf', '#38bdf8'], forest: ['#10b981', '#84cc16', '#06b6d4', '#34d399'],
  candy: ['#ec4899', '#a855f7', '#fb7185', '#f0abfc'], mono: ['#475569', '#94a3b8', '#1e293b', '#cbd5e1'],
}
const statusColors = { online: '#22c55e', idle: '#f59e0b', busy: '#ef4444', hidden: '#6b7280' }
const defaults = { about: '', avatarUrl: '', username: '', theme: 'nebula', status: 'online', statusText: '', privacy: { online: true, seen: true, read: true, req: true } }

function Avatar({ profile }) {
  const initial = (profile.name || '?').trim().slice(0, 1).toUpperCase()
  return profile.avatarUrl ? <img src={profile.avatarUrl} alt="Profile" /> : <span>{initial}</span>
}

async function squareJpeg(file) {
  const image = await new Promise((resolve, reject) => { const source = new Image(); source.onload = () => resolve(source); source.onerror = reject; source.src = URL.createObjectURL(file) })
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  const sx = (image.naturalWidth - side) / 2
  const sy = (image.naturalHeight - side) / 2
  const canvas = document.createElement('canvas')
  canvas.width = 256; canvas.height = 256
  canvas.getContext('2d').drawImage(image, sx, sy, side, side, 0, 0, 256, 256)
  return canvas.toDataURL('image/jpeg', .85)
}

export default function ProfileModal({ user, onSaved, onClose, toast, onLogout, isLoggingOut }) {
  const [tab, setTab] = useState('profile')
  const [value, setValue] = useState(() => ({ ...defaults, ...user, privacy: { ...defaults.privacy, ...user.privacy } }))
  const [saved, setSaved] = useState(() => JSON.stringify({ ...defaults, ...user, privacy: { ...defaults.privacy, ...user.privacy } }))
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const fileRef = useRef(null)
  const closeRef = useRef(null)
  const dirty = JSON.stringify(value) !== saved
  const colors = themes[value.theme] || themes.nebula

  useEffect(() => {
    closeRef.current?.focus()
    function key(event) { if (event.key === 'Escape') { if (!dirty || window.confirm('Discard unsaved changes?')) onClose() } }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [dirty, onClose])

  function update(key, next) { setValue((current) => ({ ...current, [key]: next })) }
  async function photo(event) { const file = event.target.files?.[0]; if (!file) return; if (!file.type.startsWith('image/')) return toast('Choose an image file.', true); try { update('avatarUrl', await squareJpeg(file)) } catch { toast('Could not prepare that image.', true) } }
  function copy() { navigator.clipboard.writeText(user.connectXId).then(() => { setCopied(true); toast('Hushnest ID copied'); setTimeout(() => setCopied(false), 2000) }) }
  async function save() {
    if (!value.name.trim()) return
    setSaving(true)
    try {
      const response = await fetch('/api/auth/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(value) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return toast(data.message || 'Could not save profile.', true)
      const next = { ...defaults, ...data.user, privacy: { ...defaults.privacy, ...data.user.privacy } }
      setValue(next); setSaved(JSON.stringify(next)); onSaved(data.user); toast('Profile saved ✓')
    } catch { toast('Could not save profile.', true) } finally { setSaving(false) }
  }
  const controls = [
    ['online', 'Show online status', "Friends can see when you're active"], ['seen', 'Show last seen', 'Display when you were last online'],
    ['read', 'Read receipts', 'Let others know you read their message'], ['req', 'Allow friend requests', 'Anyone with your ID can add you'],
  ]
  return <div className="cx-modal-backdrop" onMouseDown={() => (!dirty || window.confirm('Discard unsaved changes?')) && onClose()}>
    <section className="cx-sheet" style={{ '--c1': colors[0], '--c2': colors[1], '--c3': colors[2], '--ac': colors[3] }} role="dialog" aria-modal="true" aria-label="Edit profile" onMouseDown={(event) => event.stopPropagation()}>
      <div className="cx-hero"><i /><i /><i /><button ref={closeRef} className="cx-close" type="button" onClick={() => (!dirty || window.confirm('Discard unsaved changes?')) && onClose()} aria-label="Close">×</button></div>
      <div className="cx-identity"><button className="cx-avatar-ring" type="button" onClick={() => fileRef.current?.click()} aria-label="Change profile photo"><span><Avatar profile={value} /></span></button><button className="cx-camera" type="button" onClick={() => fileRef.current?.click()} aria-label="Choose profile photo">📷</button>{value.privacy.online && <i className="cx-status-dot" style={{ background: statusColors[value.status] }} />}<input ref={fileRef} hidden type="file" accept="image/*" onChange={photo} /><h2>{value.name}</h2><p>@{value.username || 'username'} · #{user.connectXId}</p>{value.statusText && <em>{value.statusText}</em>}</div>
      <div className="cx-tabs" role="tablist">{['profile', 'style', 'privacy'].map((item) => <button className={tab === item ? 'active' : ''} key={item} type="button" onClick={() => setTab(item)}>{item}</button>)}</div>
      <div className="cx-panel">
        {tab === 'profile' && <><label className="cx-field"><span>Display name</span><input maxLength="32" value={value.name} onChange={(event) => update('name', event.target.value)} /></label><label className="cx-field username"><span>Username</span><b>@</b><input maxLength="20" autoComplete="username" placeholder="Choose a unique username" value={value.username} onChange={(event) => update('username', event.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))} /></label><p className="cx-field-hint">3–20 characters: letters, numbers, periods, or underscores. You can use it to log in after saving.</p><label className="cx-field cx-about"><span>About</span><textarea maxLength="160" value={value.about} onChange={(event) => update('about', event.target.value)} /><small>{value.about.length}/160</small></label><div className="cx-id-row"><span>Hushnest ID</span><b>{user.connectXId}</b><button type="button" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}</button></div></>}
        {tab === 'style' && <><h3>Aurora theme</h3><div className="cx-theme-grid">{Object.entries(themes).map(([name, set]) => <button key={name} type="button" className={value.theme === name ? 'selected' : ''} style={{ background: `linear-gradient(135deg, ${set.join(',')})` }} onClick={() => update('theme', name)}>{name}</button>)}</div><h3>Status</h3><div className="cx-statuses">{Object.keys(statusColors).map((status) => <button className={value.status === status ? 'active' : ''} type="button" key={status} onClick={() => update('status', status)}><i style={{ background: statusColors[status] }} />{status}</button>)}</div><label className="cx-field"><span>Custom status</span><input maxLength="40" value={value.statusText} onChange={(event) => update('statusText', event.target.value)} /></label></>}
        {tab === 'privacy' && <div className="cx-privacy">{controls.map(([key, title, note]) => <div key={key}><span><b>{title}</b><small>{note}</small></span><button role="switch" aria-checked={value.privacy[key]} type="button" className={value.privacy[key] ? 'on' : ''} onClick={() => update('privacy', { ...value.privacy, [key]: !value.privacy[key] })}><i /></button></div>)}</div>}
      </div>
      <footer className="cx-footer"><span>{dirty ? <><i /> Unsaved changes</> : 'All changes saved'}</span><button className="cx-logout" type="button" onClick={onLogout} disabled={isLoggingOut}>{isLoggingOut ? 'Logging out…' : <><LogOut size={14} /> Log out</>}</button>{dirty && <button type="button" onClick={() => setValue(JSON.parse(saved))}>Reset</button>}<button className="cx-save" type="button" disabled={!dirty || !value.name.trim() || saving} onClick={save}>Save profile</button></footer>
    </section>
  </div>
}
