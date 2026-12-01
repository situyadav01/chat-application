import { Router } from 'express'
import multer from 'multer'
import Message from '../models/Message.js'
import ConnectionRequest from '../models/ConnectionRequest.js'
import mongoose from 'mongoose'
import requireAuth from '../middleware/requireAuth.js'
import { getAcceptedConnection, getBlockStatus, otherUserId } from '../utils/connections.js'
import { deleteAsset, uploadBuffer } from '../utils/cloudinary.js'
import { scheduleAssetCleanup, scheduleExpiredAssets } from '../utils/assetCleanup.js'
import { extractLinks } from '../utils/links.js'
import User from '../models/User.js'
import { httpRateLimit } from '../middleware/rateLimit.js'

const router = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } })

function imageDeliveryUrl(url) {
  // Preserve the original in Cloudinary but serve a phone-friendly chat rendition.
  return typeof url === 'string' ? url.replace('/upload/', '/upload/f_auto,q_auto,w_1600,c_limit/') : url
}

function publicMessage(message) {
  return {
    id: String(message._id), sender: String(message.sender), content: message.content, type: message.type,
    attachment: message.attachment?.url ? message.attachment : null, attachments: message.attachments || [], links: message.links || [],
    reactions: (message.reactions || []).map((reaction) => ({ user: String(reaction.user), emoji: reaction.emoji })),
    createdAt: message.createdAt, editedAt: message.editedAt, expiresAt: message.expiresAt, deliveredAt: message.deliveredAt, readAt: message.readAt,
  }
}

router.use(requireAuth)

const uploadRateLimit = httpRateLimit({ name: 'media-upload', windowMs: 60_000, max: 12, key: (req) => req.userId, message: 'Too many uploads. Please wait a minute and try again.' })

router.get('/:connectionId', async (req, res) => {
  try {
    const requestedLimit = req.query.limit === undefined ? 50 : Number(req.query.limit)
    const limit = Math.min(requestedLimit, 100)
    const before = req.query.before
    if (!Number.isInteger(limit) || limit < 1) return res.status(400).json({ message: 'Limit must be between 1 and 100.' })
    if (before && !mongoose.isValidObjectId(before)) return res.status(400).json({ message: 'Invalid message cursor.' })
    const connection = await getAcceptedConnection(req.userId, req.params.connectionId)
    if (!connection) return res.status(403).json({ message: 'You cannot access this conversation.' })
    const peerId = otherUserId(connection, req.userId)
    const peer = await User.findById(peerId).select('privacy.read')
    const hideReadReceipts = peer?.privacy?.read === false

    const filter = {
      connectionRequest: connection._id,
      deletedFor: { $ne: req.userId },
      $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }],
      $or: [{ hiddenFromRecipient: { $ne: true } }, { sender: req.userId }],
    }
    if (before) {
      const cursor = await Message.findOne({ _id: before, connectionRequest: connection._id }).select('createdAt')
      if (!cursor) return res.status(400).json({ message: 'This message cursor is no longer available. Reload the conversation.' })
      filter.$and.push({ $or: [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }] })
    }
    const rows = await Message.find(filter)
      .select('sender content type systemEvent attachment attachments links replyTo reactions deletedForEveryone deletedAt deletedBy editedAt createdAt expiresAt deliveredAt readAt')
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
    const hasMore = rows.length > limit
    const messages = rows.slice(0, limit)

    return res.json({ deleteForEveryoneWindowMs: Number(process.env.DELETE_FOR_EVERYONE_WINDOW_MS) || 60 * 60 * 1000, nextCursor: hasMore ? String(messages[messages.length - 1]._id) : null, messages: messages.map((message) => ({
      id: message._id,
      sender: message.sender,
      content: message.content,
      type: message.type,
      systemEvent: message.systemEvent,
      attachment: message.attachment?.url ? message.attachment : null,
      attachments: message.attachments || [],
      links: message.links || [],
      replyTo: message.replyTo?.messageId ? { messageId: String(message.replyTo.messageId), senderId: String(message.replyTo.senderId), snippet: message.replyTo.snippet, type: message.replyTo.type } : null,
      reactions: message.reactions.map((reaction) => ({ user: String(reaction.user), emoji: reaction.emoji })),
      deletedForEveryone: message.deletedForEveryone,
      deletedAt: message.deletedAt,
      editedAt: message.editedAt,
      createdAt: message.createdAt,
      expiresAt: message.expiresAt,
      deliveredAt: message.deliveredAt,
      readAt: hideReadReceipts && message.sender.equals(req.userId) ? null : message.readAt,
    })).reverse() })
  } catch (error) {
    console.error('Message history failed:', error.message)
    return res.status(400).json({ message: 'Could not load this conversation.' })
  }
})

