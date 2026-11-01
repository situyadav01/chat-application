import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import ConnectionRequest from '../src/models/ConnectionRequest.js'
import Message from '../src/models/Message.js'
import User from '../src/models/User.js'
import { extractLinks } from '../src/utils/links.js'

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env') })

const args = process.argv.slice(2)
if (args.some((arg) => arg !== '--apply')) {
  console.error('Usage: node scripts/migrateChatData.js [--apply]')
  process.exit(1)
}

const apply = args.includes('--apply')
const mediaTypes = new Set(['image', 'video', 'doc'])

function migratedAttachments(message) {
  if (message.attachments?.length || !message.attachment?.url) return message.attachments || []

  return [{
    url: message.attachment.url,
    publicId: message.attachment.publicId || '',
    name: message.attachment.fileName || '',
    mime: message.attachment.mimeType || '',
    size: message.attachment.bytes || 0,
    width: 0,
    height: 0,
    duration: 0,
  }]
}

function inferredType(message, attachments, links) {
  if (attachments.length) {
    if (mediaTypes.has(message.type)) return message.type
    if (message.attachment?.kind === 'image' || message.attachment?.kind === 'video') return message.attachment.kind
    const mime = attachments[0].mime || ''
    if (mime.startsWith('video/')) return 'video'
    if (mime.startsWith('image/')) return 'image'
    return 'doc'
  }
  if (links.length) return 'link'
  return message.type || 'text'
}

async function main() {
  if (!process.env.MONGODB_URI || process.env.MONGODB_URI.includes('<')) {
    throw new Error('Set MONGODB_URI in server/.env before running the migration.')
  }

  await mongoose.connect(process.env.MONGODB_URI)
  let muteAssociations = 0
  let messageDocuments = 0

  const users = await User.find({ mutedConnections: { $exists: true, $ne: [] } })
    .select('_id mutedConnections')
    .lean()

  for (const user of users) {
    for (const connectionId of user.mutedConnections || []) {
      const alreadyMigrated = await ConnectionRequest.exists({
        _id: connectionId,
        'mutedBy.userId': user._id,
      })
      if (alreadyMigrated) continue

      const connectionExists = await ConnectionRequest.exists({ _id: connectionId })
      if (!connectionExists) continue
      muteAssociations += 1

      if (apply) {
        await ConnectionRequest.updateOne(
          { _id: connectionId, 'mutedBy.userId': { $ne: user._id } },
          { $addToSet: { mutedBy: { userId: user._id, until: null } } },
        )
      }
    }
  }

  const cursor = Message.find({})
    .select('type content attachment attachments links')
    .lean()
    .cursor()

  for await (const message of cursor) {
    const attachments = migratedAttachments(message)
    const hasLegacyAttachment = Boolean(message.attachment?.url) && !message.attachments?.length
    const hasLinkCandidates = /https?:\/\/[^\s<>'"`]+/i.test(message.content || '')
    const needsLinkBackfill = !message.links?.length && hasLinkCandidates
    let links = message.links || []
    if (needsLinkBackfill && apply) links = await extractLinks(message.content)

    const hasLinksToClassify = links.length > 0 || (!apply && hasLinkCandidates)
    const shouldInferType = hasLegacyAttachment || (!message.type && (attachments.length || hasLinksToClassify)) ||
      (!attachments.length && hasLinksToClassify && !mediaTypes.has(message.type) && message.type !== 'system')
    const typeLinks = links.length ? links : hasLinksToClassify ? [{}] : links
    const type = shouldInferType ? inferredType(message, attachments, typeLinks) : message.type
    const shouldWrite = hasLegacyAttachment || (!message.attachments?.length && attachments.length > 0) ||
      (needsLinkBackfill && (!apply || links.length > 0)) || (type && type !== message.type)

    if (!shouldWrite) continue
    messageDocuments += 1

    if (apply) {
      const update = {}
      if (attachments.length) update.attachments = attachments
      if (links.length) update.links = links
      if (type) update.type = type
      await Message.updateOne({ _id: message._id }, { $set: update })
    }
  }

  const mode = apply ? 'APPLY' : 'DRY RUN'
  console.log(`${mode}: ${muteAssociations} chat mute entries and ${messageDocuments} message documents ${apply ? 'migrated' : 'would be migrated'}.`)
  if (!apply) console.log('No data was changed. Review this output, then request approval before rerunning with --apply.')
}

main()
  .catch((error) => {
    console.error('Chat data migration failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await mongoose.disconnect()
  })
