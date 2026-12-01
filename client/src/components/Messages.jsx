import { ArrowLeft, BellOff, Check, CheckCheck, ChevronLeft, CircleAlert, ImagePlus, Info, LoaderCircle, MessageCircle, Mic, MicOff, MoreVertical, Palette, Phone, PhoneOff, Search, Send, Smile, Square, Timer, Trash2, Volume2, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import FriendProfile from './FriendProfile.jsx'
import useAudioCall from './useAudioCall.js'
import { showBrowserNotification } from '../utils/notifications.js'
import { queuedMessagesFor, removeQueuedMessage, saveQueuedMessage, updateQueuedMessage } from '../utils/outbox.js'
import { chatThemeVariables } from '../chatThemes.js'
import { chatThemes } from '../chatThemes.js'
import './audio-call.css'
import './voice-messages.css'

const MAX_VOICE_SECONDS = 120
const MAX_VOICE_BYTES = 10 * 1024 * 1024
const CONVERSATION_CACHE_TTL_MS = 30_000

function createLocalMessageId() {
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

async function optimizeImageForUpload(file) {
  if (!/^image\/(jpeg|webp)$/i.test(file.type) || file.size <= 1_000_000 || !('createImageBitmap' in window)) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, file.type === 'image/webp' ? 'image/webp' : 'image/jpeg', 0.86))
    if (!blob || blob.size >= file.size) return file
    const extension = file.type === 'image/webp' ? 'webp' : 'jpg'
    const name = file.name.replace(/\.[^.]+$/, '') || 'photo'
    return new File([blob], `${name}.${extension}`, { type: blob.type, lastModified: file.lastModified })
  } catch {
    return file
  }
}

function formatCallDuration(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':')
}

