import AssetCleanup from '../models/AssetCleanup.js'
import { deleteAsset } from './cloudinary.js'

function resourceTypeFor(asset) {
  const mime = asset.mime || asset.mimeType || ''
  if (mime.startsWith('audio/') || asset.kind === 'audio' || mime.startsWith('video/') || asset.kind === 'video') return 'video'
  if (/^(application|text)\//.test(mime) || asset.kind === 'doc') return 'doc'
  return 'image'
}

export async function scheduleAssetCleanup(assets, nextAttemptAt = new Date()) {
  const uniqueAssets = new Map((assets || []).filter((asset) => asset.publicId).map((asset) => [asset.publicId, asset]))
  for (const [publicId, asset] of uniqueAssets) {
    try {
      await AssetCleanup.updateOne(
        { publicId },
        { $setOnInsert: { publicId, resourceType: resourceTypeFor(asset), nextAttemptAt, attempts: 0 } },
        { upsert: true },
      )
    } catch (error) {
      console.error('Could not schedule expired media cleanup:', error.message)
    }
  }
}

export async function scheduleExpiredAssets(message) {
  if (!message.expiresAt) return
  const assets = message.attachments?.length
    ? message.attachments
    : message.attachment?.publicId ? [message.attachment] : []
  await scheduleAssetCleanup(assets, message.expiresAt)
}

export async function processExpiredAssets() {
  const now = new Date()
  const dueJobs = await AssetCleanup.find({
    nextAttemptAt: { $lte: now },
    $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }],
  }).select('_id').limit(50)

  for (const candidate of dueJobs) {
    const job = await AssetCleanup.findOneAndUpdate(
      {
        _id: candidate._id,
        nextAttemptAt: { $lte: now },
        $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }],
      },
      { $set: { lockUntil: new Date(now.getTime() + 60_000) } },
      { new: true },
    )
    if (!job) continue
    try {
      await deleteAsset(job.publicId, job.resourceType)
      await AssetCleanup.deleteOne({ _id: job._id })
    } catch (error) {
      const attempts = job.attempts + 1
      const retryDelay = Math.min(60 * 60_000, 30_000 * (2 ** Math.min(attempts - 1, 7)))
      console.error(`Expired media cleanup failed for ${job.publicId}; retry ${attempts}:`, error.message)
      await AssetCleanup.updateOne(
        { _id: job._id },
        { $set: { attempts, nextAttemptAt: new Date(Date.now() + retryDelay), lockUntil: null } },
      )
    }
  }
}
