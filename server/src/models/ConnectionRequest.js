import mongoose from 'mongoose'

const mutedBySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    until: { type: Date, default: null },
  },
  { _id: false },
)

const nicknameSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    nickname: { type: String, required: true, trim: true, maxlength: 40 },
  },
  { _id: false },
)

const connectionRequestSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
    mutedBy: { type: [mutedBySchema], default: [] },
    nicknames: { type: [nicknameSchema], default: [] },
    hiddenBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    archivedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    pinnedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    disappearAfterSeconds: { type: Number, enum: [0, 86400, 604800, 7776000], default: 0 },
  },
  { timestamps: true },
)

connectionRequestSchema.index({ sender: 1, recipient: 1 }, { unique: true })
connectionRequestSchema.index({ 'mutedBy.userId': 1 })
connectionRequestSchema.index({ hiddenBy: 1 })
connectionRequestSchema.index({ archivedBy: 1 })
connectionRequestSchema.index({ pinnedBy: 1 })

export default mongoose.model('ConnectionRequest', connectionRequestSchema)
