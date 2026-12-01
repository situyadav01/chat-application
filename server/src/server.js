import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import healthRouter from './routes/health.js'
import authRouter from './routes/auth.js'
import usersRouter from './routes/users.js'
import messagesRouter from './routes/messages.js'
import chatsRouter from './routes/chats.js'
import Message from './models/Message.js'
import ConnectionRequest from './models/ConnectionRequest.js'
import User from './models/User.js'
import { getCookie, verifySession } from './middleware/requireAuth.js'
import { getAcceptedConnection, getBlockStatus, otherUserId, usersAreBlocked } from './utils/connections.js'
import { extractLinks } from './utils/links.js'
import { processExpiredAssets } from './utils/assetCleanup.js'
import { randomUUID } from 'node:crypto'
import { httpRateLimit, socketRateLimit } from './middleware/rateLimit.js'
import { logError, logInfo } from './utils/logger.js'

dotenv.config()

const app = express()
const PORT = process.env.PORT || 5000
const httpServer = createServer(app)
const allowedOrigins = (process.env.CLIENT_ORIGINS || 'http://localhost:5173').split(',').map((origin) => origin.trim()).filter(Boolean)
const invalidOrigins = allowedOrigins.filter((origin) => {
  try {
    const url = new URL(origin)
    return url.origin !== origin
      || !['http:', 'https:'].includes(url.protocol)
      || (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')
  } catch {
    return true
  }
})
if (!allowedOrigins.length || invalidOrigins.length) {
  console.error('CORS configuration failed: CLIENT_ORIGINS must contain exact HTTP origins, and production origins must use HTTPS.')
  process.exit(1)
}
const corsOrigin = (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
  return callback(new Error('Origin is not allowed by CORS'))
}
const corsOptions = { origin: corsOrigin, credentials: true }
const io = new Server(httpServer, { cors: corsOptions })
app.set('io', io)
const activeCalls = new Map()

app.disable('x-powered-by')
// Preserve the real client IP when deployed behind a trusted reverse proxy.
app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false)
app.use(cors(corsOptions))
app.use((req, _res, next) => {
  req.requestId = randomUUID()
  next()
})
app.use(express.json({ limit: '6mb' }))
app.use('/api', httpRateLimit({ name: 'api', windowMs: 60_000, max: 240 }))
app.use((error, _req, res, next) => {
  if (error?.type === 'entity.too.large') return res.status(413).json({ message: 'Profile image is too large. Choose an image under 3 MB.' })
  return next(error)
})

app.get('/', (_req, res) => {
  res.json({ name: 'Hushnest API', message: 'API is running. Welcome!' })
})

