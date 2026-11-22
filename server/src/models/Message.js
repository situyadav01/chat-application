import mongoose from 'mongoose'

const messageSchema = new mongoose.Schema(
  {
    connectionRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ConnectionRequest', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    clientMessageId: { type: String, maxlength: 96 },
    content: { type: String, default: '', trim: true, maxlength: 1000 },
    type: { type: String, enum: ['text', 'image', 'video', 'audio', 'doc', 'link', 'system'], default: 'text' },
    systemEvent: { type: String, enum: ['call', null], default: null },
    attachment: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' },
      kind: { type: String, enum: ['image', 'video', 'audio'], default: undefined },
      fileName: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      bytes: { type: Number, default: 0 },
    },
    attachments: [{
      url: { type: String, required: true }, publicId: { type: String, default: '' }, name: { type: String, default: '' },
      mime: { type: String, default: '' }, size: { type: Number, default: 0 }, width: { type: Number, default: 0 },
      height: { type: Number, default: 0 }, duration: { type: Number, default: 0 },
    }],
    links: [{ url: { type: String, required: true }, title: { type: String, default: '' }, domain: { type: String, default: '' } }],
    replyTo: {
      messageId: { type: mongoose.Schema.Types.ObjectId, default: null },
      senderId: { type: mongoose.Schema.Types.ObjectId, default: null },
      snippet: { type: String, default: '' },
      type: { type: String, enum: ['text', 'image', 'video', 'audio', 'doc', 'link'], default: null },
    },
    reactions: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, emoji: { type: String, required: true, maxlength: 12 } }],
    deletedFor: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    deletedForEveryone: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    editedAt: { type: Date, default: null },
    hiddenFromRecipient: { type: Boolean, default: false },
    expiresAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
)

messageSchema.index({ connectionRequest: 1, createdAt: 1 })
messageSchema.index({ connectionRequest: 1, type: 1, createdAt: -1, _id: -1 })
messageSchema.index({ connectionRequest: 1, deletedFor: 1, createdAt: -1 })
messageSchema.index({ connectionRequest: 1, expiresAt: 1, createdAt: -1 })
messageSchema.index({ sender: 1, clientMessageId: 1 }, { unique: true, sparse: true })
messageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export default mongoose.model('Message', messageSchema)
