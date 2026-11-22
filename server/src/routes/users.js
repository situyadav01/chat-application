import { Router } from 'express'
import ConnectionRequest from '../models/ConnectionRequest.js'
import Message from '../models/Message.js'
import User from '../models/User.js'
import mongoose from 'mongoose'
import requireAuth from '../middleware/requireAuth.js'
import { getBlockStatus } from '../utils/connections.js'

const router = Router()
const idPattern = /^\d{6}$/

router.use(requireAuth)

router.get('/blocked', async (req, res) => {
  try {
    const user = await User.findById(req.userId)
      .select('blockedUsers')
      .populate('blockedUsers', 'name connectXId about avatarUrl')
    if (!user) return res.status(401).json({ message: 'Your session is no longer valid.' })
    return res.json({
      contacts: user.blockedUsers.map((contact) => ({
        id: String(contact._id),
        name: contact.name,
        connectXId: contact.connectXId,
        about: contact.about || '',
        avatarUrl: contact.avatarUrl || '',
      })),
    })
  } catch (error) {
    console.error('Blocked contacts failed:', error.message)
    return res.status(500).json({ message: 'Could not load blocked contacts.' })
  }
})

router.post('/:userId/block', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId) || String(req.params.userId) === String(req.userId)) return res.status(400).json({ message: 'Choose another user.' })
  try {
    const target = await User.exists({ _id: req.params.userId })
    if (!target) return res.status(404).json({ message: 'User not found.' })
    await User.updateOne({ _id: req.userId }, { $addToSet: { blockedUsers: req.params.userId } })
    const connection = await ConnectionRequest.findOne({
      status: 'accepted',
      $or: [
        { sender: req.userId, recipient: req.params.userId },
        { sender: req.params.userId, recipient: req.userId },
      ],
    }).select('_id')
    const io = req.app.get('io')
    const chatId = connection ? String(connection._id) : null
    req.app.get('endCallsForConnection')?.(chatId)
    io?.to(`user:${req.userId}`).emit('block:updated', { targetUserId: req.params.userId, chatId, blockedByMe: true })
    io?.to(`user:${req.userId}`).emit('presence:refresh')
    io?.to(`user:${req.params.userId}`).emit('presence:refresh')
    return res.json({ blocked: true })
  } catch (error) {
    console.error('Block user failed:', error.message)
    return res.status(500).json({ message: 'Could not block this contact.' })
  }
})

router.post('/:userId/unblock', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ message: 'Invalid user.' })
  try {
    await User.updateOne({ _id: req.userId }, { $pull: { blockedUsers: req.params.userId } })
    const connection = await ConnectionRequest.findOne({
      status: 'accepted',
      $or: [
        { sender: req.userId, recipient: req.params.userId },
        { sender: req.params.userId, recipient: req.userId },
      ],
    }).select('_id')
    const io = req.app.get('io')
    const chatId = connection ? String(connection._id) : null
    io?.to(`user:${req.userId}`).emit('block:updated', { targetUserId: req.params.userId, chatId, blockedByMe: false })
    io?.to(`user:${req.userId}`).emit('presence:refresh')
    io?.to(`user:${req.params.userId}`).emit('presence:refresh')
    return res.json({ blocked: false })
  } catch (error) {
    console.error('Unblock user failed:', error.message)
    return res.status(500).json({ message: 'Could not unblock this contact.' })
  }
})