export default function Messages({ currentUser, colorMode, onUserUpdate, connections, selectedConnection, onSelect, onActivity, onPresenceChange, onTypingChange }) {
  const selected = selectedConnection
  const selectedId = selected?.id
  const contactName = selected?.user.nickname || selected?.user.name || ''
  const [messages, setMessages] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [nextMessageCursor, setNextMessageCursor] = useState(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const [onlineUsers, setOnlineUsers] = useState({})
  const [isTyping, setIsTyping] = useState(false)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [media, setMedia] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [voiceRecording, setVoiceRecording] = useState(false)
  const [voiceSeconds, setVoiceSeconds] = useState(0)
  const [voicePreviewUrl, setVoicePreviewUrl] = useState('')
  const [reactionFor, setReactionFor] = useState(null)
  const [friendProfileOpen, setFriendProfileOpen] = useState(false)
  const [sharedRevision, setSharedRevision] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteWindowMs, setDeleteWindowMs] = useState(60 * 60 * 1000)
  const [replyingTo, setReplyingTo] = useState(null)
  const [swiping, setSwiping] = useState(null)
  const [chatSettings, setChatSettings] = useState({ muted: false, mutedUntil: null, blockedByMe: false, disappearAfterSeconds: 0 })
  const [chatMenuOpen, setChatMenuOpen] = useState(false)
  const [chatMenuSection, setChatMenuSection] = useState('')
  const [messageSearch, setMessageSearch] = useState('')
  const [savingChatTheme, setSavingChatTheme] = useState(false)
  const [socket, setSocket] = useState(null)
  const socketRef = useRef(null)
  const selectedRef = useRef(null)
  const messagesConnectionRef = useRef(null)
  const conversationCacheRef = useRef(new Map())
  const loadedConversationsRef = useRef(new Set())
  const connectionsRef = useRef(connections)
  const typingTimer = useRef(null)
  const remoteTypingTimer = useRef(null)
  const typingTimersByConnection = useRef(new Map())
  const onTypingChangeRef = useRef(onTypingChange)
  const historyRef = useRef(null)
  const swipeRef = useRef(null)
  const recorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const localMediaUrlsRef = useRef(new Map())
  const recordingChunksRef = useRef([])
  const recordingTimerRef = useRef(null)
  const recordingStartedAtRef = useRef(0)
  const discardRecordingRef = useRef(false)
  const mountedRef = useRef(true)
  const retryingMessageIdsRef = useRef(new Set())
  const audioCall = useAudioCall({ socket, connections, onNotice: setNotice })
  const [callClock, setCallClock] = useState(Date.now())

  useEffect(() => { selectedRef.current = selected }, [selected])
  useEffect(() => { onPresenceChange?.(onlineUsers) }, [onlineUsers, onPresenceChange])
  useEffect(() => { onTypingChangeRef.current = onTypingChange }, [onTypingChange])
  useEffect(() => {
    if (!chatMenuOpen) return undefined

    const closeMenuWhenClickingOutside = (event) => {
      if (event.target instanceof Element && !event.target.closest('.chat-actions')) {
        setChatMenuOpen(false)
        setChatMenuSection('')
      }
    }
    const closeMenuWithEscape = (event) => {
      if (event.key === 'Escape') {
        setChatMenuOpen(false)
        setChatMenuSection('')
      }
    }

    document.addEventListener('pointerdown', closeMenuWhenClickingOutside)
    document.addEventListener('keydown', closeMenuWithEscape)
    return () => {
      document.removeEventListener('pointerdown', closeMenuWhenClickingOutside)
      document.removeEventListener('keydown', closeMenuWithEscape)
    }
  }, [chatMenuOpen])
  useEffect(() => {
    if (!audioCall.call?.connectedAt || !['connected', 'reconnecting'].includes(audioCall.call.status)) return undefined
    const timer = window.setInterval(() => setCallClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [audioCall.call?.connectedAt, audioCall.call?.status])
  useEffect(() => {
    if (!media || !media.type.startsWith('audio/')) {
      setVoicePreviewUrl('')
      return undefined
    }
    const url = URL.createObjectURL(media)
    setVoicePreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [media])
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearInterval(recordingTimerRef.current)
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
      localMediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      localMediaUrlsRef.current.clear()
    }
  }, [])
  useEffect(() => {
    setChatSettings({
      muted: Boolean(selected?.muted),
      mutedUntil: selected?.mutedUntil || null,
      blockedByMe: Boolean(selected?.blockedByMe || selected?.blocked),
      disappearAfterSeconds: selected?.disappearAfterSeconds || 0,
    })
  }, [selected])
  useEffect(() => { connectionsRef.current = connections }, [connections])
  function subscribeToPresence(socket) {
    socket.emit('presence:subscribe', { connectionIds: connectionsRef.current.map((connection) => connection.id) }, (result) => {
      if (result?.ok) setOnlineUsers(Object.fromEntries(result.users.map((user) => [user.userId, user.online])))
    })
  }

  useEffect(() => {
    const socket = io({
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 10_000,
      randomizationFactor: 0.5,
      timeout: 20_000,
    })
    socketRef.current = socket
    setSocket(socket)
    socket.on('connect', () => {
      setNotice('')
      subscribeToPresence(socket)
      if (selectedRef.current) socket.emit('conversation:join', { connectionId: selectedRef.current.id })
      retryQueuedMessages(socket)
      void syncSelectedConversation()
    })
    socket.on('presence:refresh', () => {
      subscribeToPresence(socket)
      onActivity?.()
    })
    socket.on('chat:settings-updated', ({ chatId, muted, mutedUntil, disappearAfterSeconds }) => {
      if (chatId !== selectedRef.current?.id) return
      setChatSettings((settings) => ({
        ...settings,
        ...(typeof muted === 'boolean' ? { muted, mutedUntil } : {}),
        ...(Number.isInteger(disappearAfterSeconds) ? { disappearAfterSeconds } : {}),
      }))
      onActivity?.()
    })
    socket.on('block:updated', ({ chatId, blockedByMe }) => {
      if (chatId === selectedRef.current?.id) setChatSettings((settings) => ({ ...settings, blockedByMe }))
      onActivity?.()
    })
    socket.on('chat:nickname-updated', ({ chatId }) => {
      if (chatId === selectedRef.current?.id) onActivity?.()
    })
    socket.on('message:new', ({ connectionId, message, clientMessageId }) => {
      if (message.expiresAt && new Date(message.expiresAt).getTime() <= Date.now()) return
      const incoming = String(message.sender) !== String(currentUser.id)
      const connection = connectionsRef.current.find((item) => String(item.id) === String(connectionId))
      const visibleInCurrentChat = connectionId === selectedRef.current?.id && !document.hidden
      if (incoming && message.type !== 'system' && !visibleInCurrentChat && !connection?.muted) {
        const senderName = connection?.user.nickname || connection?.user.name || 'New message'
        const body = message.content
          || (message.type === 'image' ? '📷 Photo' : message.type === 'video' ? '🎬 Video' : message.type === 'audio' ? '🎙 Voice message' : message.type === 'doc' ? '📎 Document' : 'New message')
        showBrowserNotification(senderName, { body: body.slice(0, 140), tag: `message-${connectionId}` })
      }
      if (connectionId === selectedRef.current?.id && (message.attachments?.length || message.links?.length || ['image', 'video', 'doc', 'link'].includes(message.type))) {
        setSharedRevision((revision) => revision + 1)
      }
      if (!incoming && clientMessageId) {
        replacePendingMessage(clientMessageId, message, connectionId)
        onActivity?.()
        return
      }
      if (connectionId !== selectedRef.current?.id) {
        const cached = conversationCacheRef.current.get(String(connectionId))
        if (cached && !cached.messages.some((item) => item.id === message.id)) {
          conversationCacheRef.current.set(String(connectionId), {
            ...cached,
            messages: [...cached.messages, message],
            loadedAt: Date.now(),
          })
        }
        onActivity?.()
        return
      }
      setMessages((items) => items.some((item) => item.id === message.id) ? items : [...items, message])
      if (String(message.sender) !== String(currentUser.id)) {
        socket.emit('message:delivered', { messageId: message.id })
        socket.emit('conversation:read', { connectionId }, (result) => { if (result?.ok) onActivity?.() })
      } else onActivity?.()
    })
    socket.on('message:status', ({ messageId, deliveredAt, readAt }) => {
      for (const [connectionId, cached] of conversationCacheRef.current) {
        if (cached.messages.some((message) => message.id === messageId)) {
          conversationCacheRef.current.set(connectionId, {
            ...cached,
            messages: cached.messages.map((message) => message.id === messageId ? { ...message, deliveredAt, readAt } : message),
          })
        }
      }
      setMessages((items) => items.map((message) => message.id === messageId ? { ...message, deliveredAt, readAt } : message))
    })
    socket.on('message:edited', ({ chatId, messageId, content, links, editedAt }) => {
      if (chatId === selectedRef.current?.id) {
        setMessages((items) => items.map((message) => message.id === messageId ? { ...message, content, links, editedAt } : message))
      }
      onActivity?.()
    })
    socket.on('message:reaction-updated', ({ connectionId, messageId, reactions }) => {
      if (connectionId === selectedRef.current?.id) setMessages((items) => items.map((message) => message.id === messageId ? { ...message, reactions } : message))
    })
    socket.on('message:deleted-for-me', ({ chatId, messageId }) => {
      if (chatId === selectedRef.current?.id) {
        setSharedRevision((revision) => revision + 1)
        setMessages((items) => items
          .filter((message) => message.id !== messageId)
          .map((message) => message.replyTo?.messageId === messageId
            ? { ...message, replyTo: { ...message.replyTo, deletedForEveryone: true } }
            : message))
        setReplyingTo((message) => message?.id === messageId ? { ...message, deletedForEveryone: true } : message)
      }
      onActivity?.()
    })
    socket.on('message:deleted', ({ chatId, messageId }) => {
      if (chatId === selectedRef.current?.id) {
        setSharedRevision((revision) => revision + 1)
        setMessages((items) => items.map((message) => ({
          ...message,
          ...(message.id === messageId ? { content: '', attachment: null, attachments: [], links: [], reactions: [], deletedForEveryone: true } : {}),
          ...(message.replyTo?.messageId === messageId ? { replyTo: { ...message.replyTo, deletedForEveryone: true } } : {}),
        })))
        setReplyingTo((message) => message?.id === messageId ? { ...message, deletedForEveryone: true } : message)
      }
      onActivity?.()
    })
    socket.on('presence:update', ({ userId, online }) => {
      setOnlineUsers((users) => ({ ...users, [userId]: online }))
      onActivity?.()
    })
    socket.on('profile:update', ({ userId, privacy } = {}) => {
      if (privacy?.online === false) setOnlineUsers((users) => ({ ...users, [userId]: false }))
      if (privacy?.online === true) subscribeToPresence(socket)
      onActivity?.()
    })
    socket.on('connection:request', ({ senderName }) => {
      onActivity?.()
      showBrowserNotification('New chat request', { body: `${senderName || 'Someone'} wants to connect with you.`, tag: 'connection-requests' })
    })
    socket.on('connection:accepted', ({ connectionId, peerName }) => {
      onActivity?.()
      showBrowserNotification('New chat', { body: `${peerName || 'A connection'} accepted your request.`, tag: `connection-${connectionId}` })
    })
    socket.on('typing:update', ({ connectionId, userId, isTyping: typing }) => {
      if (String(userId) === String(currentUser.id)) return
      const key = String(connectionId)
      onTypingChangeRef.current?.(key, Boolean(typing))
      clearTimeout(typingTimersByConnection.current.get(key))
      if (typing) typingTimersByConnection.current.set(key, setTimeout(() => onTypingChangeRef.current?.(key, false), 5000))
      if (connectionId === selectedRef.current?.id) {
        setIsTyping(typing)
        clearTimeout(remoteTypingTimer.current)
        if (typing) remoteTypingTimer.current = setTimeout(() => setIsTyping(false), 5000)
      }
    })
    socket.on('call:incoming', ({ callId, connectionId, callerId }) => {
      const connection = connectionsRef.current.find((item) => String(item.id) === String(connectionId))
      if (connection?.muted) return
      const caller = connection && String(connection.user._id || connection.user.id) === String(callerId)
        ? connection.user.nickname || connection.user.name
        : 'Someone'
      showBrowserNotification(`Incoming call · ${caller}`, { body: 'Tap to return to Hushnest and answer.', tag: `call-${callId}` })
    })
    socket.on('connect_error', () => setNotice('Live messages are unavailable. Check the server.'))
    return () => { clearTimeout(typingTimer.current); clearTimeout(remoteTypingTimer.current); typingTimersByConnection.current.forEach(clearTimeout); socket.disconnect() }
  }, [currentUser.id])

  useEffect(() => {
    const retry = () => retryQueuedMessages()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [currentUser.id])

  useEffect(() => {
    if (!chatSettings.muted || !chatSettings.mutedUntil) return undefined
    const remaining = new Date(chatSettings.mutedUntil).getTime() - Date.now()
    if (remaining <= 0) {
      setChatSettings((settings) => ({ ...settings, muted: false, mutedUntil: null }))
      onActivity?.()
      return undefined
    }
    const timer = window.setTimeout(() => {
      setChatSettings((settings) => ({ ...settings, muted: false, mutedUntil: null }))
      onActivity?.()
    }, remaining)
    return () => window.clearTimeout(timer)
  }, [chatSettings.muted, chatSettings.mutedUntil])

  useEffect(() => {
    const expiries = messages.map((message) => message.expiresAt && new Date(message.expiresAt).getTime()).filter((expiresAt) => Number.isFinite(expiresAt))
    if (!expiries.length) return undefined
    const timer = window.setTimeout(() => {
      const now = Date.now()
      setMessages((items) => items.filter((message) => !message.expiresAt || new Date(message.expiresAt).getTime() > now))
      onActivity?.()
    }, Math.max(0, Math.min(...expiries) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [messages])

  useEffect(() => { historyRef.current?.scrollTo({ top: historyRef.current.scrollHeight, behavior: 'smooth' }) }, [messages.length, selected])

  useEffect(() => {
    if (socketRef.current?.connected) subscribeToPresence(socketRef.current)
  }, [connections])

  useEffect(() => {
    if (!selectedId || messagesConnectionRef.current !== selectedId || !loadedConversationsRef.current.has(selectedId)) return
    conversationCacheRef.current.set(selectedId, {
      messages,
      deleteWindowMs,
      loadedAt: Date.now(),
    })
  }, [messages, deleteWindowMs, selectedId])

  useEffect(() => {
    if (recorderRef.current?.state === 'recording') {
      discardRecordingRef.current = true
      recorderRef.current.stop()
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    }
    setMedia(null)
    setVoiceSeconds(0)
    if (!selectedId) {
      messagesConnectionRef.current = null
      setMessages([])
      setNextMessageCursor(null)
      setHistoryLoading(false)
      return
    }
    const controller = new AbortController()
    let active = true
    const cached = conversationCacheRef.current.get(selectedId)
    messagesConnectionRef.current = selectedId
    if (cached) {
      setMessages(cached.messages)
      setDeleteWindowMs(cached.deleteWindowMs)
    } else {
      setMessages([])
    }
    const cacheIsFresh = cached && Date.now() - cached.loadedAt < CONVERSATION_CACHE_TTL_MS
    setHistoryLoading(!cached)
    setNotice('')
    setIsTyping(false)
    if (cacheIsFresh) {
      socketRef.current?.emit('conversation:join', { connectionId: selectedId }, (result) => {
        if (result && !result.ok) setNotice(result.message)
        else socketRef.current?.emit('conversation:read', { connectionId: selectedId }, (readResult) => {
          if (readResult?.ok) onActivity?.()
        })
      })
      return () => { active = false; controller.abort() }
    }
    fetch(`/api/messages/${selectedId}`, { credentials: 'include', signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Could not load this conversation.')))
      .then((data) => {
        if (!active) return
        setDeleteWindowMs(data.deleteForEveryoneWindowMs || 60 * 60 * 1000)
        setNextMessageCursor(data.nextCursor || null)
        const queued = queuedMessagesFor(currentUser.id, selectedId)
        setMessages([...data.messages, ...queued.filter((queuedMessage) => !data.messages.some((message) => message.id === queuedMessage.id))])
        loadedConversationsRef.current.add(selectedId)
        conversationCacheRef.current.set(selectedId, {
          messages: data.messages,
          deleteWindowMs: data.deleteForEveryoneWindowMs || 60 * 60 * 1000,
          loadedAt: Date.now(),
        })
        socketRef.current?.emit('conversation:read', { connectionId: selectedId }, (result) => { if (result?.ok) onActivity?.() })
      })
      .catch((error) => {
        if (active && error.name !== 'AbortError') setNotice(error.message || 'Could not load this conversation.')
      })
      .finally(() => { if (active) setHistoryLoading(false) })
    socketRef.current?.emit('conversation:join', { connectionId: selectedId }, (result) => {
      if (result && !result.ok) setNotice(result.message)
    })
    return () => { active = false; controller.abort() }
  }, [selectedId])

  function updateDraft(event) {
    setDraft(event.target.value)
    if (!selected) return
    socketRef.current?.emit('typing:start', { connectionId: selected.id })
    clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(() => socketRef.current?.emit('typing:stop', { connectionId: selected.id }), 1500)
  }

  async function updateChatTheme(chatTheme) {
    if (savingChatTheme || chatTheme === (currentUser.chatTheme || 'sage')) return
    localStorage.setItem(`hushnest-chat-theme:${currentUser.id}`, chatTheme)
    onUserUpdate?.({ ...currentUser, chatTheme })
    setSavingChatTheme(true)
    try {
      const response = await fetch('/api/auth/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ ...currentUser, chatTheme }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message || 'Could not save chat theme.')
      onUserUpdate?.(data.user)
    } catch {
      setNotice('Chat theme saved on this device and will sync when you are online.')
    } finally {
      setSavingChatTheme(false)
    }
  }

  async function muteChat(duration) {
    if (!selected) return
    try {
      const response = await fetch(`/api/chats/${selected.id}/mute`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ duration }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setChatSettings((settings) => ({ ...settings, muted: true, mutedUntil: data.mutedUntil }))
      setChatMenuSection('')
      setNotice('Notifications muted.')
    } catch (error) { setNotice(error.message || 'Could not mute this chat.') }
  }

  async function setDisappearingMessages(seconds) {
    if (!selected) return
    try {
      const response = await fetch(`/api/users/connections/${selected.id}/disappearing`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ seconds }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setChatSettings((settings) => ({ ...settings, disappearAfterSeconds: data.disappearAfterSeconds }))
      setChatMenuSection('')
      setNotice(data.disappearAfterSeconds ? 'Disappearing messages updated.' : 'Disappearing messages turned off.')
    } catch (error) { setNotice(error.message || 'Could not update disappearing messages.') }
  }

  async function loadOlderMessages() {
    if (!selectedId || !nextMessageCursor || loadingOlder) return
    setLoadingOlder(true)
    try {
      const response = await fetch(`/api/messages/${selectedId}?before=${encodeURIComponent(nextMessageCursor)}`, { credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not load older messages.')
      setMessages((items) => [...data.messages.filter((message) => !items.some((item) => item.id === message.id)), ...items])
      setNextMessageCursor(data.nextCursor || null)
    } catch (error) {
      setNotice(error.message || 'Could not load older messages.')
    } finally {
      setLoadingOlder(false)
    }
  }

  function replacePendingMessage(localId, message, connectionId) {
    const objectUrl = localMediaUrlsRef.current.get(localId)
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl)
      localMediaUrlsRef.current.delete(localId)
    }
    if (selectedRef.current?.id !== connectionId) return
    setMessages((items) => {
      if (items.some((item) => item.id === message.id)) return items.filter((item) => item.id !== localId)
      if (items.some((item) => item.id === localId)) {
        return items.map((item) => item.id === localId ? message : item)
      }
      return [...items, message]
    })
  }

  function failPendingMessage(localId) {
    setMessages((items) => items.map((item) => item.id === localId ? { ...item, localStatus: 'failed' } : item))
  }

  async function syncSelectedConversation() {
    const connectionId = selectedRef.current?.id
    if (!connectionId) return
    try {
      const response = await fetch(`/api/messages/${connectionId}`, { credentials: 'include' })
      if (!response.ok) return
      const data = await response.json()
      if (selectedRef.current?.id !== connectionId) return
      setMessages((items) => {
        const pending = items.filter((item) => String(item.id).startsWith('local-'))
        const merged = [...data.messages]
        pending.forEach((item) => { if (!merged.some((message) => message.id === item.id)) merged.push(item) })
        return merged
      })
      conversationCacheRef.current.set(connectionId, { messages: data.messages, deleteWindowMs: data.deleteForEveryoneWindowMs || 60 * 60 * 1000, loadedAt: Date.now() })
    } catch {
      // The reconnect loop will try again; the current UI keeps its cached messages.
    }
  }

  function sendQueuedMessage(queued, activeSocket = socketRef.current) {
    if (!activeSocket?.connected || retryingMessageIdsRef.current.has(queued.id)) return
    retryingMessageIdsRef.current.add(queued.id)
    updateQueuedMessage(queued.id, { localStatus: 'sending', attempts: (queued.attempts || 0) + 1 })
    setMessages((items) => items.map((item) => item.id === queued.id ? { ...item, localStatus: 'sending' } : item))
    activeSocket.timeout(15_000).emit('message:send', {
      connectionId: queued.connectionId,
      content: queued.content,
      replyTo: queued.replyTo?.messageId,
      clientMessageId: queued.id,
    }, (error, result) => {
      retryingMessageIdsRef.current.delete(queued.id)
      if (error || !result?.ok) {
        updateQueuedMessage(queued.id, { localStatus: 'failed' })
        failPendingMessage(queued.id)
        return
      }
      removeQueuedMessage(queued.id)
      if (result.message) replacePendingMessage(queued.id, result.message, queued.connectionId)
    })
  }

  function retryQueuedMessages(activeSocket = socketRef.current) {
    if (!activeSocket?.connected) return
    queuedMessagesFor(currentUser.id).forEach((queued) => sendQueuedMessage(queued, activeSocket))
  }

  function retryMessage(localId) {
    const queued = queuedMessagesFor(currentUser.id).find((item) => item.id === localId)
    if (queued) sendQueuedMessage(queued)
  }

  function sendMessage(event) {
    event.preventDefault()
    const content = draft.trim()
    if (!content || !selected) return
    const connectionId = selected.id
    const localId = createLocalMessageId()
    const replyTo = replyingTo ? {
      messageId: replyingTo.id,
      senderId: String(replyingTo.sender),
      snippet: replyingTo.deletedForEveryone ? 'This message was deleted' : (replyingTo.content || `${replyingTo.type || 'Media'} attachment`),
      type: replyingTo.type,
    } : null
    const queued = {
      id: localId,
      userId: String(currentUser.id),
      connectionId: String(connectionId),
      sender: String(currentUser.id),
      content,
      type: 'text',
      replyTo,
      reactions: [],
      createdAt: new Date().toISOString(),
      localStatus: 'sending',
      attempts: 0,
    }
    saveQueuedMessage(queued)
    setMessages((items) => [...items, queued])
    setDraft('')
    setReplyingTo(null)
    clearTimeout(typingTimer.current)
    socketRef.current?.emit('typing:stop', { connectionId })
    const socket = socketRef.current
    if (!socket?.connected) {
      updateQueuedMessage(localId, { localStatus: 'queued' })
      setMessages((items) => items.map((item) => item.id === localId ? { ...item, localStatus: 'queued' } : item))
      setNotice('Message queued. It will send when you are back online.')
      return
    }
    sendQueuedMessage(queued, socket)
  }

  function addEmoji(emoji) { setDraft((text) => `${text}${emoji}`); setEmojiOpen(false) }
  function selectMedia(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/') && !file.type.startsWith('application/') && file.type !== 'text/plain') return setNotice('Choose an image, video, or document.')
    if (file.size > 25 * 1024 * 1024) return setNotice('Media must be 25 MB or smaller.')
    setMedia(file)
  }
  async function startVoiceRecording() {
    if (!selected || voiceRecording || media || chatSettings.blockedByMe || uploading) return
    const connectionId = selected.id
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice('Voice recording is not supported by this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mountedRef.current || selectedRef.current?.id !== connectionId) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      mediaStreamRef.current = stream
      recorderRef.current = recorder
      recordingChunksRef.current = []
      discardRecordingRef.current = false
      recordingStartedAtRef.current = Date.now()
      setVoiceSeconds(0)
      setNotice('')
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordingChunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        recordingChunksRef.current = []
        recorderRef.current = null
        mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
        mediaStreamRef.current = null
        clearInterval(recordingTimerRef.current)
        if (mountedRef.current) setVoiceRecording(false)
        if (!mountedRef.current || discardRecordingRef.current) return
        if (!blob.size) {
          setNotice('No audio was recorded. Check your microphone and try again.')
          return
        }
        if (blob.size > MAX_VOICE_BYTES) {
          setNotice('Voice messages must be 10 MB or smaller.')
          return
        }
        const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'
        setMedia(new File([blob], `voice-message.${extension}`, { type: blob.type, lastModified: Date.now() }))
      }
      recorder.start(1000)
      setVoiceRecording(true)
      recordingTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000)
        setVoiceSeconds(Math.min(elapsed, MAX_VOICE_SECONDS))
        if (elapsed >= MAX_VOICE_SECONDS && recorderRef.current?.state === 'recording') {
          setNotice('Recording reached the 2-minute limit.')
          recorderRef.current.stop()
        }
      }, 250)
    } catch (error) {
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
      if (!mountedRef.current) return
      const message = error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
        ? 'Microphone access was denied. Allow microphone access in your browser settings to record a voice message.'
        : error.name === 'NotFoundError'
          ? 'No microphone was found on this device.'
          : 'Could not start recording. Check your microphone and try again.'
      setNotice(message)
    }
  }
  function stopVoiceRecording(discard = false) {
    discardRecordingRef.current = discard
    clearInterval(recordingTimerRef.current)
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    if (discard) {
      setMedia(null)
      setVoiceSeconds(0)
    }
  }
  async function sendMedia() {
    if (!media || !selected || uploading) return
    const file = media
    const connection = selected
    const content = draft.trim()
    const localId = createLocalMessageId()
    const type = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'doc'
    const objectUrl = ['image', 'video', 'audio'].includes(type) ? URL.createObjectURL(file) : ''
    if (objectUrl) localMediaUrlsRef.current.set(localId, objectUrl)
    setMessages((items) => [...items, {
      id: localId,
      sender: String(currentUser.id),
      content,
      type,
      attachment: objectUrl ? { url: objectUrl, kind: type, fileName: file.name, mimeType: file.type, bytes: file.size } : null,
      attachments: [],
      reactions: [],
      createdAt: new Date().toISOString(),
      localStatus: 'sending',
    }])
    setMedia(null)
    setDraft('')
    setReplyingTo(null)
    setUploading(true)
    setNotice('')
    socketRef.current?.emit('typing:stop', { connectionId: connection.id })
    try {
      const uploadFile = await optimizeImageForUpload(file)
      const form = new FormData()
      form.append('file', uploadFile)
      form.append('content', content)
      form.append('clientMessageId', localId)
      const response = await fetch(`/api/messages/${connection.id}/attachments`, { method: 'POST', credentials: 'include', body: form })
      const data = await response.json()
      if (!response.ok) {
        failPendingMessage(localId)
        setNotice(data.message || 'Could not send media.')
        return
      }
      replacePendingMessage(localId, data.message, connection.id)
    } catch {
      failPendingMessage(localId)
      setNotice('Could not upload media. Check your connection.')
    } finally { setUploading(false) }
  }
  function react(messageId, emoji) {
    const previous = messages.find((message) => message.id === messageId)?.reactions || []
    const mine = previous.find((reaction) => String(reaction.userId || reaction.user) === String(currentUser.id))
    const next = mine?.emoji === emoji
      ? previous.filter((reaction) => String(reaction.userId || reaction.user) !== String(currentUser.id))
      : [...previous.filter((reaction) => String(reaction.userId || reaction.user) !== String(currentUser.id)), { userId: String(currentUser.id), emoji }]
    setMessages((items) => items.map((message) => message.id === messageId ? { ...message, reactions: next } : message))
    socketRef.current?.emit('message:react', { messageId, emoji }, (result) => {
      if (!result?.ok) { setMessages((items) => items.map((message) => message.id === messageId ? { ...message, reactions: previous } : message)); setNotice(result?.message || 'Could not update reaction.') }
    })
    setReactionFor(null)
  }

  async function editMessage(message) {
    if (!selected || String(message.sender) !== String(currentUser.id) || message.type !== 'text' || message.deletedForEveryone) return
    const content = window.prompt('Edit message', message.content)
    if (content === null) return
    const nextContent = content.trim()
    if (!nextContent) return setNotice('A message cannot be empty.')
    if (nextContent === message.content) return
    const previous = message
    const editedAt = new Date().toISOString()
    setMessages((items) => items.map((item) => item.id === message.id ? { ...item, content: nextContent, editedAt } : item))
    setReactionFor(null)
    try {
      const response = await fetch(`/api/messages/${message.id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: nextContent }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setMessages((items) => items.map((item) => item.id === message.id ? { ...item, ...data.message } : item))
      onActivity?.()
    } catch (error) {
      setMessages((items) => items.map((item) => item.id === message.id ? previous : item))
      setNotice(error.message || 'Could not edit message.')
    }
  }

  async function deleteMessage(scope) {
    if (!deleteTarget || !selected) return
    const original = deleteTarget
    const previousReplies = new Map(messages.filter((message) => message.replyTo).map((message) => [message.id, message.replyTo]))
    setDeleteTarget(null)
    if (scope === 'me') {
      setMessages((items) => items
        .filter((message) => message.id !== original.id)
        .map((message) => message.replyTo?.messageId === original.id
          ? { ...message, replyTo: { ...message.replyTo, deletedForEveryone: true } }
          : message))
    } else {
      setMessages((items) => items.map((message) => ({
        ...message,
        ...(message.id === original.id ? { content: '', attachment: null, attachments: [], links: [], reactions: [], deletedForEveryone: true, deletedBy: currentUser.id } : {}),
        ...(message.replyTo?.messageId === original.id ? { replyTo: { ...message.replyTo, deletedForEveryone: true } } : {}),
      })))
    }
    try {
      const response = await fetch(`/api/messages/${original.id}?scope=${scope}`, { method: 'DELETE', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) {
        const error = new Error(data.message)
        error.code = data.code
        throw error
      }
      onActivity?.()
    } catch (error) {
      if (error.code === 'ALREADY_DELETED') {
        setMessages((items) => items.map((message) => message.id === original.id
          ? { ...message, content: '', attachment: null, attachments: [], links: [], reactions: [], deletedForEveryone: true }
          : message))
      } else {
        setMessages((items) => {
          const restored = items.map((message) => ({
            ...message,
            ...(previousReplies.has(message.id) ? { replyTo: previousReplies.get(message.id) } : {}),
            ...(message.id === original.id ? original : {}),
          }))
          if (scope === 'me' && !restored.some((message) => message.id === original.id)) restored.push(original)
          return restored.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        })
      }
      setNotice(error.message || "Couldn't delete. Try again")
    }
  }

  function canDeleteForEveryone(message) {
    const age = Date.now() - new Date(message.createdAt).getTime()
    return String(message.sender) === String(currentUser.id) && !message.deletedForEveryone && age >= 0 && age <= deleteWindowMs
  }

  async function unblockContact() {
    if (!selected) return
    try {
      const response = await fetch(`/api/users/${selected.user._id || selected.user.id}/unblock`, { method: 'POST', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setChatSettings((settings) => ({ ...settings, blockedByMe: false }))
      onActivity?.()
    } catch (error) { setNotice(error.message || 'Could not unblock this contact.') }
  }

  async function unmuteChat() {
    if (!selected) return
    try {
      const response = await fetch(`/api/chats/${selected.id}/unmute`, { method: 'PATCH', credentials: 'include' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      setChatSettings((settings) => ({ ...settings, muted: false, mutedUntil: null }))
      onActivity?.()
    } catch (error) { setNotice(error.message || 'Could not unmute this chat.') }
  }

  function mutedUntilLabel(until) {
    return new Date(until).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
  }

  function beginSwipe(event, message) {
    if (message.type === 'system' || message.deletedForEveryone || event.pointerType === 'mouse' && event.button !== 0) return
    swipeRef.current = { id: message.id, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  function moveSwipe(event) {
    const start = swipeRef.current
    if (!start) return
    const x = event.clientX - start.x
    const y = event.clientY - start.y
    if (Math.abs(y) > Math.abs(x)) return
    if (x > 0) setSwiping({ id: start.id, x: Math.min(x, 90) })
  }
  function endSwipe() {
    if (swiping?.x >= 56) {
      const message = messages.find((item) => item.id === swiping.id)
      if (message) { navigator.vibrate?.(10); setReplyingTo(message) }
    }
    swipeRef.current = null
    setSwiping(null)
  }

  useEffect(() => {
    const history = historyRef.current
    if (!history) return undefined
    let pressTimer
    const messageFor = (target) => {
      const wrap = target.closest('.message-wrap')
      if (!wrap) return null
      const index = [...history.querySelectorAll('.message-wrap')].indexOf(wrap)
      return messages[index] || null
    }
    const heart = (event) => {
      if (event.target.closest('button, a, video')) return
      const message = messageFor(event.target)
      if (message && message.type !== 'system' && !message.deletedForEveryone) react(message.id, '❤️')
    }
    const startPress = (event) => {
      if (event.pointerType !== 'touch' || event.target.closest('button, a, video')) return
      const message = messageFor(event.target)
      if (message && message.type !== 'system') pressTimer = window.setTimeout(() => {
        navigator.vibrate?.(10)
        setReactionFor(null)
        setDeleteTarget(message)
      }, 400)
    }
    const openDelete = (event) => {
      if (event.target.closest('button, a, video')) return
      const message = messageFor(event.target)
      if (!message || message.type === 'system') return
      event.preventDefault()
      setReactionFor(null)
      setDeleteTarget(message)
    }
    const clearPress = () => window.clearTimeout(pressTimer)
    history.addEventListener('dblclick', heart)
    history.addEventListener('contextmenu', openDelete)
    history.addEventListener('pointerdown', startPress)
    history.addEventListener('pointerup', clearPress)
    history.addEventListener('pointercancel', clearPress)
    history.addEventListener('pointermove', clearPress)
    return () => { history.removeEventListener('dblclick', heart); history.removeEventListener('contextmenu', openDelete); history.removeEventListener('pointerdown', startPress); history.removeEventListener('pointerup', clearPress); history.removeEventListener('pointercancel', clearPress); history.removeEventListener('pointermove', clearPress); clearPress() }
  }, [messages, currentUser.id])

  useEffect(() => {
    if (!deleteTarget) return undefined
    const close = (event) => { if (event.key === 'Escape') setDeleteTarget(null) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [deleteTarget])

  useEffect(() => {
    const history = historyRef.current
    if (!history) return undefined
    let start = null
    const findMessage = (target) => target.closest('.message')
    const down = (event) => {
      const bubble = findMessage(event.target)
      if (!bubble || bubble.classList.contains('tombstone')) return
      start = { bubble, x: event.clientX, y: event.clientY }
    }
    const move = (event) => {
      if (!start) return
      const x = event.clientX - start.x
      const y = event.clientY - start.y
      if (Math.abs(y) > Math.abs(x)) return
      if (x > 0) start.bubble.style.transform = `translateX(${Math.min(x, 90)}px)`
    }
    const up = (event) => {
      if (!start) return
      const distance = event.clientX - start.x
      const id = start.bubble.id.replace('message-', '')
      start.bubble.style.transform = ''
      start = null
      if (distance >= 56) {
        const message = messages.find((item) => item.id === id)
        if (message) { navigator.vibrate?.(10); setReplyingTo(message) }
      }
    }
    history.addEventListener('pointerdown', down)
    history.addEventListener('pointermove', move)
    history.addEventListener('pointerup', up)
    history.addEventListener('pointercancel', up)
    return () => { history.removeEventListener('pointerdown', down); history.removeEventListener('pointermove', move); history.removeEventListener('pointerup', up); history.removeEventListener('pointercancel', up) }
  }, [messages])

  function status(message) {
    if (message.localStatus === 'sending') return <LoaderCircle size={13} className="receipt message-sending" aria-label="Sending" />
    if (message.localStatus === 'failed') return message.userId
      ? <button type="button" className="receipt message-failed" aria-label="Retry sending message" title="Retry sending message" onClick={() => retryMessage(message.id)}><CircleAlert size={13} /></button>
      : <CircleAlert size={13} className="receipt message-failed" aria-label="Not sent" />
    if (message.readAt) return <CheckCheck size={13} className="receipt read" aria-label="Read" />
    if (message.deliveredAt) return <CheckCheck size={13} className="receipt" aria-label="Delivered" />
    return <Check size={13} className="receipt" aria-label="Sent" />
  }

  function messageDay(date) {
    const value = new Date(date)
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    if (value.toDateString() === today.toDateString()) return 'Today'
    if (value.toDateString() === yesterday.toDateString()) return 'Yesterday'
    return value.toLocaleDateString([], { day: 'numeric', month: 'short', year: value.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
  }

  function messageTime(date) {
    return new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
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

  const personId = (person) => String(person._id || person.id)
  const initials = (name) => name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  const contactAvatar = (person) => {
    const colors = { nebula: ['#7c5cff', '#f472b6'], sunset: ['#f97316', '#f43f5e'], ocean: ['#0ea5e9', '#6366f1'], forest: ['#10b981', '#06b6d4'], candy: ['#ec4899', '#a855f7'], mono: ['#475569', '#94a3b8'] }[person.theme] || ['#7c5cff', '#f472b6']
    return person.avatarUrl ? <img className="chat-avatar" src={person.avatarUrl} alt="" /> : <span className="chat-avatar" style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }}>{initials(person.nickname || person.name)}</span>
  }

  const visibleMessages = messageSearch.trim()
    ? messages.filter((message) => `${message.content || ''} ${message.replyTo?.snippet || ''}`.toLocaleLowerCase().includes(messageSearch.trim().toLocaleLowerCase()))
    : messages

  return (
    <section className="messages-card chat-theme-surface" style={chatThemeVariables(currentUser.chatTheme || localStorage.getItem(`hushnest-chat-theme:${currentUser.id}`) || 'sage', colorMode)}>
      <div className="messages-heading"><MessageCircle size={17} /><strong>Private messages</strong></div>
      {connections.length === 0 ? <p className="empty-copy">Accept a connection request to start a private conversation.</p> : <div className="messages-layout">
        <div className="conversation-panel">{selected ? <>
          <div className="conversation-title"><button className="mobile-chat-back" type="button" onClick={() => onSelect(null)} aria-label="Back to profile and chats"><ArrowLeft size={19} /></button><button className="contact-open" type="button" onClick={() => setFriendProfileOpen(true)} aria-label={`Open ${contactName}'s profile`}>{contactAvatar(selected.user)}<div><strong>{contactName}</strong><span className="contact-presence">{isTyping ? 'Typing…' : onlineUsers[personId(selected.user)] ? 'Online' : lastSeenLabel(selected.user.lastSeen) || selected.user.about || 'Offline'}</span></div></button><aside className="chat-actions">{!chatSettings.blockedByMe && <button type="button" aria-label={`Start audio call with ${contactName}`} title="Start audio call" disabled={Boolean(audioCall.call)} onClick={() => audioCall.startCall(selected)}><Phone size={18} /></button>}<button type="button" aria-label="Chat options" aria-expanded={chatMenuOpen} onClick={() => { setChatMenuOpen((open) => !open); setChatMenuSection('') }}><MoreVertical size={18} /></button>{chatSettings.muted && <span className="chat-setting-icons" title="Notifications muted"><BellOff size={16} /></span>}{chatMenuOpen && <div className="chat-options-menu">{!chatMenuSection ? <><button className="chat-option-row" type="button" onClick={() => setChatMenuSection('search')}><Search size={16} /> Search messages</button><button className="chat-option-row" type="button" onClick={() => setChatMenuSection('mute')}><BellOff size={16} /> Mute notifications</button><button className="chat-option-row" type="button" onClick={() => setChatMenuSection('disappearing')}><Timer size={16} /> Disappearing messages</button><button className="chat-option-row" type="button" onClick={() => { setFriendProfileOpen(true); setChatMenuOpen(false) }}><Info size={16} /> Chat info</button><div className="chat-options-title"><Palette size={15} /> Chat theme</div><div className="chat-options-themes">{Object.entries(chatThemes).map(([id, theme]) => { const selectedTheme = (currentUser.chatTheme || 'sage') === id; return <button key={id} type="button" className={selectedTheme ? 'is-selected' : ''} aria-pressed={selectedTheme} disabled={savingChatTheme} onClick={() => updateChatTheme(id)}><span style={{ background: theme.light.bg }}><i style={{ background: theme.light.in }} /><b style={{ background: theme.light.out }} /></span>{theme.name}{selectedTheme && <Check size={13} />}</button> })}</div></> : <div className="chat-options-section"><button className="chat-options-back" type="button" onClick={() => setChatMenuSection('')}><ChevronLeft size={16} /> Back</button>{chatMenuSection === 'search' && <><label htmlFor="chat-message-search">Search messages</label><div className="chat-options-search"><Search size={15} /><input id="chat-message-search" autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Search this chat" />{messageSearch && <button type="button" aria-label="Clear search" onClick={() => setMessageSearch('')}><X size={14} /></button>}</div><p>Searches messages currently loaded in this chat.</p></>}{chatMenuSection === 'mute' && <><strong>Mute notifications</strong><div className="chat-options-choices">{[['8h', '8 hours'], ['1w', '1 week'], ['always', 'Always']].map(([value, label]) => <button key={value} type="button" onClick={() => muteChat(value)}>{label}</button>)}{chatSettings.muted && <button type="button" onClick={() => { unmuteChat(); setChatMenuSection('') }}>Unmute</button>}</div></>}{chatMenuSection === 'disappearing' && <><strong>Disappearing messages</strong><div className="chat-options-choices">{[[0, 'Off'], [86400, '24 hours'], [604800, '7 days'], [7776000, '90 days']].map(([seconds, label]) => <button key={seconds} type="button" className={chatSettings.disappearAfterSeconds === seconds ? 'is-selected' : ''} onClick={() => setDisappearingMessages(seconds)}>{label}</button>)}</div></>}</div>}</div>}</aside></div>
          {chatSettings.muted && <div className="muted-banner"><BellOff size={15} /><span>{chatSettings.mutedUntil ? `Notifications muted until ${mutedUntilLabel(chatSettings.mutedUntil)}` : 'Notifications muted'}</span><button type="button" onClick={unmuteChat}>Unmute</button></div>}
          <div className="message-history" ref={historyRef}>
            {nextMessageCursor && <button className="load-older-messages" type="button" onClick={loadOlderMessages} disabled={loadingOlder}>{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}
            {historyLoading ? <p className="empty-copy" role="status">Loading conversation…</p> : messages.length === 0 && <p className="empty-copy">No messages yet. Say hello.</p>}
            {!historyLoading && messageSearch.trim() && visibleMessages.length === 0 && <p className="empty-copy">No messages match “{messageSearch}”.</p>}
            {visibleMessages.map((message, index) => <Fragment key={message.id}>
              {index === 0 || messageDay(visibleMessages[index - 1].createdAt) !== messageDay(message.createdAt) ? <div className="date-divider"><span>{messageDay(message.createdAt)}</span></div> : null}
              <div className={`message-wrap${message.type === 'system' ? ' system-message-wrap' : ''}`}>
                <div id={`message-${message.id}`} tabIndex={message.type === 'system' ? -1 : 0} onKeyDown={(event) => event.key === 'Delete' && message.type !== 'system' && setDeleteTarget(message)} className={`${String(message.sender) === String(currentUser.id) ? 'message mine' : 'message'}${message.type === 'image' && !message.content ? ' media-only' : ''}${message.deletedForEveryone ? ' tombstone' : ''}${message.type === 'system' ? ' system-message' : ''}`}>
                  {message.type === 'system'
                    ? <p>{message.systemEvent === 'call' && <Phone size={13} aria-hidden="true" />} {message.systemEvent === 'call' ? `${String(message.sender) === String(currentUser.id) ? 'You' : contactName} · ${message.content}` : `${String(message.sender) === String(currentUser.id) ? 'You' : contactName} ${message.content}`}</p>
                    : message.deletedForEveryone
                      ? <><p>🚫 {String(message.sender) === String(currentUser.id) ? 'You deleted this message' : 'This message was deleted'}</p><time>{messageTime(message.createdAt)}</time></>
                                  : <>{message.replyTo && <div className="message-quote"><b>{String(message.replyTo.senderId) === String(currentUser.id) ? 'You' : contactName}</b><span>{message.replyTo.deletedForEveryone ? 'This message was deleted' : message.replyTo.snippet}</span></div>}{message.attachment?.kind === 'image' && <img className="message-media" src={message.attachment.url} alt={message.attachment.fileName || 'Shared image'} onClick={() => setPhotoPreview({ name: contactName, avatarUrl: message.attachment.url })} />}{message.attachment?.kind === 'video' && <video className="message-media" controls preload="metadata"><source src={message.attachment.url} type={message.attachment.mimeType} /></video>}{message.attachment?.kind === 'audio' && <audio className="message-audio" controls preload="metadata" src={message.attachment.url}>Your browser does not support audio playback.</audio>}{message.content && <p>{message.content}</p>}{message.type === 'audio' && !message.content && <span className="voice-message-label"><Mic size={14} /> Voice message</span>}<time>{messageTime(message.createdAt)}{String(message.sender) === String(currentUser.id) && <span className="message-status">{status(message)}</span>}</time></>}
                </div>
                {message.editedAt && !message.deletedForEveryone && <small className="message-edited">Edited</small>}
                {message.type !== 'system' && <>
                  <button className="react-open" type="button" onClick={() => message.deletedForEveryone ? setDeleteTarget(message) : setReactionFor(reactionFor === message.id ? null : message.id)} aria-label={message.deletedForEveryone ? 'Delete message' : 'Message actions'} title={message.deletedForEveryone ? 'Delete message' : 'Message actions'}>{message.deletedForEveryone ? <Trash2 size={14} /> : <MoreVertical size={15} />}</button>
                  {reactionFor === message.id && !message.deletedForEveryone && <div className="reaction-picker">{['❤️', '👍', '😂', '😮', '😢', '🙏'].map((emoji) => <button key={emoji} type="button" onClick={() => react(message.id, emoji)}>{emoji}</button>)}<button type="button" className="delete-action" onClick={() => { setReactionFor(null); setDeleteTarget(message) }} aria-label="Delete message"><Trash2 size={14} /></button></div>}
                  {reactionFor === message.id && !message.deletedForEveryone && String(message.sender) === String(currentUser.id) && message.type === 'text' && <button className="message-edit-action" type="button" onClick={() => editMessage(message)}>Edit</button>}
                  {!message.deletedForEveryone && message.reactions?.length > 0 && <div className="reaction-list">{Object.entries(message.reactions.reduce((all, reaction) => ({ ...all, [reaction.emoji]: (all[reaction.emoji] || 0) + 1 }), {})).map(([emoji, count]) => <button type="button" key={emoji} onClick={() => react(message.id, emoji)}>{emoji} {count}</button>)}</div>}
                </>}
              </div>
            </Fragment>)}
            {isTyping && <div className="typing-indicator" role="status" aria-label={`${contactName} is typing`}><span className="typing-dots" aria-hidden="true"><i /><i /><i /></span></div>}
          </div>
          {voiceRecording && <div className="voice-recording-bar" role="status"><span className="voice-recording-dot" /><span>Recording voice message</span><time>{`${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')}`}</time><button type="button" onClick={() => stopVoiceRecording()} aria-label="Stop voice recording"><Square size={15} /> Stop</button><button type="button" onClick={() => stopVoiceRecording(true)} aria-label="Cancel voice recording"><X size={16} /></button></div>}
          {media && <div className={`media-ready${voicePreviewUrl ? ' voice-media-ready' : ''}`}>{media.type.startsWith('audio/') ? <Mic size={15} /> : <ImagePlus size={15} />}<span>{media.type.startsWith('audio/') ? 'Voice message' : media.name}</span>{voicePreviewUrl && <audio className="voice-preview-player" controls preload="metadata" src={voicePreviewUrl}>Your browser does not support audio playback.</audio>}{voicePreviewUrl && <button className="voice-send-button" type="button" onClick={sendMedia} disabled={uploading} aria-label="Send voice message">{uploading ? 'Sending…' : 'Send voice message'}</button>}<button type="button" onClick={() => setMedia(null)} aria-label="Remove selected media"><X size={14} /></button></div>}
          {replyingTo && <div className="reply-bar"><span><b>{String(replyingTo.sender) === String(currentUser.id) ? 'You' : contactName}</b>{replyingTo.deletedForEveryone ? 'This message was deleted' : (replyingTo.content || `${replyingTo.type || 'Media'} attachment`)}</span><button type="button" onClick={() => setReplyingTo(null)} aria-label="Cancel reply"><X size={15} /></button></div>}
          {chatSettings.blockedByMe ? <div className="blocked-composer"><span>You blocked this contact</span><button type="button" onClick={unblockContact}>Unblock</button></div> : <form className="message-form" onSubmit={(event) => { event.preventDefault(); media ? sendMedia() : sendMessage(event) }}><label className="media-select" aria-label="Choose a photo or video"><ImagePlus size={18} /><input type="file" accept="image/*,video/*" onChange={selectMedia} disabled={uploading} /></label><button className="emoji-toggle" type="button" onClick={() => setEmojiOpen(!emojiOpen)} aria-label="Choose emoji"><Smile size={18} /></button>{emojiOpen && <div className="emoji-picker">{['😀','😂','🥰','😍','😭','😎','🤔','😡','🎉','🔥','❤️','👍','👎','🙏','💜','✨','🚀','💯','👏','🤝','😴','🙌','🤗','🥳'].map((emoji) => <button type="button" key={emoji} onClick={() => addEmoji(emoji)}>{emoji}</button>)}</div>}<input value={draft} onChange={updateDraft} maxLength="1000" placeholder={media ? 'Add a caption (optional)' : 'Write a message'} aria-label="Message" />{!voiceRecording && !media && !draft.trim() ? <button className="voice-record-button" type="button" onClick={startVoiceRecording} aria-label="Record voice message" title="Record voice message" disabled={uploading}><Mic size={17} /></button> : !voiceRecording && <button type="submit" disabled={Boolean(media && uploading)} aria-label={media?.type.startsWith('audio/') ? 'Send voice message' : media ? 'Send media' : 'Send message'}><Send size={16} /></button>}</form>}
        </> : <div className="chat-empty"><MessageCircle size={28} /><strong>Select a conversation</strong><span>Choose a chat from the left sidebar to start messaging.</span></div>}</div>
      </div>}
      {notice && <p className="notice notice-error" role="status">{notice}</p>}
      {audioCall.call && <div className="audio-call-backdrop"><section className="audio-call-dialog" role="dialog" aria-modal="true" aria-label={`Audio call with ${audioCall.call.peerName}`}>
        <audio ref={audioCall.audioRef} autoPlay playsInline />
        <div className={`audio-call-avatar-wrap${audioCall.call.status === 'connected' ? ' is-connected' : ''}`}>
          <div className="audio-call-avatar">{audioCall.call.peerAvatar ? <img src={audioCall.call.peerAvatar} alt="" /> : initials(audioCall.call.peerName)}</div>
        </div>
        <strong className="audio-call-peer">{audioCall.call.peerName}</strong>
        <div className={`audio-call-status${audioCall.call.status === 'connected' ? ' is-connected' : ''}`} role="status">
          <span className="audio-call-status-dot" />
          {audioCall.call.status === 'requesting'
            ? 'Waiting for microphone'
            : audioCall.call.status === 'ringing'
              ? audioCall.call.role === 'incoming' ? 'Incoming audio call' : 'Ringing…'
              : audioCall.call.status === 'connected'
                ? 'Connected'
                : audioCall.call.status === 'reconnecting'
                  ? 'Reconnecting…'
                  : 'Connecting…'}
        </div>
        {audioCall.call.connectedAt && <time className="audio-call-duration" role="timer" aria-label={`Call duration ${formatCallDuration(callClock - audioCall.call.connectedAt)}`}>{formatCallDuration(callClock - audioCall.call.connectedAt)}</time>}
        {audioCall.call.muted && <span className="audio-call-muted-indicator"><MicOff size={14} /> Your microphone is muted</span>}
        {audioCall.call.status === 'connected' && <div className="audio-call-wave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>}
        <div className="audio-call-actions">
          {audioCall.call.role === 'incoming' && audioCall.call.status === 'ringing' && <>
            <button type="button" className="audio-call-accept" onClick={audioCall.acceptCall} aria-label="Answer audio call"><Phone size={19} /> Answer</button>
            <button type="button" className="audio-call-end" onClick={audioCall.declineCall} aria-label="Decline audio call"><PhoneOff size={19} /> Decline</button>
          </>}
          {audioCall.call.role === 'incoming' && audioCall.call.status === 'requesting' && <button type="button" className="audio-call-end" onClick={audioCall.declineCall} aria-label="Cancel answering the call"><PhoneOff size={19} /> Cancel</button>}
          {audioCall.call.role !== 'incoming' && !['connected', 'reconnecting'].includes(audioCall.call.status) && <button type="button" className="audio-call-end" onClick={audioCall.endCall} aria-label="Cancel audio call"><PhoneOff size={19} /> Cancel call</button>}
          {['connected', 'reconnecting'].includes(audioCall.call.status) && <>
            <button type="button" className={`audio-call-control${audioCall.call.muted ? ' is-muted' : ''}`} onClick={audioCall.toggleMute} aria-label={audioCall.call.muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={Boolean(audioCall.call.muted)}>
              {audioCall.call.muted ? <MicOff size={21} /> : <Mic size={21} />}
              <span>{audioCall.call.muted ? 'Unmute' : 'Mute'}</span>
            </button>
            {audioCall.call.audioPlaybackBlocked && <button type="button" className="audio-call-control" onClick={audioCall.enableRemoteAudio} aria-label="Enable call audio"><Volume2 size={21} /><span>Enable audio</span></button>}
            <button type="button" className="audio-call-control audio-call-end" onClick={audioCall.endCall} aria-label="End audio call"><PhoneOff size={21} /><span>End</span></button>
          </>}
        </div>
        <p className="audio-call-caption">Private one-to-one audio call</p>
      </section></div>}
      {deleteTarget && <div className="delete-dialog-backdrop" role="presentation" onMouseDown={() => setDeleteTarget(null)}><section className="delete-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title" onMouseDown={(event) => event.stopPropagation()}><h2 id="delete-title">Delete message?</h2><p>Delete for me removes it only from your chat. Delete for everyone removes it for both people.</p><div>{canDeleteForEveryone(deleteTarget) && <button className="delete-danger" type="button" onClick={() => deleteMessage('everyone')}>Delete for everyone</button>}<button className="delete-danger" type="button" onClick={() => deleteMessage('me')}>Delete for me</button><button type="button" autoFocus onClick={() => setDeleteTarget(null)}>Cancel</button></div></section></div>}
      {friendProfileOpen && selected && <FriendProfile connection={{ ...selected, ...chatSettings }} online={Boolean(onlineUsers[personId(selected.user)])} sharedRevision={sharedRevision} onClose={() => setFriendProfileOpen(false)} onSettingsChange={(next) => { setChatSettings((settings) => ({ ...settings, ...next })); onActivity?.() }} toast={(message) => setNotice(message)} onShowInChat={(messageId) => document.getElementById(`message-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />}
      {photoPreview && <div className="dp-viewer" role="presentation" onMouseDown={() => setPhotoPreview(null)}><div role="dialog" aria-modal="true" aria-label={`${photoPreview.name}'s profile photo`} onMouseDown={(event) => event.stopPropagation()}><button type="button" onClick={() => setPhotoPreview(null)} aria-label="Close profile photo"><X size={19} /></button><img src={photoPreview.avatarUrl} alt={`${photoPreview.name}'s profile`} /><strong>{photoPreview.name}</strong></div></div>}
    </section>
  )
}
