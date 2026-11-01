import jwt from 'jsonwebtoken'

export function getCookie(cookieHeader, name) {
  const cookie = cookieHeader?.split(';').find((item) => item.trim().startsWith(`${name}=`))
  return cookie ? decodeURIComponent(cookie.trim().slice(name.length + 1)) : null
}

export function verifySession(token) {
  return jwt.verify(token, process.env.JWT_SECRET).userId
}

export default function requireAuth(req, res, next) {
  const token = getCookie(req.headers.cookie, 'connectx_token')

  if (!token) return res.status(401).json({ message: 'Please log in to continue.' })

  try {
    req.userId = verifySession(token)
    return next()
  } catch {
    return res.status(401).json({ message: 'Your session has expired. Please log in again.' })
  }
}
