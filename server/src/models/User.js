import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 50,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 8,
      select: false,
    },
    connectXId: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      match: /^\d{6}$/,
    },
    lastSeen: { type: Date, default: null },
    sessionVersion: { type: Number, default: 0, min: 0 },
    blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    mutedConnections: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ConnectionRequest' }],
    about: { type: String, trim: true, maxlength: 160, default: '' },
    avatarUrl: { type: String, maxlength: 4500000, default: '' },
    username: { type: String, trim: true, lowercase: true, maxlength: 20, default: '' },
    usernameKey: { type: String, select: false },
    theme: { type: String, default: 'nebula' },
    chatTheme: { type: String, enum: ['sage', 'classic', 'ocean', 'lavender', 'sunset'], default: 'sage' },
    status: { type: String, enum: ['online', 'idle', 'busy', 'hidden'], default: 'online' },
    statusText: { type: String, trim: true, maxlength: 40, default: '' },
    privacy: {
      online: { type: Boolean, default: true },
      seen: { type: Boolean, default: true },
      read: { type: Boolean, default: true },
      req: { type: Boolean, default: true },
    },
  },
  { timestamps: true },
)

userSchema.index({ usernameKey: 1 }, { unique: true, sparse: true })

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return
  this.password = await bcrypt.hash(this.password, 12)
})

export default mongoose.model('User', userSchema)
