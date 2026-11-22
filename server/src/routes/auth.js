import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import ConnectionRequest from '../models/ConnectionRequest.js'
import requireAuth from '../middleware/requireAuth.js'
import { usersAreBlocked } from '../utils/connections.js'
import { httpRateLimit } from '../middleware/rateLimit.js'

const router = Router()
const emailPattern = /^\S+@\S+\.\S+$/
const usernamePattern = /^(?=.{3,20}$)[a-z0-9](?!.*\.\.)[a-z0-9._]*[a-z0-9_]$/

const authRateLimit = httpRateLimit({ name: 'auth', windowMs: 15 * 60_000, max: 20, message: 'Too many sign-in attempts. Please wait before trying again.' })

function createConnectXId() {
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')
}

function sendSession(res, user) {
  const token = jwt.sign({ userId: user._id, sessionVersion: user.sessionVersion ?? 0 }, process.env.JWT_SECRET, { expiresIn: '7d' })

  res.cookie('connectx_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
}

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    connectXId: user.connectXId,
    about: user.about || '',
    avatarUrl: user.avatarUrl || '',
    createdAt: user.createdAt,
    username: user.username || '',
    theme: user.theme || 'nebula',
    chatTheme: user.chatTheme || 'sage',
    status: user.status || 'online',
    statusText: user.statusText || '',
    privacy: user.privacy || { online: true, seen: true, read: true, req: true },
  }
}

router.post('/signup', authRateLimit, async (req, res) => {
  const name = req.body.name?.trim()
  const email = req.body.email?.trim().toLowerCase()
  const password = req.body.password

  if (!name || name.length < 2 || name.length > 50) {
    return res.status(400).json({ message: 'Name must be between 2 and 50 characters.' })
  }
  if (!emailPattern.test(email || '')) {
    return res.status(400).json({ message: 'Enter a valid email address.' })
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters.' })
  }

  try {
    if (await User.exists({ email })) {
      return res.status(409).json({ message: 'An account with this email already exists.' })
    }

    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        const user = await User.create({ name, email, password, connectXId: createConnectXId() })
        sendSession(res, user)
        return res.status(201).json({ user: publicUser(user) })
      } catch (error) {
        if (error.code === 11000 && error.keyPattern?.email) {
          return res.status(409).json({ message: 'An account with this email already exists.' })
        }
        if (error.code !== 11000 || !error.keyPattern?.connectXId) throw error
      }
    }

    return res.status(503).json({ message: 'Could not create a unique Hushnest ID. Please try again.' })
  } catch (error) {
    console.error('Signup failed:', error.message)
    return res.status(500).json({ message: 'Could not create your account. Please try again.' })
  }
})

router.post('/login', authRateLimit, async (req, res) => {
  const suppliedIdentifier = typeof req.body.identifier === 'string'
    ? req.body.identifier.trim()
    : typeof req.body.email === 'string' ? req.body.email.trim() : ''
  // Hushnest IDs are often copied as "123 456" or "123-456". Treat both as
  // the same six-digit ID without changing email addresses or usernames.
  const compactId = suppliedIdentifier.replace(/[\s-]/g, '')
  const identifier = /^\d{6}$/.test(compactId) ? compactId : suppliedIdentifier
  const password = req.body.password

  if (!identifier || identifier.length > 254 || typeof password !== 'string') {
    return res.status(400).json({ message: 'Enter your Hushnest ID, email, or username and password.' })
  }

  try {
    let userQuery
    if (/^\d{6}$/.test(identifier)) {
      userQuery = { connectXId: identifier }
    } else if (emailPattern.test(identifier)) {
      userQuery = { email: identifier.toLowerCase() }
    } else {
      const username = identifier.replace(/^@/, '').toLowerCase()
      if (!usernamePattern.test(username)) {
        return res.status(400).json({ message: 'Enter a valid Hushnest ID, email, or username.' })
      }
      userQuery = { $or: [{ usernameKey: username }, { username }] }
    }

    const user = await User.findOne(userQuery).select('+password')
    const passwordMatches = user && await bcrypt.compare(password, user.password)

    if (!passwordMatches) {
      return res.status(401).json({ message: 'Login ID, email, username, or password is incorrect.' })
    }

    sendSession(res, user)
    return res.json({ user: publicUser(user) })
  } catch (error) {
    console.error('Login failed:', error.message)
    return res.status(500).json({ message: 'Could not log you in. Please try again.' })
  }
})

