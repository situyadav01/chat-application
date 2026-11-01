import mongoose from 'mongoose'

const mutedBySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    until: { type: Date, default: null },
  },
  { _id: false },
)

const connectionRequestSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
    mutedBy: { type: [mutedBySchema], default: [] },
    disappearAfterSeconds: { type: Number, enum: [0, 86400, 604800, 7776000], default: 0 },
  },
  { timestamps: true },
)

connectionRequestSchema.index({ sender: 1, recipient: 1 }, { unique: true })
connectionRequestSchema.index({ 'mutedBy.userId': 1 })

export default mongoose.model('ConnectionRequest', connectionRequestSchema)