router.patch('/connections/:connectionId/disappearing', async (req, res) => {
  const seconds = req.body?.seconds
  if (!mongoose.isValidObjectId(req.params.connectionId) || !Number.isInteger(seconds) || ![0, 86400, 604800, 7776000].includes(seconds)) {
    return res.status(400).json({ message: 'Choose a valid disappearing-message duration.' })
  }
  try {
    const filter = { _id: req.params.connectionId, status: 'accepted', $or: [{ sender: req.userId }, { recipient: req.userId }] }
    const current = await ConnectionRequest.findOne(filter).select('disappearAfterSeconds')
    if (!current) return res.status(403).json({ message: 'You cannot change this chat.' })
    if ((current.disappearAfterSeconds || 0) === seconds) return res.json({ disappearAfterSeconds: seconds })
    const connection = await ConnectionRequest.findOneAndUpdate(
      filter,
      { disappearAfterSeconds: seconds },
      { new: true },
    ).select('sender recipient disappearAfterSeconds')
    if (!connection) return res.status(403).json({ message: 'You cannot change this chat.' })

    const previous = current.disappearAfterSeconds || 0
    const duration = seconds === 86400 ? '24 hours' : seconds === 604800 ? '7 days' : seconds === 7776000 ? '90 days' : ''
    const action = seconds === 0
      ? 'turned off disappearing messages.'
      : previous !== 0 && previous !== seconds
        ? `changed disappearing messages to ${duration}. New messages in this chat will disappear.`
        : `turned on disappearing messages. New messages in this chat will disappear after ${duration}.`
    const recipient = connection.sender.equals(req.userId) ? connection.recipient : connection.sender
    const systemMessage = await Message.create({
      connectionRequest: connection._id,
      sender: req.userId,
      recipient,
      content: action,
      type: 'system',
      deliveredAt: new Date(),
      readAt: new Date(),
    })
    const publicMessage = {
      id: String(systemMessage._id),
      sender: String(systemMessage.sender),
      content: systemMessage.content,
      type: systemMessage.type,
      createdAt: systemMessage.createdAt,
      expiresAt: null,
    }
    const io = req.app.get('io')
    const event = { connectionId: String(connection._id), message: publicMessage }
    const settings = { chatId: String(connection._id), disappearAfterSeconds: connection.disappearAfterSeconds }
    io?.to(`conversation:${connection._id}`)
      .to(`user:${connection.sender}`)
      .to(`user:${connection.recipient}`)
      .emit('chat:settings-updated', settings)
    io?.to(`conversation:${connection._id}`)
      .to(`user:${connection.sender}`)
      .to(`user:${connection.recipient}`)
      .emit('message:new', event)
    return res.json({ disappearAfterSeconds: connection.disappearAfterSeconds })
  } catch (error) {
    console.error('Disappearing-message setting update failed:', error.message)
    return res.status(500).json({ message: 'Could not update disappearing messages.' })
  }
})

router.get('/by-id/:connectXId', async (req, res) => {
  const { connectXId } = req.params
  if (!idPattern.test(connectXId)) {
    return res.status(400).json({ message: 'Enter a six-digit Hushnest ID.' })
  }

  try {
    const user = await User.findOne({ connectXId }).select('name connectXId about avatarUrl theme createdAt')
    if (!user) return res.status(404).json({ message: 'No user was found with that ID.' })
    if (user._id.equals(req.userId)) return res.status(400).json({ message: 'That is your Hushnest ID.' })
    const blockStatus = await getBlockStatus(req.userId, user._id)

    return res.json({ user: { name: user.name, connectXId: user.connectXId, about: user.about || '', avatarUrl: blockStatus.blockedBySecond ? '' : user.avatarUrl || '', theme: user.theme || 'nebula', createdAt: user.createdAt } })
  } catch (error) {
    console.error('User search failed:', error.message)
    return res.status(500).json({ message: 'Could not search for that user. Please try again.' })
  }
})