router.patch('/:messageId', async (req, res) => {
  const { messageId } = req.params
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : ''
  if (!mongoose.isValidObjectId(messageId)) return res.status(400).json({ message: 'Invalid message.' })
  if (!content || content.length > 1000) return res.status(400).json({ message: 'An edited message must be between 1 and 1000 characters.' })
  try {
    const message = await Message.findOne({ _id: messageId, sender: req.userId, type: 'text', deletedForEveryone: { $ne: true }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] })
    if (!message) return res.status(404).json({ message: 'Only your active text messages can be edited.' })
    const connection = await getAcceptedConnection(req.userId, message.connectionRequest)
    if (!connection) return res.status(403).json({ message: 'You cannot edit this message.' })
    const links = await extractLinks(content)
    message.content = content
    message.links = links
    message.editedAt = new Date()
    await message.save()
    const event = { chatId: String(connection._id), messageId: String(message._id), content: message.content, links: message.links, editedAt: message.editedAt }
    req.app.get('io')?.to(`conversation:${connection._id}`).emit('message:edited', event)
    req.app.get('io')?.to(`user:${connection.sender}`).emit('message:edited', event)
    req.app.get('io')?.to(`user:${connection.recipient}`).emit('message:edited', event)
    return res.json({ message: publicMessage(message) })
  } catch (error) {
    console.error('Message edit failed:', error.message)
    return res.status(500).json({ message: 'Could not edit this message. Try again.' })
  }
})

