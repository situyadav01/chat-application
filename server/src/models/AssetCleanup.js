import mongoose from 'mongoose'

const assetCleanupSchema = new mongoose.Schema(
  {
    publicId: { type: String, required: true, unique: true },
    resourceType: { type: String, enum: ['image', 'video', 'doc'], required: true },
    nextAttemptAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
  },
  { timestamps: true },
)

assetCleanupSchema.index({ nextAttemptAt: 1, lockUntil: 1 })

export default mongoose.model('AssetCleanup', assetCleanupSchema)