router.post('/connection-requests', async (req, res) => {
  const connectXId = req.body.connectXId?.trim()
  if (!idPattern.test(connectXId || '')) {
    return res.status(400).json({ message: 'Enter a six-digit Hushnest ID.' })
  }

  try {
    const recipient = await User.findOne({ connectXId }).select('_id name connectXId privacy.req')
    if (!recipient) return res.status(404).json({ message: 'No user was found with that ID.' })
    if (recipient._id.equals(req.userId)) {
      return res.status(400).json({ message: 'You cannot send a request to yourself.' })
    }
    if (recipient.privacy?.req === false) {
      return res.status(403).json({ message: 'This person is not accepting friend requests.' })
    }
    const blockStatus = await getBlockStatus(req.userId, recipient._id)
    if (blockStatus.blockedByFirst || blockStatus.blockedBySecond) {
      return res.status(404).json({ message: 'No user was found with that ID.' })
    }

    const requestExists = await ConnectionRequest.exists({
      $or: [
        { sender: req.userId, recipient: recipient._id },
        { sender: recipient._id, recipient: req.userId },
      ],
    })
    if (requestExists) {
      return res.status(409).json({ message: 'A connection request already exists for this user.' })
    }

    await ConnectionRequest.create({ sender: req.userId, recipient: recipient._id })
    req.app.get('io')?.to(`user:${recipient._id}`).emit('connection:request', {
      senderName: (await User.findById(req.userId).select('name'))?.name || 'Someone',
    })
    return res.status(201).json({ message: `Request sent to ${recipient.name}.` })
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A connection request already exists for this user.' })
    }
    console.error('Connection request failed:', error.message)
    return res.status(500).json({ message: 'Could not send the request. Please try again.' })
  }
})

router.get('/connection-requests/incoming', async (req, res) => {
  try {
    const requests = await ConnectionRequest.find({ recipient: req.userId, status: 'pending' })
      .populate('sender', 'name connectXId')
      .sort({ createdAt: -1 })
    return res.json({ requests: requests.map((request) => ({ id: request._id, user: request.sender })) })
  } catch (error) {
    console.error('Incoming requests failed:', error.message)
    return res.status(500).json({ message: 'Could not load connection requests.' })
  }
})

router.get('/connection-requests/outgoing', async (req, res) => {
  try {
    const requests = await ConnectionRequest.find({ sender: req.userId, status: 'pending' })
      .populate('recipient', 'name connectXId')
      .sort({ createdAt: -1 })
    return res.json({ requests: requests.map((request) => ({ id: request._id, user: request.recipient, createdAt: request.createdAt })) })
  } catch (error) {
    console.error('Outgoing requests failed:', error.message)
    return res.status(500).json({ message: 'Could not load outgoing requests.' })
  }
})

router.patch('/connection-requests/:requestId/accept', async (req, res) => {
  try {
    const request = await ConnectionRequest.findOneAndUpdate(
      { _id: req.params.requestId, recipient: req.userId, status: 'pending' },
      { status: 'accepted' },
      { new: true },
    )
    if (!request) return res.status(404).json({ message: 'Connection request was not found.' })
    const peer = await User.findById(request.recipient).select('name')
    const io = req.app.get('io')
    io?.to(`user:${request.sender}`).emit('connection:accepted', {
      connectionId: String(request._id),
      peerName: peer?.name || 'Your connection',
    })
    io?.to(`user:${request.sender}`).emit('presence:refresh')
    io?.to(`user:${request.recipient}`).emit('presence:refresh')
    return res.json({ message: 'Connection accepted.' })
  } catch (error) {
    console.error('Accept connection failed:', error.message)
    return res.status(400).json({ message: 'Could not accept that connection.' })
  }
})

router.patch('/connection-requests/:requestId/decline', async (req, res) => {
  try {
    const request = await ConnectionRequest.findOneAndUpdate(
      { _id: req.params.requestId, recipient: req.userId, status: 'pending' },
      { status: 'declined' },
      { new: true },
    )
    if (!request) return res.status(404).json({ message: 'Connection request was not found.' })
    return res.json({ message: 'Connection request declined.' })
  } catch (error) {
    console.error('Decline connection failed:', error.message)
    return res.status(400).json({ message: 'Could not decline that connection.' })
  }
})

router.delete('/connection-requests/:requestId', async (req, res) => {
  try {
    const request = await ConnectionRequest.findOneAndDelete({ _id: req.params.requestId, sender: req.userId, status: 'pending' })
    if (!request) return res.status(404).json({ message: 'Pending request was not found.' })
    return res.json({ message: 'Connection request cancelled.' })
  } catch (error) {
    console.error('Cancel connection failed:', error.message)
    return res.status(400).json({ message: 'Could not cancel that request.' })
  }
})

