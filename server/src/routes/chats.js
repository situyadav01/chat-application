import { Router } from 'express'
import Message from '../models/Message.js'
import ConnectionRequest from '../models/ConnectionRequest.js'
import User from '../models/User.js'
import mongoose from 'mongoose'
import requireAuth from '../middleware/requireAuth.js'
import { getAcceptedConnection } from '../utils/connections.js'

const router = Router()
router.use(requireAuth)

router.patch('/:chatId/mute', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.chatId)) return res.status(400).json({ message: 'Invalid chat.' })
  const durations = { '8h': 8 * 60 * 60 * 1000, '1w': 7 * 24 * 60 * 60 * 1000, always: null }
  if (!Object.hasOwn(durations, req.body?.duration)) return res.status(400).json({ message: 'Choose 8 hours, 1 week, or always.' })

  try {
    const until = durations[req.body.duration] === null ? null : new Date(Date.now() + durations[req.body.duration])
    const userId = new mongoose.Types.ObjectId(req.userId)
    const updated = await ConnectionRequest.findOneAndUpdate(
      { _id: req.params.chatId, status: 'accepted', $or: [{ sender: userId }, { recipient: userId }] },
      [{
        $set: {
          mutedBy: {
            $concatArrays: [
              { $filter: { input: { $ifNull: ['$mutedBy', []] }, as: 'mute', cond: { $ne: ['$$mute.userId', userId] } } },
              [{ userId, until }],
            ],
          },
        },
      }],
      { new: true },
    ).select('mutedBy')
    if (!updated) return res.status(403).json({ message: 'You cannot change this chat.' })
    await User.updateOne({ _id: userId }, { $pull: { mutedConnections: updated._id } })
    const mute = updated.mutedBy.find((entry) => entry.userId.equals(userId))
    const result = { chatId: String(updated._id), muted: true, mutedUntil: mute?.until || null }
    req.app.get('io')?.to(`user:${req.userId}`).emit('chat:settings-updated', result)
    return res.json({ muted: true, mutedUntil: result.mutedUntil })
  } catch (error) {
    console.error('Mute chat failed:', error.message)
    return res.status(500).json({ message: 'Could not mute this chat.' })
  }
})

router.patch('/:chatId/unmute', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.chatId)) return res.status(400).json({ message: 'Invalid chat.' })

  try {
    const userId = new mongoose.Types.ObjectId(req.userId)
    const updated = await ConnectionRequest.findOneAndUpdate(
      { _id: req.params.chatId, status: 'accepted', $or: [{ sender: userId }, { recipient: userId }] },
      [{
        $set: {
          mutedBy: {
            $filter: { input: { $ifNull: ['$mutedBy', []] }, as: 'mute', cond: { $ne: ['$$mute.userId', userId] } },
          },
        },
      }],
      { new: true },
    ).select('_id')
    if (!updated) return res.status(403).json({ message: 'You cannot change this chat.' })
    await User.updateOne({ _id: userId }, { $pull: { mutedConnections: updated._id } })
    const result = { chatId: String(updated._id), muted: false, mutedUntil: null }
    req.app.get('io')?.to(`user:${req.userId}`).emit('chat:settings-updated', result)
    return res.json({ muted: false, mutedUntil: null })
  } catch (error) {
    console.error('Unmute chat failed:', error.message)
    return res.status(500).json({ message: 'Could not unmute this chat.' })
  }
})

router.get('/:chatId/shared', async (req, res) => {
  const type = req.query.type
  const requestedLimit = req.query.limit === undefined ? 20 : Number(req.query.limit)
  const limit = Math.min(requestedLimit, 50)
  if (!mongoose.isValidObjectId(req.params.chatId)) return res.status(400).json({ message: 'Invalid chat.' })
  if (!['media', 'links', 'docs'].includes(type)) return res.status(400).json({ message: 'Choose media, links, or docs.' })
  if (!Number.isInteger(limit) || limit < 1) return res.status(400).json({ message: 'Limit must be between 1 and 50.' })
  if (req.query.cursor && !mongoose.isValidObjectId(req.query.cursor)) return res.status(400).json({ message: 'Invalid cursor.' })
  try {
    const chat = await getAcceptedConnection(req.userId, req.params.chatId)
    if (!chat) return res.status(403).json({ message: 'You cannot access this chat.' })
    const sharedFilter = {
      connectionRequest: chat._id,
      deletedFor: { $ne: req.userId },
      deletedForEveryone: { $ne: true },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
      $and: [{ $or: [{ hiddenFromRecipient: { $ne: true } }, { sender: req.userId }] }],
    }
    const filter = { ...sharedFilter, $and: [...sharedFilter.$and] }
    if (req.query.cursor) {
      const cursorMessage = await Message.findOne({ _id: req.query.cursor, connectionRequest: chat._id }).select('createdAt')
      if (!cursorMessage) return res.status(400).json({ message: 'This cursor is no longer available. Reload shared items.' })
      filter.$and.push({
        $or: [
          { createdAt: { $lt: cursorMessage.createdAt } },
          { createdAt: cursorMessage.createdAt, _id: { $lt: cursorMessage._id } },
        ],
      })
    }
    if (type === 'media') filter.type = { $in: ['image', 'video'] }
    if (type === 'docs') filter.type = 'doc'
    if (type === 'links') filter['links.0'] = { $exists: true }
    const [rows, countRows] = await Promise.all([
      Message.find(filter).select('sender type attachment attachments links createdAt').sort({ createdAt: -1, _id: -1 }).limit(limit + 1),
      Message.aggregate([
        { $match: sharedFilter },
        {
          $group: {
            _id: null,
            media: { $sum: { $cond: [{ $in: ['$type', ['image', 'video']] }, { $max: [1, { $size: { $ifNull: ['$attachments', []] } }] }, 0] } },
            links: { $sum: { $size: { $ifNull: ['$links', []] } } },
            docs: { $sum: { $cond: [{ $eq: ['$type', 'doc'] }, { $max: [1, { $size: { $ifNull: ['$attachments', []] } }] }, 0] } },
          },
        },
        { $project: { _id: 0, media: 1, links: 1, docs: 1 } },
      ]),
    ])
    const hasMore = rows.length > limit
    const items = rows.slice(0, limit).map((message) => ({
      id: String(message._id),
      sender: String(message.sender),
      type: message.type,
      attachments: message.attachments?.length ? message.attachments : message.attachment?.url ? [{
        url: message.attachment.url,
        publicId: message.attachment.publicId,
        name: message.attachment.fileName,
        mime: message.attachment.mimeType,
        size: message.attachment.bytes,
      }] : [],
      links: message.links || [],
      createdAt: message.createdAt,
    }))
    const counts = countRows[0] || { media: 0, links: 0, docs: 0 }
    return res.json({ items, counts, nextCursor: hasMore ? String(rows[limit - 1]._id) : null })
  } catch (error) {
    console.error('Shared items request failed:', error.message)
    return res.status(500).json({ message: 'Could not load shared items.' })
  }
})

export default router