app.use('/api/health', healthRouter)
app.use('/api/auth', authRouter)
app.use('/api/users', usersRouter)
app.use('/api/messages', messagesRouter)
app.use('/api/chats', chatsRouter)

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` })
})
app.use((error, req, res, _next) => {
  logError('http.unhandled_error', error, { requestId: req.requestId, method: req.method, path: req.path })
  if (res.headersSent) return
  res.status(error?.status || 500).json({ message: 'An unexpected server error occurred.', requestId: req.requestId })
})

async function startServer() {
  if (!process.env.MONGODB_URI || process.env.MONGODB_URI.includes('<')) {
    console.error('MongoDB connection failed: set MONGODB_URI in server/.env.')
    process.exit(1)
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.includes('replace-this')) {
    console.error('Server configuration failed: set JWT_SECRET in server/.env.')
    process.exit(1)
  }
  if (process.env.NODE_ENV === 'production') {
    const missingMediaConfig = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
      .filter((key) => !process.env[key])
    if (missingMediaConfig.length) {
      console.error(`Server configuration failed: missing ${missingMediaConfig.join(', ')} for production media uploads.`)
      process.exit(1)
    }
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI)
    logInfo('database.connected')
    const cleanupExpiredAssets = () => processExpiredAssets().catch((error) => console.error('Expired media cleanup worker failed:', error.message))
    cleanupExpiredAssets()
    setInterval(cleanupExpiredAssets, 15_000)

    io.use(async (socket, next) => {
      try {
        const token = getCookie(socket.handshake.headers.cookie, 'connectx_token')
        if (!token) throw new Error('Missing session')
        socket.userId = await verifySession(token)
        next()
      } catch {
        next(new Error('Authentication required'))
      }
    })

    async function recordCallActivity(call, reason, endedBy) {
      const durationSeconds = call.startedAt
        ? Math.max(0, Math.floor((Date.now() - call.startedAt.getTime()) / 1000))
        : 0
      const duration = durationSeconds
        ? `${String(Math.floor(durationSeconds / 60)).padStart(2, '0')}:${String(durationSeconds % 60).padStart(2, '0')}`
        : ''
      const eventContent = reason === 'no-answer'
        ? 'Audio call · no answer'
        : reason === 'declined'
          ? 'Declined audio call'
          : reason === 'cancelled'
            ? 'Cancelled audio call'
            : reason === 'ended'
              ? `Audio call · ${duration || 'ended'}`
              : `Audio call ended${duration ? ` · ${duration}` : ''}`
      const sender = endedBy || call.callerId
      const recipient = sender === call.callerId ? call.recipientId : call.callerId
      const message = await Message.create({
        connectionRequest: call.connectionId,
        sender,
        recipient,
        content: eventContent,
        type: 'system',
        systemEvent: 'call',
        deliveredAt: new Date(),
        readAt: new Date(),
      })
      const publicMessage = {
        id: String(message._id),
        sender: String(message.sender),
        content: message.content,
        type: message.type,
        systemEvent: message.systemEvent,
        createdAt: message.createdAt,
        expiresAt: null,
      }
      const event = { connectionId: call.connectionId, message: publicMessage }
      io.to(`conversation:${call.connectionId}`)
        .to(`user:${call.callerId}`)
        .to(`user:${call.recipientId}`)
        .emit('message:new', event)
    }

    function publicMessage(message) {
      return {
        id: String(message._id), sender: String(message.sender), content: message.content, type: message.type,
        attachment: message.attachment?.url ? message.attachment : null, attachments: message.attachments,
        links: message.links, replyTo: message.replyTo?.messageId ? { messageId: String(message.replyTo.messageId), senderId: String(message.replyTo.senderId), snippet: message.replyTo.snippet, type: message.replyTo.type } : null,
        reactions: (message.reactions || []).map((reaction) => ({ user: String(reaction.user), emoji: reaction.emoji })),
        createdAt: message.createdAt, expiresAt: message.expiresAt, deliveredAt: message.deliveredAt, readAt: message.readAt,
      }
    }

    function finishCall(call, reason, endedBy) {
      if (activeCalls.get(call.id) !== call) return
      clearTimeout(call.timeout)
      activeCalls.delete(call.id)
      const event = { callId: call.id, reason }
      io.to(`user:${call.callerId}`).emit('call:ended', event)
      io.to(`user:${call.recipientId}`).emit('call:ended', event)
      void recordCallActivity(call, reason, endedBy).catch((error) => {
        console.error('Audio call history save failed:', error.message)
      })
    }

    app.set('endCallsForConnection', (connectionId) => {
      for (const call of activeCalls.values()) {
        if (call.connectionId === String(connectionId)) finishCall(call, 'blocked')
      }
    })

    io.on('connection', (socket) => {
      socket.join(`user:${socket.userId}`)

      const isOnline = (userId) => io.sockets.adapter.rooms.get(`user:${userId}`)?.size > 0
      const broadcastPresence = (userId, online) => {
        for (const client of io.sockets.sockets.values()) {
          if (client.data.presenceUserIds?.has(String(userId))) client.emit('presence:update', { userId: String(userId), online })
        }
      }
      broadcastPresence(socket.userId, true)

      socket.on('call:start', async ({ connectionId } = {}, callback = () => {}) => {
        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (!connection) return callback({ ok: false, message: 'You cannot call this contact.' })
          const recipientId = String(otherUserId(connection, socket.userId))
          if (await usersAreBlocked(socket.userId, recipientId)) return callback({ ok: false, message: 'Calls are unavailable for this connection.' })
          if (!isOnline(recipientId)) return callback({ ok: false, message: 'This contact is offline.' })
          if ([...activeCalls.values()].some((call) => call.callerId === String(socket.userId) || call.recipientId === String(socket.userId) || call.callerId === recipientId || call.recipientId === recipientId)) {
            return callback({ ok: false, message: 'You or this contact is already on a call.' })
          }

          const call = {
            id: randomUUID(),
            connectionId: String(connection._id),
            callerId: String(socket.userId),
            recipientId,
            status: 'ringing',
            timeout: null,
          }
          activeCalls.set(call.id, call)
          call.timeout = setTimeout(() => finishCall(call, 'no-answer'), 45_000)
          io.to(`user:${recipientId}`).emit('call:incoming', {
            callId: call.id,
            connectionId: call.connectionId,
            callerId: call.callerId,
          })
          return callback({ ok: true, callId: call.id })
        } catch (error) {
          console.error('Audio call start failed:', error.message)
          return callback({ ok: false, message: 'Could not start this call.' })
        }
      })

      socket.on('call:accept', async ({ callId } = {}, callback = () => {}) => {
        const call = activeCalls.get(callId)
        if (!call || call.recipientId !== String(socket.userId) || call.status !== 'ringing') {
          return callback({ ok: false, message: 'This call is no longer available.' })
        }
        call.status = 'accepting'
        try {
          if (await usersAreBlocked(call.callerId, call.recipientId)) {
            finishCall(call, 'blocked')
            return callback({ ok: false, message: 'Calls are unavailable for this connection.' })
          }
          if (activeCalls.get(call.id) !== call || call.status !== 'accepting') {
            return callback({ ok: false, message: 'This call is no longer available.' })
          }
          clearTimeout(call.timeout)
          call.status = 'active'
          call.startedAt = new Date()
          io.to(`user:${call.callerId}`).emit('call:accepted', { callId: call.id })
          return callback({ ok: true })
        } catch (error) {
          console.error('Audio call accept failed:', error.message)
          finishCall(call, 'failed')
          return callback({ ok: false, message: 'Could not accept this call.' })
        }
      })

      socket.on('call:signal', async ({ callId, type, payload } = {}, callback = () => {}) => {
        const call = activeCalls.get(callId)
        const userId = String(socket.userId)
        if (!call || call.status !== 'active' || ![call.callerId, call.recipientId].includes(userId)) {
          return callback({ ok: false, message: 'This call is no longer available.' })
        }
        if (!['offer', 'answer', 'candidate'].includes(type) || !payload || typeof payload !== 'object') {
          return callback({ ok: false, message: 'Invalid call signal.' })
        }
        try {
          if (JSON.stringify(payload).length > 16_000) return callback({ ok: false, message: 'Call signal is too large.' })
          if (await usersAreBlocked(call.callerId, call.recipientId)) {
            finishCall(call, 'blocked')
            return callback({ ok: false, message: 'Calls are unavailable for this connection.' })
          }
          if (activeCalls.get(call.id) !== call || call.status !== 'active') {
            return callback({ ok: false, message: 'This call is no longer available.' })
          }
          const otherUserId = userId === call.callerId ? call.recipientId : call.callerId
          io.to(`user:${otherUserId}`).emit('call:signal', { callId: call.id, type, payload })
          return callback({ ok: true })
        } catch (error) {
          console.error('Audio call signaling failed:', error.message)
          return callback({ ok: false, message: 'Could not relay call audio.' })
        }
      })

      socket.on('call:finish', ({ callId, reason } = {}, callback = () => {}) => {
        const call = activeCalls.get(callId)
        const userId = String(socket.userId)
        if (!call || ![call.callerId, call.recipientId].includes(userId)) {
          return callback({ ok: false, message: 'This call is no longer available.' })
        }
        const endReason = call.status === 'ringing'
          ? (userId === call.recipientId ? 'declined' : 'cancelled')
          : 'ended'
        finishCall(call, reason === 'blocked' ? 'blocked' : endReason, userId)
        return callback({ ok: true })
      })

      const subscribeToPresence = async (connectionIds, callback = () => {}) => {
        try {
          const ids = Array.isArray(connectionIds) ? connectionIds.slice(0, 200) : []
          const requests = await ConnectionRequest.find({
            _id: { $in: ids }, status: 'accepted', $or: [{ sender: socket.userId }, { recipient: socket.userId }],
          }).select('sender recipient')
          const peerIds = requests.map((request) => otherUserId(request, socket.userId))
          const peerUsers = await User.find({ _id: { $in: peerIds } }).select('_id privacy.online')
          const peerById = new Map(peerUsers.map((user) => [String(user._id), user]))
          const visibleUsers = await Promise.all(requests.map(async (request) => {
            const userId = otherUserId(request, socket.userId)
            const blockStatus = await getBlockStatus(socket.userId, userId)
            if (blockStatus.blockedBySecond) return null
            const id = String(userId)
            return { userId: id, online: peerById.get(id)?.privacy?.online !== false && isOnline(id), visible: peerById.get(id)?.privacy?.online !== false }
          }))
          const users = visibleUsers.filter(Boolean)
          socket.data.presenceUserIds = new Set(users.filter((user) => user.visible).map((user) => user.userId))
          callback({ ok: true, users: users.map(({ userId, online }) => ({ userId, online })) })
        } catch {
          callback({ ok: false })
        }
      }

      socket.on('presence:subscribe', ({ connectionIds } = {}, callback = () => {}) => {
        subscribeToPresence(connectionIds, callback)
      })

      socket.on('conversation:join', async ({ connectionId }, callback = () => {}) => {
        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (!connection) return callback({ ok: false, message: 'You cannot access this conversation.' })
          socket.join(`conversation:${connection._id}`)
          return callback({ ok: true })
        } catch {
          return callback({ ok: false, message: 'Could not open this conversation.' })
        }
      })

      socket.on('message:send', async ({ connectionId, content, replyTo: replyId, clientMessageId }, callback = () => {}) => {
        const rate = socketRateLimit(socket, 'message-send', { windowMs: 60_000, max: 60 })
        if (!rate.allowed) return callback({ ok: false, code: 'RATE_LIMITED', message: 'You are sending messages too quickly. Please wait a moment.', retryAfterSeconds: rate.retryAfterSeconds })
        const text = typeof content === 'string' ? content.trim() : ''
        if (!text || text.length > 1000) return callback({ ok: false, message: 'Messages must be 1 to 1000 characters.' })
        const requestMessageId = typeof clientMessageId === 'string' && /^local-[a-z0-9-]{1,90}$/.test(clientMessageId)
          ? clientMessageId
          : undefined

        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (!connection) return callback({ ok: false, message: 'You cannot send messages in this conversation.' })
          const recipient = otherUserId(connection, socket.userId)
          const blockStatus = await getBlockStatus(socket.userId, recipient)
          if (blockStatus.blockedByFirst) return callback({ ok: false, code: 'BLOCKED_BY_YOU', message: 'You cannot send messages in this conversation.' })
          if (requestMessageId) {
            const existing = await Message.findOne({ sender: socket.userId, clientMessageId: requestMessageId })
            if (existing) return callback({ ok: true, message: publicMessage(existing), duplicate: true })
          }
          let replyTo = undefined
          if (replyId) {
            const original = await Message.findOne({ _id: replyId, connectionRequest: connection._id, deletedFor: { $ne: socket.userId }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).select('sender content type deletedForEveryone')
            if (original) replyTo = { messageId: original._id, senderId: original.sender, snippet: original.deletedForEveryone ? 'This message was deleted' : (original.content || (original.type === 'audio' ? 'Voice message' : `${original.type || 'message'} attachment`)), type: original.type }
          }
          const links = await extractLinks(text)
          const message = await Message.create({
            connectionRequest: connection._id,
            sender: socket.userId,
            recipient,
            content: text,
            type: links.length ? 'link' : 'text',
            links,
            clientMessageId: requestMessageId,
            replyTo,
            hiddenFromRecipient: blockStatus.blockedBySecond,
            expiresAt: connection.disappearAfterSeconds ? new Date(Date.now() + connection.disappearAfterSeconds * 1000) : null,
          })
          const visibleMessage = publicMessage(message)
          const event = { connectionId: String(connection._id), message: visibleMessage, ...(requestMessageId ? { clientMessageId: requestMessageId } : {}) }
          if (blockStatus.blockedBySecond) {
            io.to(`user:${message.sender}`).emit('message:new', event)
          } else {
            io.to(`conversation:${connection._id}`).emit('message:new', event)
            io.to(`user:${message.recipient}`).emit('message:new', event)
          }
          return callback({ ok: true, message: visibleMessage })
        } catch (error) {
          logError('socket.message_send_failed', error, { userId: String(socket.userId), connectionId, clientMessageId: requestMessageId })
          return callback({ ok: false, message: 'Could not send your message.' })
        }
      })

      socket.on('typing:update', async ({ connectionId, isTyping } = {}) => {
        if (!socketRateLimit(socket, 'typing', { windowMs: 10_000, max: 30 }).allowed) return
        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (connection && !(await usersAreBlocked(socket.userId, otherUserId(connection, socket.userId)))) {
            const event = { connectionId: String(connection._id), userId: String(socket.userId), isTyping: Boolean(isTyping) }
            socket.to(`conversation:${connection._id}`).emit('typing:update', event)
            io.to(`user:${otherUserId(connection, socket.userId)}`).emit('typing:update', event)
          }
        } catch {}
      })

      socket.on('typing:start', async ({ connectionId } = {}) => {
        if (!socketRateLimit(socket, 'typing', { windowMs: 10_000, max: 30 }).allowed) return
        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (connection && !(await usersAreBlocked(socket.userId, otherUserId(connection, socket.userId)))) {
            const event = { connectionId: String(connection._id), userId: String(socket.userId), isTyping: true }
            socket.to(`conversation:${connection._id}`).emit('typing:update', event)
            io.to(`user:${otherUserId(connection, socket.userId)}`).emit('typing:update', event)
          }
        } catch {}
      })

      socket.on('typing:stop', async ({ connectionId } = {}) => {
        if (!socketRateLimit(socket, 'typing', { windowMs: 10_000, max: 30 }).allowed) return
        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (connection && !(await usersAreBlocked(socket.userId, otherUserId(connection, socket.userId)))) {
            const event = { connectionId: String(connection._id), userId: String(socket.userId), isTyping: false }
            socket.to(`conversation:${connection._id}`).emit('typing:update', event)
            io.to(`user:${otherUserId(connection, socket.userId)}`).emit('typing:update', event)
          }
        } catch {}
      })

      socket.on('message:delivered', async ({ messageId } = {}) => {
        try {
          const pendingMessage = await Message.findOne({ _id: messageId, recipient: socket.userId, deliveredAt: null, type: { $ne: 'system' }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).select('_id sender')
          if (!pendingMessage) return
          const blockStatus = await getBlockStatus(socket.userId, pendingMessage.sender)
          if (blockStatus.blockedByFirst) return
          const message = await Message.findOneAndUpdate(
            { _id: pendingMessage._id, recipient: socket.userId, deliveredAt: null, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
            { deliveredAt: new Date() },
            { new: true },
          )
          if (message) {
            const reader = await User.findById(socket.userId).select('privacy.read')
            io.to(`user:${message.sender}`).emit('message:status', {
              messageId: String(message._id),
              deliveredAt: message.deliveredAt,
              readAt: reader?.privacy?.read === false ? null : message.readAt,
            })
          }
        } catch {}
      })

      socket.on('message:react', async ({ messageId, emoji } = {}, callback = () => {}) => {
        const rate = socketRateLimit(socket, 'reaction', { windowMs: 60_000, max: 80 })
        if (!rate.allowed) return callback({ ok: false, code: 'RATE_LIMITED', message: 'Too many reactions. Please wait a moment.' })
        if (typeof emoji !== 'string' || !/^[\p{Extended_Pictographic}\uFE0F\u200D]{1,12}$/u.test(emoji)) return callback({ ok: false, message: 'Choose a valid emoji.' })
        try {
          const message = await Message.findById(messageId)
          if (!message || (message.expiresAt && message.expiresAt <= new Date())) return callback({ ok: false, message: 'Message not found.' })
          if (message.deletedForEveryone) return callback({ ok: false, message: 'Deleted messages cannot receive reactions.' })
          const connection = await getAcceptedConnection(socket.userId, message.connectionRequest)
          if (!connection) return callback({ ok: false, message: 'You cannot react to this message.' })
          if (await usersAreBlocked(socket.userId, otherUserId(connection, socket.userId))) return callback({ ok: false, message: 'You cannot react to this message.' })
          const index = message.reactions.findIndex((reaction) => String(reaction.user) === String(socket.userId))
          if (index >= 0 && message.reactions[index].emoji === emoji) message.reactions.splice(index, 1)
          else if (index >= 0) message.reactions[index].emoji = emoji
          else message.reactions.push({ user: socket.userId, emoji })
          await message.save()
          const event = { connectionId: String(connection._id), messageId: String(message._id), reactions: message.reactions.map((reaction) => ({ userId: String(reaction.user), emoji: reaction.emoji })) }
          io.to(`conversation:${connection._id}`).emit('message:reaction-updated', event)
          io.to(`user:${message.recipient}`).emit('message:reaction-updated', event)
          io.to(`user:${message.sender}`).emit('message:reaction-updated', event)
          callback({ ok: true })
        } catch { callback({ ok: false, message: 'Could not update reaction.' }) }
      })

      socket.on('conversation:read', async ({ connectionId } = {}, callback = () => {}) => {
        try {
          const connection = await getAcceptedConnection(socket.userId, connectionId)
          if (!connection) return callback({ ok: false })
          if (await usersAreBlocked(socket.userId, otherUserId(connection, socket.userId))) return callback({ ok: false })
          const reader = await User.findById(socket.userId).select('privacy.read')
          const messages = await Message.find({ connectionRequest: connection._id, recipient: socket.userId, readAt: null, type: { $ne: 'system' }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).select('_id sender deliveredAt')
          if (!messages.length) return callback({ ok: true })
          const now = new Date()
          await Message.updateMany({ _id: { $in: messages.map((message) => message._id) } }, { $set: { deliveredAt: now, readAt: now } })
          if (reader?.privacy?.read !== false) {
            for (const message of messages) io.to(`user:${message.sender}`).emit('message:status', { messageId: String(message._id), deliveredAt: now, readAt: now })
          }
          return callback({ ok: true })
        } catch (error) {
          console.error('Mark conversation read failed:', error.message)
          return callback({ ok: false })
        }
      })

      socket.on('disconnect', () => {
        setTimeout(async () => {
          if (isOnline(socket.userId)) return
          for (const call of activeCalls.values()) {
            if (call.callerId === String(socket.userId) || call.recipientId === String(socket.userId)) finishCall(call, 'disconnected', String(socket.userId))
          }
          const lastSeen = new Date()
          await User.findByIdAndUpdate(socket.userId, { lastSeen }).catch(() => {})
          broadcastPresence(socket.userId, false)
        }, 3000)
      })
    })

    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Hushnest API listening on port ${PORT}`)
    })
  } catch (error) {
    logError('database.connection_failed', error)
    process.exit(1)
  }
}

startServer()
