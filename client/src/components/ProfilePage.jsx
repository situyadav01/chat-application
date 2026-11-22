import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, LogOut, Pencil, Shield, Bell, X, UserRound, Eye, MessageSquare, UserPlus, Ban } from 'lucide-react'

async function squareJpeg(file) {
  const imageUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise((resolve, reject) => {
      const source = new Image()
      source.onload = () => resolve(source)
      source.onerror = reject
      source.src = imageUrl
    })
    const side = Math.min(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image processing is unavailable.')
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 256, 256)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(imageUrl)
  }
}

export default function ProfilePage({
  user,
  notificationPermission,
  onEnableNotifications,
  onLogout,
  isLoggingOut,
  onBack,
  onUserUpdate,
  onConnectionsUpdate,
  toast,
}) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savingPrivacy, setSavingPrivacy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [blockedContacts, setBlockedContacts] = useState([])
  const [loadingBlocked, setLoadingBlocked] = useState(true)
  const [unblockingId, setUnblockingId] = useState('')
  const [draft, setDraft] = useState({ name: user.name, about: user.about || '', avatarUrl: user.avatarUrl || '' })
  const fileRef = useRef(null)
  const copyTimer = useRef(null)
  const statusText = user.statusText || user.about || 'Available'
  const notificationsEnabled = notificationPermission === 'granted'
  const privacy = {
    online: user.privacy?.online !== false,
    seen: user.privacy?.seen !== false,
    read: user.privacy?.read !== false,
    req: user.privacy?.req !== false,
  }

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])
  useEffect(() => {
    setDraft({ name: user.name, about: user.about || '', avatarUrl: user.avatarUrl || '' })
  }, [user.name, user.about, user.avatarUrl])
  useEffect(() => {
    let active = true
    async function loadBlockedContacts() {
      setLoadingBlocked(true)
      try {
        const response = await fetch('/api/users/blocked', { credentials: 'include' })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Could not load blocked contacts.')
        if (active) setBlockedContacts(data.contacts || [])
      } catch (error) {
        if (active) toast(error.message || 'Could not load blocked contacts.', true)
      } finally {
        if (active) setLoadingBlocked(false)
      }
    }
    loadBlockedContacts()
    return () => { active = false }
  }, [])

  async function copyId() {
    try {
      await navigator.clipboard.writeText(user.connectXId)
      setCopied(true)
      window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 1400)
    } catch (error) {
      console.warn('Could not copy Hushnest ID:', error.message)
      toast('Could not copy your ID.', true)
    }
  }

  async function choosePhoto(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return toast('Choose an image file.', true)
    try {
      const avatarUrl = await squareJpeg(file)
      setDraft((current) => ({ ...current, avatarUrl }))
      setEditing(true)
    } catch (error) {
      console.error('Profile image processing failed:', error.message)
      toast('Could not prepare that image.', true)
    }
  }

  async function saveProfile() {
    const name = draft.name.trim()
    if (name.length < 2 || name.length > 50) return toast('Name must be between 2 and 50 characters.', true)
    setSaving(true)
    try {
      const response = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ...user, name, about: draft.about, avatarUrl: draft.avatarUrl }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return toast(data.message || 'Could not save your profile.', true)
      onUserUpdate(data.user)
      setDraft({ name: data.user.name, about: data.user.about || '', avatarUrl: data.user.avatarUrl || '' })
      setEditing(false)
      toast('Profile saved.')
    } catch (error) {
      console.error('Profile save failed:', error.message)
      toast('Could not save your profile.', true)
    } finally {
      setSaving(false)
    }
  }

  async function updatePrivacy(key) {
    if (savingPrivacy) return
    const nextPrivacy = { ...privacy, [key]: !privacy[key] }
    setSavingPrivacy(true)
    try {
      const response = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ...user, privacy: nextPrivacy }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return toast(data.message || 'Could not update privacy settings.', true)
      onUserUpdate(data.user)
      toast('Privacy setting updated.')
    } catch (error) {
      console.error('Privacy setting update failed:', error.message)
      toast('Could not update privacy settings.', true)
    } finally {
      setSavingPrivacy(false)
    }
  }

  async function unblockContact(contact) {
    setUnblockingId(contact.id)
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(contact.id)}/unblock`, {
        method: 'POST',
        credentials: 'include',
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return toast(data.message || 'Could not unblock this contact.', true)
      setBlockedContacts((items) => items.filter((item) => item.id !== contact.id))
      onConnectionsUpdate?.()
      toast(`${contact.name} unblocked.`)
    } catch (error) {
      console.error('Unblock contact failed:', error.message)
      toast('Could not unblock this contact.', true)
    } finally {
      setUnblockingId('')
    }
  }

  const privacyControls = [
    { key: 'online', title: 'Show online status', detail: 'Let contacts see when you are online', icon: UserRound },
    { key: 'seen', title: 'Show last seen', detail: 'Let contacts see when you were last active', icon: Eye },
    { key: 'read', title: 'Read receipts', detail: 'Let contacts know when you have read messages', icon: MessageSquare },
    { key: 'req', title: 'Allow friend requests', detail: 'Allow people with your ID to contact you', icon: UserPlus },
  ]

  return (
    <section className="hush-screen hush-profile is-active" aria-label="Profile">
      <header className="hush-profile-topbar">
        <button className="hush-icon-button" type="button" onClick={onBack} aria-label="Back to chats"><ArrowLeft size={19} /></button>
        <h1>Profile</h1>
        <button className="hush-icon-button" type="button" onClick={() => setEditing((current) => !current)} aria-label={editing ? 'Cancel profile edit' : 'Edit profile'}>{editing ? <X size={18} /> : <Pencil size={17} />}</button>
      </header>
      <div className="hush-profile-scroll">
        <section className="hush-profile-hero">
          <div className="hush-profile-avatar-wrap">
            {draft.avatarUrl
              ? <img className="hush-profile-avatar" src={draft.avatarUrl} alt="" />
              : <span className="hush-profile-avatar hush-initial">{(draft.name || '?').trim().slice(0, 1).toUpperCase()}</span>}
            <input ref={fileRef} hidden type="file" accept="image/*" onChange={choosePhoto} />
          </div>
          {editing ? (
            <div className="hush-profile-fields">
              <input aria-label="Name" maxLength={50} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
              <input aria-label="About" maxLength={160} placeholder="Add an About message" value={draft.about} onChange={(event) => setDraft((current) => ({ ...current, about: event.target.value }))} />
              <button className="hush-change-photo" type="button" onClick={() => fileRef.current?.click()}>Change photo</button>
              <button className="hush-primary-button" type="button" disabled={saving} onClick={saveProfile}>{saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          ) : (
            <>
              <h2>{user.name}</h2>
              <p>{statusText}</p>
            </>
          )}
          <div className="hush-profile-pills">
            <button type="button" onClick={copyId}>ID <b>{user.connectXId.replace(/(\d{3})(\d{3})/, '$1 $2')}</b><span>{copied ? <><Check size={13} /> Copied</> : 'Copy'}</span></button>
          </div>
          {user.email && <p className="hush-profile-email">{user.email}</p>}
        </section>

        <section className="hush-settings-card">
          <button className="hush-setting-row" type="button" onClick={onEnableNotifications} aria-pressed={notificationsEnabled}>
            <span className="hush-setting-icon"><Bell size={17} /></span><span className="hush-setting-label">Notifications</span><i className={`hush-switch${notificationsEnabled ? ' is-on' : ''}`} aria-hidden="true" />
          </button>
        </section>

        <h2 className="hush-section-title"><Shield size={16} /> Privacy</h2>
        <section className="hush-settings-card" aria-label="Privacy settings">
          {privacyControls.map(({ key, title, detail, icon: Icon }) => (
            <button
              className="hush-setting-row hush-privacy-row"
              type="button"
              role="switch"
              aria-checked={privacy[key]}
              key={key}
              disabled={savingPrivacy}
              onClick={() => updatePrivacy(key)}
            >
              <span className="hush-setting-icon"><Icon size={16} /></span>
              <span className="hush-setting-copy"><span className="hush-setting-label">{title}</span><small>{detail}</small></span>
              <i className={`hush-switch${privacy[key] ? ' is-on' : ''}`} aria-hidden="true" />
            </button>
          ))}
        </section>

        <h2 className="hush-section-title"><Ban size={16} /> Blocked contacts <span>{blockedContacts.length}</span></h2>
        <section className="hush-settings-card hush-blocked-card" aria-label="Blocked contacts">
          {loadingBlocked
            ? <p className="hush-blocked-empty">Loading blocked contacts…</p>
            : blockedContacts.length
              ? blockedContacts.map((contact, index) => (
                <div className="hush-blocked-row" key={contact.id}>
                  <span className="hush-blocked-avatar" style={{ background: `linear-gradient(135deg, ${['#584bb5', '#3d567f', '#75537f'][index % 3]}, #9991c9)` }}>
                    {contact.avatarUrl ? <img src={contact.avatarUrl} alt="" /> : contact.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hush-blocked-info"><strong>{contact.name}</strong><small>{contact.connectXId}</small></span>
                  <button className="hush-unblock-button" type="button" disabled={unblockingId === contact.id} onClick={() => unblockContact(contact)}>{unblockingId === contact.id ? '…' : 'Unblock'}</button>
                </div>
              ))
              : <p className="hush-blocked-empty">You have no blocked contacts.</p>}
        </section>

        <section className="hush-settings-card hush-logout-card">
          <button className="hush-setting-row hush-logout-row" type="button" onClick={onLogout} disabled={isLoggingOut}>
            <span className="hush-setting-icon"><LogOut size={17} /></span><span className="hush-setting-label">{isLoggingOut ? 'Logging out…' : 'Log out'}</span>
          </button>
        </section>
      </div>

    </section>
  )
}
