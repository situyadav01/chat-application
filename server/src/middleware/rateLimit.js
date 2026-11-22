const buckets = new Map()

function prune(now) {
  if (buckets.size < 1_000) return
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

function consume(key, { windowMs, max }) {
  const now = Date.now()
  let bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs }
    buckets.set(key, bucket)
  }
  bucket.count += 1
  prune(now)
  return { allowed: bucket.count <= max, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1_000)) }
}

export function httpRateLimit({ name, windowMs, max, key = (req) => req.ip, message = 'Too many requests. Please try again shortly.' }) {
  return (req, res, next) => {
    const result = consume(`http:${name}:${key(req)}`, { windowMs, max })
    if (result.allowed) return next()
    res.set('Retry-After', String(result.retryAfterSeconds))
    return res.status(429).json({ message, code: 'RATE_LIMITED', retryAfterSeconds: result.retryAfterSeconds })
  }
}

export function socketRateLimit(socket, name, { windowMs, max }) {
  return consume(`socket:${name}:${socket.userId}`, { windowMs, max })
}