router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.userId).select('name email connectXId about avatarUrl createdAt username theme chatTheme status statusText privacy')
  if (!user) return res.status(401).json({ message: 'Your session is no longer valid.' })
  return res.json({ user: publicUser(user) })
})

router.patch('/me', requireAuth, async (req, res) => {
  try {
    const name = req.body.name?.trim()
    if (!name || name.length < 2 || name.length > 50) return res.status(400).json({ message: 'Name must be between 2 and 50 characters.' })
    const about = typeof req.body.about === 'string' ? req.body.about.trim().slice(0, 160) : ''
    const avatarUrl = typeof req.body.avatarUrl === 'string' ? req.body.avatarUrl : ''
    const username = typeof req.body.username === 'string' ? req.body.username.trim().replace(/^@/, '').toLowerCase() : ''
    if (username && !usernamePattern.test(username)) {
      return res.status(400).json({ message: 'Username must be 3–20 characters: use letters, numbers, periods, or underscores. It must start with a letter or number and cannot contain consecutive periods.' })
    }
    if (username && await User.exists({ $or: [{ usernameKey: username }, { username }], _id: { $ne: req.userId } })) {
      return res.status(409).json({ message: 'That username is already taken. Choose another one.' })
    }
    const themes = ['nebula', 'sunset', 'ocean', 'forest', 'candy', 'mono']
    const statuses = ['online', 'idle', 'busy', 'hidden']
    const theme = themes.includes(req.body.theme) ? req.body.theme : 'nebula'
    const chatThemes = ['sage', 'classic', 'ocean', 'lavender', 'sunset']
    const chatTheme = chatThemes.includes(req.body.chatTheme) ? req.body.chatTheme : 'sage'
    const status = statuses.includes(req.body.status) ? req.body.status : 'online'
    const statusText = typeof req.body.statusText === 'string' ? req.body.statusText.trim().slice(0, 40) : ''
    const privacyInput = req.body.privacy && typeof req.body.privacy === 'object' ? req.body.privacy : {}
    const privacy = { online: privacyInput.online !== false, seen: privacyInput.seen !== false, read: privacyInput.read !== false, req: privacyInput.req !== false }
    if (avatarUrl && !/^data:image\/(png|jpe?g|webp|gif);base64,/.test(avatarUrl)) return res.status(400).json({ message: 'Use a valid PNG, JPG, WebP, or GIF image.' })
    if (avatarUrl.length > 4_500_000) return res.status(400).json({ message: 'Profile image is too large. Choose an image under 3 MB.' })
    const profileUpdate = {
      $set: { name, about, avatarUrl, username, ...(username ? { usernameKey: username } : {}), theme, chatTheme, status, statusText, privacy },
      ...(username ? {} : { $unset: { usernameKey: 1 } }),
    }
    const user = await User.findByIdAndUpdate(req.userId, profileUpdate, { new: true, runValidators: true })
    if (!user) return res.status(404).json({ message: 'Account not found. Please log in again.' })
    const connections = await ConnectionRequest.find({ status: 'accepted', $or: [{ sender: req.userId }, { recipient: req.userId }] }).select('sender recipient')
    const io = req.app.get('io')
    for (const connection of connections) {
      const friendId = connection.sender.equals(req.userId) ? connection.recipient : connection.sender
      if (!(await usersAreBlocked(req.userId, friendId))) {
        io?.to(`user:${friendId}`).emit('profile:update', { userId: String(req.userId), privacy: { online: user.privacy.online, seen: user.privacy.seen } })
      }
    }
    if (privacy.online === false) {
      for (const client of io?.sockets.sockets.values() || []) {
        if (client.data.presenceUserIds?.delete(String(req.userId))) {
          client.emit('presence:update', { userId: String(req.userId), online: false })
        }
      }
    }
    return res.json({ user: publicUser(user) })
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.usernameKey) {
      return res.status(409).json({ message: 'That username is already taken. Choose another one.' })
    }
    console.error('Profile update failed:', error.message)
    return res.status(500).json({ message: 'Profile could not be saved. Please try a smaller image.' })
  }
})

router.post('/logout', requireAuth, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.userId, { $inc: { sessionVersion: 1 } }, { new: true }).select('_id')
    if (!user) return res.status(401).json({ message: 'Your session is no longer valid.' })
    req.app.get('io')?.in(`user:${req.userId}`).disconnectSockets(true)
    res.clearCookie('connectx_token', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
    return res.json({ message: 'Logged out on all devices.' })
  } catch (error) {
    console.error('Logout failed:', error.message)
    return res.status(500).json({ message: 'Could not log out. Please try again.' })
  }
})

export default router
