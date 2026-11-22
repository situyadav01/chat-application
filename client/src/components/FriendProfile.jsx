import { Check, ChevronLeft, ChevronRight, Copy, Download, FileText, Link as LinkIcon, Pencil, Play, ShieldBan, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const tabs = [['media', 'Media'], ['links', 'Links'], ['docs', 'Docs']]

function initials(name) { return name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase() }
function month(date) { return new Date(date).toLocaleDateString([], { month: 'long', year: 'numeric' }) }
function size(bytes) { return bytes ? `${(bytes / 1024 / 1024).toFixed(bytes > 1024 * 1024 ? 1 : 2)} MB` : '' }
function faviconUrl(url) {
  try { return `${new URL(url).origin}/favicon.ico` } catch { return '' }
}
function lastSeenLabel(date) {
  if (!date) return ''
  const value = new Date(date)
  const today = new Date()
  if (value.toDateString() === today.toDateString()) return `Last seen today at ${value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (value.toDateString() === yesterday.toDateString()) return `Last seen yesterday at ${value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  return `Last seen ${value.toLocaleDateString([], { day: 'numeric', month: 'short', year: value.getFullYear() === today.getFullYear() ? undefined : 'numeric' })}`
}

export default function FriendProfile({ connection, online, onClose, onShowInChat, onSettingsChange, toast, sharedRevision = 0 }) {
  const user = connection.user
  const [tab, setTab] = useState('media')
  const [items, setItems] = useState([])
  const [cursor, setCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [loadMoreError, setLoadMoreError] = useState('')
  const [reload, setReload] = useState(0)
  const [counts, setCounts] = useState({ media: 0, links: 0, docs: 0 })
  const [viewerIndex, setViewerIndex] = useState(null)
  const [viewerScale, setViewerScale] = useState(1)
  const [blockedByMe, setBlockedByMe] = useState(Boolean(connection.blockedByMe || connection.blocked))
  const [nickname, setNickname] = useState(user.nickname || '')
  const [nicknameDraft, setNicknameDraft] = useState(user.nickname || '')
  const [editingNickname, setEditingNickname] = useState(false)
  const [savingNickname, setSavingNickname] = useState(false)
  const sharedScrollRef = useRef(null)
  const loadVersion = useRef(0)
  const loadMoreLock = useRef(false)
  const touchStartX = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const version = ++loadVersion.current
    setItems([])
    setCursor(null)
    setLoading(true)
    setLoadingMore(false)
    setLoadError('')
    setLoadMoreError('')
    setViewerIndex(null)
    loadMoreLock.current = false
    fetch(`/api/chats/${connection.id}/shared?type=${tab}&limit=20`, { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'Could not load shared items.')
        if (!active) return
        setItems(data.items)
        setCursor(data.nextCursor)
        setCounts(data.counts || { media: 0, links: 0, docs: 0 })
      })
      .catch((error) => {
        if (error.name === 'AbortError' || !active) return
        setLoadError(error.message || 'Could not load shared items.')
        toast(error.message || 'Could not load shared items.', true)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; controller.abort() }
  }, [tab, connection.id, sharedRevision, reload])

  async function loadMore() {
    if (!cursor || loading || loadMoreLock.current) return
    const version = loadVersion.current
    loadMoreLock.current = true
    setLoadingMore(true)
    try {
      const response = await fetch(`/api/chats/${connection.id}/shared?type=${tab}&limit=20&cursor=${encodeURIComponent(cursor)}`, { credentials: 'include' })
      const data = await response.json()
      if (!response.ok && response.status === 400) {
        setReload((value) => value + 1)
        return
      }
      if (!response.ok) throw new Error(data.message || 'Could not load more shared items.')
      if (version !== loadVersion.current) return
      setItems((old) => {
        const ids = new Set(old.map((item) => item.id))
        return [...old, ...data.items.filter((item) => !ids.has(item.id))]
      })
      setCursor(data.nextCursor)
      setCounts(data.counts || { media: 0, links: 0, docs: 0 })
      setLoadMoreError('')
    } catch (error) {
      if (version !== loadVersion.current) return
      setLoadMoreError(error.message || 'Could not load more shared items.')
      toast(error.message || 'Could not load more shared items.', true)
    } finally {
      if (version === loadVersion.current) {
        loadMoreLock.current = false
        setLoadingMore(false)
      }
    }
  }

  useEffect(() => {
    const root = sharedScrollRef.current
    const sentinel = root?.querySelector('.shared-load-sentinel')
    if (!root || !sentinel || !cursor || loading || loadingMore || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore()
    }, { root, rootMargin: '100px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [cursor, loading, loadingMore, items.length, tab, connection.id])

  useEffect(() => {
    const close = (event) => {
      if (event.key === 'Escape') {
        if (viewerIndex !== null) setViewerIndex(null)
        else onClose()
      }
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose, viewerIndex])
  useEffect(() => {
    if (viewerIndex === null) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [viewerIndex])
  useEffect(() => {
    setBlockedByMe(Boolean(connection.blockedByMe || connection.blocked))
    setNickname(user.nickname || '')
    setNicknameDraft(user.nickname || '')
  }, [connection.id, connection.blockedByMe, connection.blocked, user.nickname])

  const groups = items.reduce((all, item) => ({ ...all, [month(item.createdAt)]: [...(all[month(item.createdAt)] || []), item] }), {})
  const mediaEntries = items.flatMap((item) => item.attachments
    .filter((attachment) => attachment.mime?.startsWith('image/') || attachment.mime?.startsWith('video/') || item.type === 'image' || item.type === 'video')
    .map((attachment) => ({ attachment, item })))
  const viewerEntry = viewerIndex === null ? null : mediaEntries[viewerIndex]
  const retryLoad = () => setReload((value) => value + 1)
  useEffect(() => {
    if (viewerIndex === null) return undefined
    const navigate = (event) => {
      if (event.key === 'ArrowRight') setViewerIndex((index) => Math.min(mediaEntries.length - 1, index + 1))
      if (event.key === 'ArrowLeft') setViewerIndex((index) => Math.max(0, index - 1))
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [viewerIndex, mediaEntries.length])
  const copyId = () => navigator.clipboard.writeText(user.connectXId).then(() => toast('Hushnest ID copied'))
  async function action(url, body, apply, method = 'POST') {
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: body ? JSON.stringify(body) : undefined })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      apply(data)
    } catch (error) { toast(error.message || 'Could not update this setting.', true) }
  }
  function toggleBlock() {
    if (!blockedByMe && !window.confirm(`Block ${user.name}? They will not be able to message or react to you.`)) return
    action(`/api/users/${user._id || user.id}/${blockedByMe ? 'unblock' : 'block'}`, null, (data) => {
      setBlockedByMe(data.blocked)
      onSettingsChange?.({ blockedByMe: data.blocked })
      toast(data.blocked ? 'Contact blocked.' : 'Contact unblocked.')
    })
  }

  async function saveNickname(event) {
    event.preventDefault()
    if (savingNickname) return
    const value = nicknameDraft.trim()
    if (value.length > 40 || /[\u0000-\u001f\u007f]/u.test(value)) {
      toast('Contact names must be 40 characters or fewer.', true)
      return
    }
    setSavingNickname(true)
    try {
      const response = await fetch(`/api/users/connections/${connection.id}/nickname`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ nickname: value }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not save this contact name.')
      const savedNickname = data.nickname || ''
      setNickname(savedNickname)
      setNicknameDraft(savedNickname)
      setEditingNickname(false)
      onSettingsChange?.({ nickname: savedNickname || null })
      toast(savedNickname ? 'Contact name saved.' : 'Contact name reset.')
    } catch (error) {
      toast(error.message || 'Could not save this contact name.', true)
    } finally {
      setSavingNickname(false)
    }
  }

  function navigateViewer(offset) {
    setViewerIndex((index) => Math.min(mediaEntries.length - 1, Math.max(0, index + offset)))
    setViewerScale(1)
  }

  function endViewerSwipe(event) {
    if (touchStartX.current === null) return
    const distance = event.changedTouches[0].clientX - touchStartX.current
    touchStartX.current = null
    if (Math.abs(distance) < 50) return
    navigateViewer(distance < 0 ? 1 : -1)
  }

  const displayName = nickname || user.name
  return <aside className="friend-drawer" role="dialog" aria-modal="true" aria-label={`${displayName}'s profile`}>
    <header><button type="button" onClick={onClose} aria-label="Close profile"><X size={19} /></button><strong>Contact info</strong></header>
    <div className="friend-identity">{user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : <span>{initials(displayName)}</span>}<i className={online ? 'online' : ''} /><h2>{displayName}</h2>{editingNickname
      ? <form className="friend-nickname-form" onSubmit={saveNickname}><label htmlFor="friend-nickname">Name in your chats</label><input id="friend-nickname" value={nicknameDraft} onChange={(event) => setNicknameDraft(event.target.value)} maxLength={40} autoComplete="off" autoFocus /><div><button type="submit" disabled={savingNickname}>{savingNickname ? 'Saving…' : <><Check size={14} /> Save</>}</button><button type="button" onClick={() => { setNicknameDraft(nickname); setEditingNickname(false) }} disabled={savingNickname}>Cancel</button></div></form>
      : <button className="friend-nickname-edit" type="button" onClick={() => { setNicknameDraft(nickname); setEditingNickname(true) }}><Pencil size={13} /> {nickname ? 'Change chat name' : 'Set a chat name'}</button>}
      <p>@{user.username || 'hushnest'} · Hushnest ID {user.connectXId} <button type="button" onClick={copyId} aria-label="Copy Hushnest ID"><Copy size={13} /></button></p><small>{online ? 'Online' : lastSeenLabel(user.lastSeen) || user.about || 'Offline'}</small>{user.about && <em>{user.about}</em>}</div>
    <div className="friend-actions"><button type="button" onClick={toggleBlock}><ShieldBan size={16} />{blockedByMe ? 'Unblock' : 'Block'}</button></div>
    <div className="friend-tabs" role="tablist" aria-label="Shared items">{tabs.map(([id, label]) => <button type="button" key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label} <b>{counts[id]}</b></button>)}</div>
    <div className="friend-shared" ref={sharedScrollRef}>
      {loading && <div className={`shared-skeleton ${tab}`} aria-label={`Loading shared ${tab}`}>{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</div>}
      {!loading && loadError && <div className="shared-empty"><p>{loadError}</p><button className="load-more" type="button" onClick={retryLoad}>Try again</button></div>}
      {!loading && !loadError && !items.length && <p className="shared-empty">No shared {tab} yet.</p>}
      {!loading && !loadError && Object.entries(groups).map(([label, group]) => <section key={label}>
        <h3>{label}</h3>
        {tab === 'media' && <div className="media-grid">{group.flatMap((item) => item.attachments
          .filter((attachment) => attachment.mime?.startsWith('image/') || attachment.mime?.startsWith('video/') || item.type === 'image' || item.type === 'video')
          .map((attachment) => {
            const index = mediaEntries.findIndex((entry) => entry.item.id === item.id && entry.attachment.url === attachment.url)
            return <button key={`${item.id}-${attachment.url}`} type="button" aria-label={item.type === 'video' ? 'Open shared video' : 'Open shared image'} onClick={() => { setViewerScale(1); setViewerIndex(index) }}>{item.type === 'video' ? <><video src={attachment.url} preload="metadata" /><Play size={18} /></> : <img src={attachment.url} alt={attachment.name || 'Shared image'} />}</button>
          }))}</div>}
        {tab === 'links' && group.flatMap((item) => item.links.map((link) => <a key={`${item.id}-${link.url}`} href={link.url} target="_blank" rel="noopener noreferrer" className="shared-row"><span className="shared-favicon"><LinkIcon size={17} /><img src={faviconUrl(link.url)} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true }} /></span><span><b>{link.title || link.domain}</b><small>{link.domain} · {new Date(item.createdAt).toLocaleDateString()}</small></span></a>))}
        {tab === 'docs' && group.map((item) => item.attachments.map((attachment) => <a key={`${item.id}-${attachment.url}`} href={attachment.url} target="_blank" rel="noopener noreferrer" className="shared-row"><FileText size={18} /><span><b>{attachment.name || 'Document'}</b><small>{size(attachment.size)} · {new Date(item.createdAt).toLocaleDateString()}</small></span><Download size={16} /></a>))}
      </section>)}
      {cursor && !loading && <div className="shared-load-sentinel">{loadMoreError && <p className="shared-load-error">{loadMoreError}</p>}<button className="load-more" type="button" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : loadMoreError ? 'Try again' : 'Load more'}</button></div>}
    </div>
    {viewerEntry && <div className="media-viewer" role="dialog" aria-modal="true" aria-label="Shared media viewer" onMouseDown={(event) => event.target === event.currentTarget && setViewerIndex(null)} onTouchStart={(event) => { touchStartX.current = event.touches[0].clientX }} onTouchEnd={endViewerSwipe}>
      <button className="media-viewer-close" type="button" onClick={() => setViewerIndex(null)} aria-label="Close media viewer"><X size={20} /></button>
      <button className="media-viewer-nav previous" type="button" onClick={() => navigateViewer(-1)} disabled={viewerIndex === 0} aria-label="Previous media"><ChevronLeft size={24} /></button>
      <div className="media-viewer-content">
        <div className="media-viewer-stage">
          {viewerEntry.item.type === 'video'
            ? <video controls autoPlay src={viewerEntry.attachment.url} />
            : <img src={viewerEntry.attachment.url} alt={viewerEntry.attachment.name || 'Shared image'} style={{ transform: `scale(${viewerScale})` }} />}
        </div>
        <div className="media-viewer-controls">
          {viewerEntry.item.type !== 'video' && <>
            <button type="button" onClick={() => setViewerScale((scale) => Math.max(1, scale - 0.5))} disabled={viewerScale <= 1} aria-label="Zoom out"><ZoomOut size={16} /></button>
            <button type="button" onClick={() => setViewerScale((scale) => Math.min(3, scale + 0.5))} disabled={viewerScale >= 3} aria-label="Zoom in"><ZoomIn size={16} /></button>
          </>}
          <a href={viewerEntry.attachment.url} download={viewerEntry.attachment.name || true} target="_blank" rel="noopener noreferrer"><Download size={16} /> Download</a>
          <button type="button" onClick={() => { onShowInChat(viewerEntry.item.id); setViewerIndex(null) }}>Show in chat</button>
        </div>
      </div>
      <button className="media-viewer-nav next" type="button" onClick={() => navigateViewer(1)} disabled={viewerIndex === mediaEntries.length - 1} aria-label="Next media"><ChevronRight size={24} /></button>
    </div>}
  </aside>
}