router.patch('/connections/:connectionId/nickname', async (req, res) => {
  const rawNickname = req.body?.nickname
  if (!mongoose.isValidObjectId(req.params.connectionId) || typeof rawNickname !== 'string') {
    return res.status(400).json({ message: 'Enter a valid contact name.' })
  }
  const nickname = rawNickname.trim()
  if (nickname.length > 40 || /[\u0000-\u001f\u007f]/u.test(nickname)) {
    return res.status(400).json({ message: 'Contact names must be 40 characters or fewer and cannot contain control characters.' })
  }

  try {
    const connection = await ConnectionRequest.findOne({
      _id: req.params.connectionId,
      status: 'accepted',
      $or: [{ sender: req.userId }, { recipient: req.userId }],
    }).select('nicknames')
    if (!connection) return res.status(404).json({ message: 'Accepted chat not found.' })

    const nicknameIndex = connection.nicknames.findIndex((entry) => entry.userId.equals(req.userId))
    if (!nickname) {
      if (nicknameIndex !== -1) connection.nicknames.splice(nicknameIndex, 1)
    } else if (nicknameIndex === -1) {
      connection.nicknames.push({ userId: req.userId, nickname })
    } else {
      connection.nicknames[nicknameIndex].nickname = nickname
    }
    await connection.save()

    const savedNickname = nickname || null
    req.app.get('io')?.to(`user:${req.userId}`).emit('chat:nickname-updated', {
      chatId: String(connection._id),
      nickname: savedNickname,
    })
    return res.json({ nickname: savedNickname })
  } catch (error) {
    console.error('Contact nickname update failed:', error.message)
    return res.status(500).json({ message: 'Could not save this contact name.' })
  }
})

router.delete('/connections/:connectionId/chat', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.connectionId)) return res.status(400).json({ message: 'Invalid chat.' })
  try {
    const connection = await ConnectionRequest.findOne({
      _id: req.params.connectionId,
      status: 'accepted',
      $or: [{ sender: req.userId }, { recipient: req.userId }],
    }).select('_id')
    if (!connection) return res.status(404).json({ message: 'Chat not found.' })
    await Promise.all([
      Message.updateMany({ connectionRequest: connection._id }, { $addToSet: { deletedFor: req.userId } }),
      ConnectionRequest.updateOne({ _id: connection._id }, { $addToSet: { hiddenBy: req.userId } }),
    ])
    req.app.get('io')?.to(`user:${req.userId}`).emit('chat:deleted-for-me', { chatId: String(connection._id) })
    return res.json({ chatId: String(connection._id) })
  } catch (error) {
    console.error('Chat delete failed:', error.message)
    return res.status(500).json({ message: 'Could not delete this chat. Try again.' })
  }
})

router.patch('/connections/:connectionId/pin', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.connectionId)) return res.status(400).json({ message: 'Invalid chat.' })
  try {
    const connection = await ConnectionRequest.findOne({ _id: req.params.connectionId, status: 'accepted', $or: [{ sender: req.userId }, { recipient: req.userId }] }).select('pinnedBy')
    if (!connection) return res.status(404).json({ message: 'Chat not found.' })
    const pinned = connection.pinnedBy.some((id) => id.equals(req.userId))
    await ConnectionRequest.updateOne({ _id: connection._id }, pinned ? { $pull: { pinnedBy: req.userId } } : { $addToSet: { pinnedBy: req.userId } })
    return res.json({ pinned: !pinned })
  } catch (error) {
    console.error('Chat pin failed:', error.message)
    return res.status(500).json({ message: 'Could not update this chat. Try again.' })
  }
})

