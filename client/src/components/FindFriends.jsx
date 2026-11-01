import { BellOff, Camera, Check, Copy, Search, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import Messages from './Messages.jsx'
import ProfileModal from './ProfileModal.jsx'

function Avatar({ name, src = '', theme = 'nebula', size = 'avatar' }) {
  const initials = name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  const colors = { nebula: ['#7c5cff', '#f472b6'], sunset: ['#f97316', '#f43f5e'], ocean: ['#0ea5e9', '#6366f1'], forest: ['#10b981', '#06b6d4'], candy: ['#ec4899', '#a855f7'], mono: ['#475569', '#94a3b8'] }[theme] || ['#7c5cff', '#f472b6']
  return src ? <img className={size} src={src} alt="" /> : <span className={size} style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }}>{initials}</span>
}

export default function FindFriends({ user, onUserUpdate, onLogout }) {
  const [connectXId, setConnectXId] = useState('')
  const [match, setMatch] = useState(null)
  const [notice, setNotice] = useState('')
  const [isError, setIsError] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [incomingRequests, setIncomingRequests] = useState([])
  const [outgoingRequests, setOutgoingRequests] = useState([])
  const [connections, setConnections] = useState([])
  const [tab, setTab] = useState('chats')
  const [profileOpen, setProfileOpen] = useState(false)
  const [selectedConnection, setSelectedConnection] = useState(null)


  function toast(message, error = false) {
    setNotice(message)
    setIsError(error)
    window.setTimeout(() => setNotice(''), 4000)
  }

  async function loadWorkspace() {
    try {
      const [incomingResponse, outgoingResponse, connectionsResponse] = await Promise.all([
        fetch('/api/users/connection-requests/incoming', { credentials: 'include' }),
        fetch('/api/users/connection-requests/outgoing', { credentials: 'include' }),
        fetch('/api/users/connections', { credentials: 'include' }),
      ])
      if (incomingResponse.ok) setIncomingRequests((await incomingResponse.json()).requests)
      if (outgoingResponse.ok) setOutgoingRequests((await outgoingResponse.json()).requests)
      if (connectionsResponse.ok) {
        const nextConnections = (await connectionsResponse.json()).connections
        setConnections(nextConnections)
        setSelectedConnection((selected) => selected
          ? nextConnections.find((connection) => String(connection.id) === String(selected.id)) || selected
          : selected)
      }
    } catch {
      toast('Could not load your workspace.', true)
    }
  }

  function selectConnection(connection) {
    setSelectedConnection(connection)
    setConnections((items) => items.map((item) => item.id === connection.id ? { ...item, unreadCount: 0 } : item))
  }

  useEffect(() => { loadWorkspace() }, [])

  async function search(event) {
    event.preventDefault()
    setMatch(null)
    if (!/^\d{6}$/.test(connectXId)) return toast('Enter an exact six-digit Hushnest ID.', true)
    setIsLoading(true)
    try {
      const response = await fetch(`/api/users/by-id/${connectXId}`, { credentials: 'include' })
      const data = await response.json()
      if (!response.ok) return toast(data.message || 'User not found.', true)
      setMatch(data.user)
    } catch { toast('Could not reach the server.', true) } finally { setIsLoading(false) }
  }

  async function sendRequest() {
    if (!match) return
    setIsLoading(true)
    try {
      const response = await fetch('/api/users/connection-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ connectXId: match.connectXId }) })
      const data = await response.json()
      toast(data.message, !response.ok)
      if (response.ok) { setMatch(null); loadWorkspace() }
    } catch { toast('Could not reach the server.', true) } finally { setIsLoading(false) }
  }

  async function updateRequest(requestId, action) {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/users/connection-requests/${requestId}${action === 'cancel' ? '' : `/${action}`}`, { method: action === 'cancel' ? 'DELETE' : 'PATCH', credentials: 'include' })
      const data = await response.json()
      toast(data.message, !response.ok)
      if (response.ok) loadWorkspace()
    } catch { toast('Could not update the request.', true) } finally { setIsLoading(false) }
  }

  async function copyId() {
    try { await navigator.clipboard.writeText(user.connectXId); toast('Hushnest ID copied.') } catch { toast('Could not copy your ID.', true) }
  }

  async function logout() {
    setIsLoggingOut(true)
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) return toast(data.message || 'Could not log out. Please try again.', true)
      onLogout?.()
    } catch {
      toast('Could not reach the server. Please try again.', true)
    } finally {
      setIsLoggingOut(false)
    }
  }

  function preview(connection) {
    if (!connection.lastMessage) return connection.user.about || 'No messages yet'
    if (connection.lastMessage.systemEvent === 'call') {
      const author = String(connection.lastMessage.sender) === String(user.id || user._id) ? 'You' : connection.user.name
      return `📞 ${author} · ${connection.lastMessage.content}`
    }
    if (connection.lastMessage.type === 'system') {
      const author = String(connection.lastMessage.sender) === String(user.id || user._id) ? 'You' : connection.user.name
      return `${author} ${connection.lastMessage.content}`
    }
    if (connection.lastMessage.deletedForEveryone) return 'This message was deleted'
    if (connection.lastMessage.type === 'audio') return connection.lastMessage.content || '🎙 Voice message'
    if (connection.lastMessage.type === 'video') return connection.lastMessage.content || '🎬 Video'
    if (connection.lastMessage.type === 'image') return connection.lastMessage.content || '📷 Photo'
    if (connection.lastMessage.type === 'doc') return connection.lastMessage.content || '📎 Document'
    return connection.lastMessage.content || 'New message'
  }


  return <section className="workspace">
    <aside className="workspace-sidebar">
      <div className="profile-card workspace-profile"><button className="avatar-edit" type="button" onClick={() => setProfileOpen(true)} aria-label="Edit profile"><Avatar name={user.name} src={user.avatarUrl} theme={user.theme} size="profile-avatar" /><Camera size={13} /></button><div><span>MY PROFILE</span><strong>{user.name}</strong><small className="profile-about">{user.about || 'Add an About message'}</small><button type="button" onClick={copyId} aria-label="Copy Hushnest ID">{user.connectXId} <Copy size={14} /></button></div></div>
      <form className="id-search" onSubmit={search} noValidate><Search size={17} /><input value={connectXId} onChange={(event) => setConnectXId(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="Search by Hushnest ID" aria-label="Search by six-digit Hushnest ID" /><button type="submit" disabled={isLoading}>Find</button></form>
      {match && <div className="search-result"><Avatar name={match.name} src={match.avatarUrl} theme={match.theme} /><div><strong>{match.name}</strong><span>{match.about || match.connectXId}</span></div><button type="button" onClick={sendRequest} disabled={isLoading} aria-label={`Send request to ${match.name}`}><UserPlus size={16} /></button></div>}
      <div className="workspace-tabs" role="tablist"><button className={tab === 'chats' ? 'active' : ''} onClick={() => setTab('chats')} type="button">Chats</button><button className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')} type="button">Requests {incomingRequests.length > 0 && <b>{incomingRequests.length}</b>}</button></div>
      {tab === 'requests' && <div className="requests-panel">
        <h2>Requests</h2>
        {incomingRequests.length === 0 && outgoingRequests.length === 0 && <p className="empty-copy">No connection requests yet.</p>}
        {incomingRequests.map((request) => <div className="request-card" key={request.id}><Avatar name={request.user.name} /><div><strong>{request.user.name}</strong><span>{request.user.connectXId}</span><div className="request-actions"><button onClick={() => updateRequest(request.id, 'accept')} disabled={isLoading} type="button"><Check size={14} /> Accept</button><button className="quiet" onClick={() => updateRequest(request.id, 'decline')} disabled={isLoading} type="button"><X size={14} /> Decline</button></div></div></div>)}
        {outgoingRequests.length > 0 && <h3>Pending</h3>}
        {outgoingRequests.map((request) => <div className="request-card" key={request.id}><Avatar name={request.user.name} /><div><strong>{request.user.name}</strong><span>Pending</span><button className="quiet" onClick={() => updateRequest(request.id, 'cancel')} disabled={isLoading} type="button">Cancel</button></div></div>)}
      </div>}
      {tab === 'chats' && <div className="sidebar-chats">{connections.length === 0 ? <p className="empty-copy">No chats yet. Share your ID to get started.</p> : connections.map((connection) => <button key={connection.id} className={selectedConnection?.id === connection.id ? 'sidebar-chat active' : 'sidebar-chat'} type="button" onClick={() => selectConnection(connection)}><Avatar name={connection.user.name} src={connection.user.avatarUrl} theme={connection.user.theme} /><span><b>{connection.user.name}</b>{connection.blockedByMe && <small className="chat-blocked-tag">Blocked</small>}<small>{preview(connection)}</small></span>{connection.lastMessage?.createdAt && <time>{new Date(connection.lastMessage.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>}{connection.muted && <BellOff className="chat-muted-icon" size={14} aria-label="Notifications muted" />}{connection.unreadCount > 0 && <i className={connection.muted ? 'muted' : ''}>{connection.unreadCount}</i>}</button>)}</div>}
    </aside>
    <Messages currentUser={user} connections={connections} selectedConnection={selectedConnection} onSelect={setSelectedConnection} onActivity={loadWorkspace} />
    {profileOpen && <ProfileModal user={user} onSaved={onUserUpdate} onClose={() => setProfileOpen(false)} toast={toast} onLogout={logout} isLoggingOut={isLoggingOut} />}
    {notice && <div className={`toast ${isError ? 'error' : ''}`} role="status">{notice}</div>}
  </section>
}
