import jwt from 'jsonwebtoken'
import User from '../models/User.js'

export function getCookie(cookieHeader, name) {
  const cookie = cookieHeader?.split(';').find((item) => item.trim().startsWith(`${name}=`))
  return cookie ? decodeURIComponent(cookie.trim().slice(name.length + 1)) : null
}

export async function verifySession(token) {
  const claims = jwt.verify(token, process.env.JWT_SECRET)
  if (!claims || typeof claims !== 'object' || typeof claims.userId !== 'string') {
    throw new Error('Invalid session')
  }

  const user = await User.findById(claims.userId).select('sessionVersion')
  if (!user || (claims.sessionVersion ?? 0) !== (user.sessionVersion ?? 0)) {
    throw new Error('Session has been revoked')
  }
  return String(user._id)
}

export default async function requireAuth(req, res, next) {
  const token = getCookie(req.headers.cookie, 'connectx_token')

  if (!token) return res.status(401).json({ message: 'Please log in to continue.' })

  try {
    req.userId = await verifySession(token)
    return next()
  } catch {
    return res.status(401).json({ message: 'Your session has expired. Please log in again.' })
  }
}