router.patch('/connections/:connectionId/archive', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.connectionId)) return res.status(400).json({ message: 'Invalid chat.' })
  try {
    const connection = await ConnectionRequest.findOne({ _id: req.params.connectionId, status: 'accepted', $or: [{ sender: req.userId }, { recipient: req.userId }] }).select('_id')
    if (!connection) return res.status(404).json({ message: 'Chat not found.' })
    await ConnectionRequest.updateOne({ _id: connection._id }, { $addToSet: { archivedBy: req.userId } })
    return res.json({ archived: true })
  } catch (error) {
    console.error('Chat archive failed:', error.message)
    return res.status(500).json({ message: 'Could not archive this chat. Try again.' })
  }
})

router.get('/connections', async (req, res) => {
  try {
    const currentUser = await User.findById(req.userId).select('mutedConnections blockedUsers privacy')
    const requests = await ConnectionRequest.find({
      status: 'accepted',
      hiddenBy: { $ne: req.userId },
      archivedBy: { $ne: req.userId },
      $or: [{ sender: req.userId }, { recipient: req.userId }],
    }).populate('sender recipient', 'name connectXId about avatarUrl theme createdAt lastSeen blockedUsers privacy')

    const connectionIds = requests.map((request) => request._id)
    const messages = await Message.find({
      connectionRequest: { $in: connectionIds },
      deletedFor: { $ne: req.userId },
      $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }],
      $or: [{ hiddenFromRecipient: { $ne: true } }, { sender: req.userId }],
    }).sort({ createdAt: -1, _id: -1 })
    const latestByConnection = new Map()
    const unreadByConnection = new Map()
    const now = Date.now()
    for (const message of messages) {
      const id = String(message.connectionRequest)
      if (!latestByConnection.has(id)) latestByConnection.set(id, message)
      if (message.type !== 'system' && message.recipient.equals(req.userId) && !message.readAt && !message.deletedForEveryone) unreadByConnection.set(id, (unreadByConnection.get(id) || 0) + 1)
    }
    const connections = requests.map((request) => {
      const id = String(request._id)
      const latest = latestByConnection.get(id)
      const peer = request.sender._id.equals(req.userId) ? request.recipient : request.sender
      const peerBlockedMe = (peer.blockedUsers || []).some((blockedUserId) => blockedUserId.equals(req.userId))
      const publicPeer = peer.toObject()
      publicPeer.nickname = request.nicknames.find((entry) => entry.userId.equals(req.userId))?.nickname || null
      delete publicPeer.blockedUsers
      delete publicPeer.privacy
      if (peerBlockedMe) {
        publicPeer.avatarUrl = ''
        publicPeer.lastSeen = null
      }
      if (peer.privacy?.seen === false || currentUser?.privacy?.seen === false) publicPeer.lastSeen = null
      const mute = (request.mutedBy || []).find((entry) => entry.userId.equals(req.userId) && (entry.until == null || new Date(entry.until).getTime() > now))
      const legacyMuted = currentUser?.mutedConnections.some((connectionId) => connectionId.equals(request._id)) || false
      const blockedByMe = currentUser?.blockedUsers.some((blockedUserId) => blockedUserId.equals(peer._id)) || false
      return {
        id: request._id,
        user: publicPeer,
        muted: Boolean(mute) || legacyMuted,
        mutedUntil: mute?.until || null,
        blocked: blockedByMe,
        blockedByMe,
        pinned: request.pinnedBy.some((id) => id.equals(req.userId)),
        disappearAfterSeconds: request.disappearAfterSeconds || 0,
        lastMessage: latest ? {
          content: latest.deletedForEveryone ? 'This message was deleted' : latest.content,
          createdAt: latest.createdAt,
          sender: latest.sender,
          type: latest.type,
          systemEvent: latest.systemEvent,
          deletedForEveryone: latest.deletedForEveryone,
        } : null,
        unreadCount: unreadByConnection.get(id) || 0,
      }
    }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || new Date(b.lastMessage?.createdAt || 0) - new Date(a.lastMessage?.createdAt || 0))
    return res.json({ connections })
  } catch (error) {
    console.error('Connections failed:', error.message)
    return res.status(500).json({ message: 'Could not load connections.' })
  }
})

export default router
