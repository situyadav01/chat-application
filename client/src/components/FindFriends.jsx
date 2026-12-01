import { useEffect, useRef, useState } from 'react'
import { Archive, Bell, MessageCircle, Moon, Phone, Pin, Search, Sun, Trash2, UserPlus, UserRound, X } from 'lucide-react'
import Messages from './Messages.jsx'
import ProfilePage from './ProfilePage.jsx'
import './hushnest-redesign.css'

const avatarGradients = [
  ['#584bb5', '#9b8bea'],
  ['#3d567f', '#829fcc'],
  ['#75537f', '#c390d1'],
  ['#7a5065', '#d397ab'],
  ['#286979', '#78bcd1'],
]

function Avatar({ name = '', src = '', index = 0, online = false, size = 'hush-avatar' }) {
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  const gradient = avatarGradients[index % avatarGradients.length]
  return (
    <span className={`${size}-wrap`}>
      {src
        ? <img className={size} src={src} alt="" />
        : <span className={size} style={{ background: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` }}>{initial}</span>}
      {online && <i className="hush-online-dot" />}
    </span>
  )
}

function timeLabel(value) {
  if (!value) return ''
  const date = new Date(value)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function FindFriends({
  user,
  onUserUpdate,
  onLogout,
  theme,
  onToggleTheme,
  notificationPermission,
  onEnableNotifications,
}) {
  const [connectXId, setConnectXId] = useState('')
  const [match, setMatch] = useState(null)
  const [notice, setNotice] = useState('')
  const [isError, setIsError] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [incomingRequests, setIncomingRequests] = useState([])
  const [outgoingRequests, setOutgoingRequests] = useState([])
  const [connections, setConnections] = useState([])
  const [chatSearch, setChatSearch] = useState('')
  const [chatSearchOpen, setChatSearchOpen] = useState(false)
  const chatSearchRef = useRef(null)
  const [listTab, setListTab] = useState('chats')
  const [view, setView] = useState('chats')
  const [selectedConnection, setSelectedConnection] = useState(null)
  const [onlineUsers, setOnlineUsers] = useState({})
  const [typingByConnection, setTypingByConnection] = useState({})
  const [activityByConnection, setActivityByConnection] = useState({})
  const [loadingActivity, setLoadingActivity] = useState(false)
  const [selectedChatForActions, setSelectedChatForActions] = useState(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState(null)
  const chatPressTimer = useRef(null)
  const didLongPressChat = useRef(false)

  function toast(message, error = false) {
    setNotice(message)
    setIsError(error)
    window.setTimeout(() => setNotice(''), 4000)
  }

  async function handleEnableNotifications() {
    const permission = await onEnableNotifications()
    if (permission === 'granted') toast('Browser notifications are enabled.')
    else if (permission === 'denied') toast('Notifications are blocked. Allow them in your browser site settings.', true)
    else if (permission === 'unsupported') toast('This browser does not support notifications.', true)
    else if (permission === 'insecure') toast('Notifications require HTTPS or localhost.', true)
    else if (permission === 'error') toast('Could not enable notifications. Please try again.', true)
    else toast('Notification permission was not granted.', true)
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

  useEffect(() => { loadWorkspace() }, [])

  useEffect(() => {
    if (!selectedChatForActions) return undefined
    const clearSelectionOutside = (event) => {
      if (event.target instanceof Element && !event.target.closest('.hush-chat-row-wrap, .hush-chat-selection-bar')) {
        setSelectedChatForActions(null)
      }
    }
    document.addEventListener('pointerdown', clearSelectionOutside)
    return () => document.removeEventListener('pointerdown', clearSelectionOutside)
  }, [selectedChatForActions])

  useEffect(() => {
    if (!chatSearchOpen) return undefined
    const closeSearchOutside = (event) => {
      if (!(event.target instanceof Element)) return
      if (event.target.closest('.hush-top-chat-search, [aria-label="Search chats"]')) return
      setChatSearchOpen(false)
      setChatSearch('')
    }
    document.addEventListener('pointerdown', closeSearchOutside)
    return () => document.removeEventListener('pointerdown', closeSearchOutside)
  }, [chatSearchOpen])

  useEffect(() => {
    if (!connections.length) return undefined
    let cancelled = false
    async function loadActivity() {
      setLoadingActivity(true)
      try {
        const activity = {}
        for (let start = 0; start < connections.length; start += 4) {
          const batch = connections.slice(start, start + 4)
          const results = await Promise.all(batch.map(async (connection) => {
            const response = await fetch(`/api/messages/${encodeURIComponent(connection.id)}`, { credentials: 'include' })
            const data = await response.json().catch(() => ({}))
            if (!response.ok) throw new Error(data.message || `Could not load history for ${connection.user.name}.`)
            return [String(connection.id), data.messages || []]
          }))
          for (const [id, messages] of results) activity[id] = messages
        }
        if (!cancelled) setActivityByConnection(activity)
      } catch (error) {
        if (!cancelled) toast(error.message || 'Could not load call history.', true)
      } finally {
        if (!cancelled) setLoadingActivity(false)
      }
    }
    loadActivity()
    return () => { cancelled = true }
  }, [view, connections])

  function selectConnection(connection) {
    setSelectedConnection(connection)
    setConnections((items) => items.map((item) => item.id === connection.id ? { ...item, unreadCount: 0 } : item))
    setView('chats')
  }

  async function deleteChat(connection) {
    const name = connection.user.nickname || connection.user.name
    if (!window.confirm(`Delete your chat with ${name}? This only removes it from your account.`)) return
    try {
      const response = await fetch(`/api/users/connections/${connection.id}/chat`, { method: 'DELETE', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setConnections((items) => items.filter((item) => String(item.id) !== String(connection.id)))
      setSelectedConnection((selected) => String(selected?.id) === String(connection.id) ? null : selected)
      setActivityByConnection((activity) => {
        const next = { ...activity }
        delete next[String(connection.id)]
        return next
      })
      setSelectedChatForActions(null)
      toast('Chat deleted from your account.')
    } catch (error) {
      toast(error.message || 'Could not delete this chat.', true)
    }
  }

  function startChatSelection(connection, event) {
    if (event.pointerType !== 'touch') return
    didLongPressChat.current = false
    window.clearTimeout(chatPressTimer.current)
    chatPressTimer.current = window.setTimeout(() => {
      navigator.vibrate?.(12)
      didLongPressChat.current = true
      setSelectedChatForActions(connection)
    }, 450)
  }

  function stopChatSelectionPress() {
    window.clearTimeout(chatPressTimer.current)
  }

  function handleChatRowClick(connection) {
    if (didLongPressChat.current) {
      didLongPressChat.current = false
      return
    }
    if (selectedChatForActions) setSelectedChatForActions(connection)
    else selectConnection(connection)
  }

  async function updateChatListState(connection, action) {
    try {
      const response = await fetch(`/api/users/connections/${connection.id}/${action}`, { method: 'PATCH', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setSelectedChatForActions(null)
      if (action === 'archive') setConnections((items) => items.filter((item) => String(item.id) !== String(connection.id)))
      else setConnections((items) => items.map((item) => String(item.id) === String(connection.id) ? { ...item, pinned: data.pinned } : item).sort((a, b) => Number(b.pinned) - Number(a.pinned)))
      toast(action === 'archive' ? 'Chat archived.' : data.pinned ? 'Chat pinned.' : 'Chat unpinned.')
    } catch (error) {
      toast(error.message || 'Could not update this chat.', true)
    }
  }

  async function search(event) {
    event.preventDefault()
    setMatch(null)
    if (!/^\d{6}$/.test(connectXId)) return toast('Enter an exact six-digit Hushnest ID.', true)
    setIsLoading(true)
    try {
      const response = await fetch(`/api/users/by-id/${connectXId}`, { credentials: 'include' })
      const data = await response.json()
      if (!response.ok) {
        setConnectXId('')
        return toast(data.message || 'User not found.', true)
      }
      setMatch(data.user)
    } catch {
      setConnectXId('')
      toast('Could not reach the server.', true)
    } finally {
      setIsLoading(false)
    }
  }

  async function sendRequest() {
    if (!match) return
    setIsLoading(true)
    try {
      const response = await fetch('/api/users/connection-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ connectXId: match.connectXId }),
      })
      const data = await response.json()
      toast(data.message, !response.ok)
      if (response.ok) {
        setMatch(null)
        setConnectXId('')
        loadWorkspace()
      }
    } catch {
      toast('Could not reach the server.', true)
    } finally {
      setIsLoading(false)
    }
  }

  async function updateRequest(requestId, action) {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/users/connection-requests/${requestId}${action === 'cancel' ? '' : `/${action}`}`, {
        method: action === 'cancel' ? 'DELETE' : 'PATCH',
        credentials: 'include',
      })
      const data = await response.json()
      toast(data.message, !response.ok)
      if (response.ok) loadWorkspace()
    } catch {
      toast('Could not update the request.', true)
    } finally {
      setIsLoading(false)
    }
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
    const message = connection.lastMessage
    if (!message) return connection.user.about || 'No messages yet'
    if (message.systemEvent === 'call') return `📞 ${message.content}`
    if (message.type === 'system') return message.content || 'You are now connected'
    if (message.deletedForEveryone) return 'This message was deleted'
    if (message.type === 'audio') return message.content || '🎙 Voice message'
    if (message.type === 'video') return message.content || '🎬 Video'
    if (message.type === 'image') return message.content || '📷 Photo'
    if (message.type === 'doc') return message.content || '📎 Document'
    if (message.type === 'link') return message.content || '🔗 Shared a link'
    return message.content || 'New message'
  }

  const callEntries = Object.entries(activityByConnection)
    .flatMap(([connectionId, messages]) => {
      const connection = connections.find((item) => String(item.id) === connectionId)
      return connection
        ? messages.filter((message) => message.systemEvent === 'call').map((message) => ({ message, connection }))
        : []
    })
    .sort((first, second) => new Date(second.message.createdAt) - new Date(first.message.createdAt))
  // The navigation badge represents unread conversations, not every unread message.
  const unreadChatCount = connections.filter((connection) => Number(connection.unreadCount) > 0).length
  const missedCallCount = callEntries.filter(({ message }) => String(message.sender) !== String(user.id || user._id) && /no answer/i.test(message.content || '')).length
  const visibleConnections = chatSearch.trim()
    ? connections.filter((connection) => `${connection.user.nickname || ''} ${connection.user.name || ''} ${preview(connection)}`.toLocaleLowerCase().includes(chatSearch.trim().toLocaleLowerCase()))
    : connections

  return (
    <main className="hushnest-app">
      <section className={`hush-screen hush-chat-screen${selectedConnection ? ' has-open-chat' : ''}${view === 'chats' ? ' is-active' : ''}`} aria-hidden={view !== 'chats'}>
        <div className="hush-chat-list">
          <header className="hush-header">
            <div className="hush-brand"><i><MessageCircle size={17} fill="none" /></i><span>hushnest</span></div>
            <div className="hush-header-actions">
              <button className="hush-icon-button" type="button" onClick={() => { setChatSearchOpen((open) => !open); window.setTimeout(() => chatSearchRef.current?.focus(), 0) }} aria-label="Search chats" aria-expanded={chatSearchOpen} title="Search chats"><Search size={20} /></button>
              <button className="hush-icon-button hush-notification-button" type="button" onClick={handleEnableNotifications} aria-label={notificationPermission === 'granted' ? 'Notifications enabled' : notificationPermission === 'denied' ? 'Notifications blocked; open browser site settings' : 'Enable notifications'} aria-pressed={notificationPermission === 'granted'} title={notificationPermission === 'granted' ? 'Notifications enabled' : notificationPermission === 'denied' ? 'Notifications blocked; open browser site settings' : 'Enable notifications'}><Bell size={20} />{notificationPermission !== 'granted' && <b />}</button>
              <button className="hush-icon-button" type="button" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}</button>
            </div>
          </header>
          {chatSearchOpen && <div className="hush-top-chat-search"><Search size={17} /><input ref={chatSearchRef} value={chatSearch} onChange={(event) => { const value = event.target.value; setChatSearch(value); if (!value.trim()) setChatSearchOpen(false) }} placeholder="Search chats" aria-label="Search chats" /><button type="button" onClick={() => { setChatSearch(''); setChatSearchOpen(false) }} aria-label="Close chat search"><X size={17} /></button></div>}
          <form className={`hush-search${connectXId ? ' has-query' : ''}`} onSubmit={search} noValidate>
            <Search size={19} />
            <input value={connectXId} onChange={(event) => { setConnectXId(event.target.value.replace(/\D/g, '').slice(0, 6)); setMatch(null) }} inputMode="numeric" autoComplete="off" placeholder="Find by Hushnest ID" aria-label="Find by Hushnest ID" />
            <button type="submit" disabled={isLoading}>{isLoading ? '…' : 'Find'}</button>
          </form>
          {match && <div className="hush-search-result"><Avatar name={match.name} src={match.avatarUrl} /><div><strong>{match.name}</strong><small>{match.about || match.connectXId}</small></div><button type="button" onClick={sendRequest} disabled={isLoading} aria-label={`Send request to ${match.name}`}><UserPlus size={18} /></button></div>}
          <div className="hush-tabs" role="tablist" aria-label="Chats and requests">
            <button className={listTab === 'chats' ? 'is-active' : ''} type="button" role="tab" aria-selected={listTab === 'chats'} onClick={() => setListTab('chats')}>Chats</button>
            <button className={listTab === 'requests' ? 'is-active' : ''} type="button" role="tab" aria-selected={listTab === 'requests'} onClick={() => setListTab('requests')}>Requests{incomingRequests.length > 0 && <span className="hush-request-count">{incomingRequests.length}</span>}</button>
            <i className={`hush-tab-indicator${listTab === 'requests' ? ' is-right' : ''}`} />
          </div>
          {selectedChatForActions && <div className="hush-chat-selection-bar" role="toolbar" aria-label="Selected chat actions"><strong>{selectedChatForActions.user.nickname || selectedChatForActions.user.name}</strong><span><button type="button" onClick={() => deleteChat(selectedChatForActions)} aria-label="Delete chat"><Trash2 size={18} /><small>Delete</small></button><button type="button" onClick={() => updateChatListState(selectedChatForActions, 'pin')} aria-label={selectedChatForActions.pinned ? 'Unpin chat' : 'Pin chat'}><Pin size={18} /><small>{selectedChatForActions.pinned ? 'Unpin' : 'Pin'}</small></button><button type="button" onClick={() => updateChatListState(selectedChatForActions, 'archive')} aria-label="Archive chat"><Archive size={18} /><small>Archive</small></button><button type="button" onClick={() => setSelectedChatForActions(null)} aria-label="Cancel selection"><X size={18} /></button></span></div>}
          <div className="hush-list-content">
            {listTab === 'chats' ? (
              connections.length
                ? visibleConnections.length ? visibleConnections.map((connection, index) => (
                  <div className="hush-chat-row-wrap" key={connection.id}>
                    <button className={`hush-chat-row${connection.unreadCount ? ' has-unread' : ''}${String(selectedChatForActions?.id) === String(connection.id) ? ' is-selected' : ''}`} type="button" onClick={() => handleChatRowClick(connection)} onContextMenu={(event) => { event.preventDefault(); setSelectedChatForActions(connection) }} onPointerDown={(event) => startChatSelection(connection, event)} onPointerUp={stopChatSelectionPress} onPointerCancel={stopChatSelectionPress} onPointerMove={stopChatSelectionPress}>
                      <span className="hush-row-main">
                        <span className="hush-row-title"><strong>{connection.user.nickname || connection.user.name}</strong><time>{timeLabel(connection.lastMessage?.createdAt)}</time></span>
                        <span className="hush-row-preview"><small className={typingByConnection[String(connection.id)] ? 'hush-typing-preview' : ''}>{connection.blockedByMe ? 'Blocked' : typingByConnection[String(connection.id)] ? <>typing<span className="hush-typing-dots" aria-label="is typing"><span /><span /><span /></span></> : preview(connection)}</small>{connection.unreadCount > 0 && <i>{connection.unreadCount}</i>}</span>
                      </span>
                    </button>
                    <button className="hush-chat-avatar-button" type="button" onClick={() => connection.user.avatarUrl ? setProfilePhotoPreview({ name: connection.user.nickname || connection.user.name, avatarUrl: connection.user.avatarUrl }) : toast('No profile picture.')} aria-label={`View ${connection.user.nickname || connection.user.name}'s profile photo`}><Avatar name={connection.user.nickname || connection.user.name} src={connection.user.avatarUrl} index={index} online={Boolean(onlineUsers[String(connection.user.id || connection.user._id)])} /></button>
                  </div>
                )) : <p className="hush-empty">No chats match your search.</p>
                : <p className="hush-empty">No chats yet. Share your ID so friends can find you.</p>
            ) : incomingRequests.length || outgoingRequests.length ? (
              <>
                {incomingRequests.map((request, index) => (
                  <div className="hush-request-row" key={request.id}>
                    <Avatar name={request.user.name} src={request.user.avatarUrl} index={index + 2} size="hush-request-avatar" />
                    <div className="hush-request-main"><strong>{request.user.name}</strong><small>Wants to chat</small></div>
                    <div className="hush-request-actions"><button className="hush-decline" type="button" onClick={() => updateRequest(request.id, 'decline')} disabled={isLoading}>Decline</button><button className="hush-accept" type="button" onClick={() => updateRequest(request.id, 'accept')} disabled={isLoading}>Accept</button></div>
                  </div>
                ))}
                {outgoingRequests.map((request, index) => (
                  <div className="hush-request-row" key={request.id}>
                    <Avatar name={request.user.name} src={request.user.avatarUrl} index={index + 2} size="hush-request-avatar" />
                    <div className="hush-request-main"><strong>{request.user.name}</strong><small>Request pending</small></div>
                    <div className="hush-request-actions"><button className="hush-decline" type="button" onClick={() => updateRequest(request.id, 'cancel')} disabled={isLoading}>Cancel</button></div>
                  </div>
                ))}
              </>
            ) : <p className="hush-empty">No pending requests. Share your ID so friends can find you.</p>}
          </div>
        </div>
        <div className="hush-conversation-pane">
          {!selectedConnection && <div className="hush-chat-welcome"><span><MessageCircle size={25} /></span><h2>Your private space</h2><p>Select a chat to start a conversation.</p></div>}
          <Messages
            currentUser={user}
            colorMode={theme}
            onUserUpdate={onUserUpdate}
            connections={connections}
            selectedConnection={selectedConnection}
            onSelect={(connection) => {
              setSelectedConnection(connection)
              if (!connection) setView('chats')
            }}
            onActivity={loadWorkspace}
            onPresenceChange={setOnlineUsers}
            onTypingChange={(connectionId, isTyping) => setTypingByConnection((current) => {
              const key = String(connectionId)
              if (Boolean(current[key]) === Boolean(isTyping)) return current
              return { ...current, [key]: Boolean(isTyping) }
            })}
          />
        </div>
      </section>

      <section className={`hush-screen hush-calls-screen${view === 'calls' ? ' is-active' : ''}`} aria-hidden={view !== 'calls'}>
        <header className="hush-page-header"><h1>Calls</h1></header>
        <div className="hush-calls-list">
          {loadingActivity && callEntries.length === 0
            ? <p className="hush-empty">Loading calls…</p>
            : callEntries.length
              ? callEntries.map(({ message, connection }) => (
                <button className="hush-call-row" type="button" key={message.id} onClick={() => selectConnection(connection)}>
                  <Avatar name={connection.user.nickname || connection.user.name} src={connection.user.avatarUrl} />
                  <span><strong>{connection.user.nickname || connection.user.name}</strong><small>{message.content || 'Audio call'}</small></span>
                  <time>{timeLabel(message.createdAt)}</time>
                  <Phone size={18} />
                </button>
              ))
              : <p className="hush-empty">No calls yet. Open a chat and tap the phone icon to start one.</p>}
        </div>
      </section>

      {view === 'profile' && (
        <ProfilePage
          user={user}
          notificationPermission={notificationPermission}
          onEnableNotifications={handleEnableNotifications}
          onLogout={logout}
          isLoggingOut={isLoggingOut}
          onBack={() => setView('chats')}
          onUserUpdate={onUserUpdate}
          onConnectionsUpdate={loadWorkspace}
          toast={toast}
        />
      )}

      <nav className="hush-bottom-nav" aria-label="Main navigation">
        <button className={view === 'chats' ? 'is-active' : ''} type="button" onClick={() => setView('chats')} aria-label={unreadChatCount ? `Chats, ${unreadChatCount} unread` : 'Chats'}><i className="hush-nav-icon"><MessageCircle size={19} />{unreadChatCount > 0 && <b>{unreadChatCount > 99 ? '99+' : unreadChatCount}</b>}</i><span>Chats</span></button>
        <button className={view === 'calls' ? 'is-active' : ''} type="button" onClick={() => setView('calls')} aria-label={missedCallCount ? `Calls, ${missedCallCount} missed` : 'Calls'}><i className="hush-nav-icon"><Phone size={19} />{missedCallCount > 0 && <b>{missedCallCount > 99 ? '99+' : missedCallCount}</b>}</i><span>Calls</span></button>
        <button className={view === 'profile' ? 'is-active' : ''} type="button" onClick={() => setView('profile')} aria-label="Profile"><Avatar name={user.nickname || user.name} src={user.avatarUrl} size="hush-nav-avatar" /><span>Profile</span></button>
      </nav>
      {profilePhotoPreview && <div className="hush-list-photo-viewer" role="presentation" onMouseDown={() => setProfilePhotoPreview(null)}><section role="dialog" aria-modal="true" aria-label={`${profilePhotoPreview.name}'s profile photo`} onMouseDown={(event) => event.stopPropagation()}><button type="button" onClick={() => setProfilePhotoPreview(null)} aria-label="Close profile photo"><X size={20} /></button><img src={profilePhotoPreview.avatarUrl} alt={`${profilePhotoPreview.name}'s profile`} /><strong>{profilePhotoPreview.name}</strong></section></div>}
      {notice && <div className={`hush-toast${isError ? ' is-error' : ''}`} role="status">{notice}</div>}
    </main>
  )
}