router.delete('/:messageId', async (req, res) => {
  const { messageId } = req.params
  const { scope } = req.query
  if (!mongoose.isValidObjectId(messageId)) return res.status(400).json({ message: 'Invalid message.', code: 'INVALID_MESSAGE' })
  if (!['me', 'everyone'].includes(scope)) return res.status(400).json({ message: 'Choose "me" or "everyone".', code: 'INVALID_SCOPE' })
  try {
    const message = await Message.findOne({
      _id: messageId,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    }).select('connectionRequest sender deletedFor deletedForEveryone createdAt attachment attachments')
    if (!message) return res.status(404).json({ message: 'Message not found.' })
    const connection = await getAcceptedConnection(req.userId, message.connectionRequest)
    if (!connection) return res.status(403).json({ message: 'You cannot access this message.' })

    if (scope === 'me') {
      await Message.updateOne(
        { _id: message._id, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
        { $addToSet: { deletedFor: req.userId } },
      )
      req.app.get('io')?.to(`user:${req.userId}`).emit('message:deleted-for-me', { chatId: String(connection._id), messageId: String(message._id) })
      return res.json({ messageId: String(message._id), scope: 'me' })
    }

    const windowMs = Number(process.env.DELETE_FOR_EVERYONE_WINDOW_MS) || 60 * 60 * 1000
    const cutoff = new Date(Date.now() - windowMs)
    if (!message.sender.equals(req.userId)) return res.status(403).json({ message: 'Only the sender can delete this for everyone.', code: 'NOT_SENDER' })
    if (message.deletedForEveryone) return res.json({ messageId: String(message._id), scope: 'everyone', deletedForEveryone: true })
    if (message.createdAt < cutoff || message.createdAt > new Date()) return res.status(403).json({ message: 'The delete-for-everyone time limit has expired.', code: 'WINDOW_EXPIRED' })

    const assets = [...(message.attachments || []), ...(message.attachment?.publicId ? [message.attachment] : [])]
    const updated = await Message.findOneAndUpdate(
      { _id: message._id, sender: req.userId, deletedForEveryone: { $ne: true }, createdAt: { $gte: cutoff, $lte: new Date() }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
      { $set: { content: '', attachments: [], links: [], reactions: [], deletedForEveryone: true, deletedAt: new Date(), deletedBy: req.userId, attachment: { url: '', publicId: '', kind: null, fileName: '', mimeType: '', bytes: 0 } } },
      { new: true },
    )
    if (!updated) return res.status(403).json({ message: 'This message can no longer be deleted for everyone.', code: 'ALREADY_DELETED' })
    req.app.get('io')?.to(`conversation:${connection._id}`).emit('message:deleted', { chatId: String(connection._id), messageId: String(message._id), deletedForEveryone: true, deletedBy: String(req.userId) })
    req.app.get('io')?.to(`user:${connection.sender}`).emit('message:deleted', { chatId: String(connection._id), messageId: String(message._id), deletedForEveryone: true, deletedBy: String(req.userId) })
    req.app.get('io')?.to(`user:${connection.recipient}`).emit('message:deleted', { chatId: String(connection._id), messageId: String(message._id), deletedForEveryone: true, deletedBy: String(req.userId) })
    const uniqueAssets = [...new Map(assets.filter((asset) => asset.publicId).map((asset) => [asset.publicId, asset])).values()]
    void Promise.all(uniqueAssets.map(async (asset) => {
      try {
        const mime = asset.mime || asset.mimeType || ''
        const resourceType = asset.kind === 'audio' || mime.startsWith('audio/') || asset.kind === 'video' || mime.startsWith('video/')
          ? 'video'
          : asset.kind === 'doc' || /^(application|text)\//.test(asset.mime || asset.mimeType || '')
            ? 'doc'
            : 'image'
        await deleteAsset(asset.publicId, resourceType)
      } catch (error) {
        console.error(`Cloudinary cleanup failed for ${asset.publicId}:`, error.message)
        await scheduleAssetCleanup([asset])
      }
    })).catch((error) => console.error('Deleted-message media cleanup failed:', error.message))
    return res.json({ messageId: String(message._id), scope: 'everyone', deletedForEveryone: true })
  } catch (error) {
    console.error('Message delete failed:', error.message)
    return res.status(500).json({ message: 'Could not delete this message. Try again.' })
  }
})

router.post('/:connectionId/attachments', uploadRateLimit, upload.single('file'), async (req, res) => {
  const text = typeof req.body.content === 'string' ? req.body.content.trim() : ''
  const clientMessageId = typeof req.body.clientMessageId === 'string' && /^local-[a-z0-9-]{1,90}$/.test(req.body.clientMessageId)
    ? req.body.clientMessageId
    : undefined
  if (!req.file) return res.status(400).json({ message: 'Choose media or record a voice message first.' })
  const image = /^image\//.test(req.file.mimetype)
  const video = /^video\//.test(req.file.mimetype)
  const audio = /^audio\/(webm|ogg|mp4|mpeg|wav|aac|x-m4a)(;|$)/i.test(req.file.mimetype)
  const document = /^(application\/(pdf|zip|x-zip-compressed|msword|vnd\.(openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|ms-excel|ms-powerpoint))|text\/plain)$/.test(req.file.mimetype)
  if (!image && !video && !audio && !document) return res.status(400).json({ message: 'Use an image, short video, supported voice recording, PDF, Office file, ZIP, or text document.' })
  if (audio && req.file.size > 10 * 1024 * 1024) return res.status(413).json({ message: 'Voice messages must be 10 MB or smaller.' })
  if (text.length > 1000) return res.status(400).json({ message: 'Caption must be 1 to 1000 characters.' })
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) return res.status(503).json({ message: 'Media uploads are not configured yet.' })
  let stage = 'connection'
  try {
    const connection = await getAcceptedConnection(req.userId, req.params.connectionId)
    if (!connection) return res.status(403).json({ message: 'You cannot send media in this conversation.' })
    const recipient = otherUserId(connection, req.userId)
    await ConnectionRequest.updateOne({ _id: connection._id }, { $pull: { hiddenBy: { $in: [req.userId, recipient] }, archivedBy: { $in: [req.userId, recipient] } } })
    const blockStatus = await getBlockStatus(req.userId, recipient)
    if (blockStatus.blockedByFirst) return res.status(403).json({ message: 'You cannot send media in this conversation.', code: 'BLOCKED_BY_YOU' })
    if (clientMessageId) {
      const existing = await Message.findOne({ sender: req.userId, clientMessageId })
      if (existing) return res.json({ message: publicMessage(existing), duplicate: true })
    }
    const kind = audio ? 'audio' : video ? 'video' : image ? 'image' : 'doc'
    stage = 'upload'
    const media = await uploadBuffer(req.file.buffer, { resource_type: kind === 'doc' ? 'raw' : kind === 'audio' ? 'video' : kind, folder: 'connectx/messages' })
    stage = 'save'
    const links = await extractLinks(text)
    const attachment = { url: image ? imageDeliveryUrl(media.secure_url) : media.secure_url, publicId: media.public_id, name: req.file.originalname.slice(0, 120), mime: req.file.mimetype, size: req.file.size, width: media.width || 0, height: media.height || 0, duration: media.duration || 0 }
    const message = await Message.create({
      connectionRequest: connection._id, sender: req.userId, recipient, content: text,
      type: kind, attachments: [attachment], links, clientMessageId,
      hiddenFromRecipient: blockStatus.blockedBySecond,
      expiresAt: connection.disappearAfterSeconds ? new Date(Date.now() + connection.disappearAfterSeconds * 1000) : null,
      attachment: { url: attachment.url, publicId: attachment.publicId, kind: kind === 'doc' ? 'image' : kind, fileName: attachment.name, mimeType: attachment.mime, bytes: attachment.size },
    })
    await scheduleExpiredAssets(message)
    const visibleMessage = publicMessage(message)
    const event = { connectionId: String(connection._id), message: visibleMessage, ...(clientMessageId ? { clientMessageId } : {}) }
    if (blockStatus.blockedBySecond) {
      req.app.get('io')?.to(`user:${message.sender}`).emit('message:new', event)
    } else {
      req.app.get('io')?.to(`conversation:${connection._id}`).emit('message:new', event)
      req.app.get('io')?.to(`user:${message.recipient}`).emit('message:new', event)
    }
    return res.status(201).json({ message: visibleMessage })
  } catch (error) {
    console.error('Media upload failed:', error.message)
    if (stage === 'upload') return res.status(502).json({ message: 'Cloudinary could not process this file. Try a supported image, short video, or voice recording.' })
    if (stage === 'save') return res.status(500).json({ message: 'Media uploaded but could not be saved to the chat. Restart the backend and try again.' })
    return res.status(500).json({ message: 'Could not prepare this conversation for upload.' })
  }
})

router.use((error, _req, res, next) => {
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Media must be 25 MB or smaller.' })
  return next(error)
})

export default router
