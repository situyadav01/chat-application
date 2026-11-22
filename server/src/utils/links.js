import net from 'node:net'

const urlPattern = /https?:\/\/[^\s<>'"`]+/gi

function safeUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '')
    const address = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
    if (net.isIP(address) || ['localhost', 'local', 'internal', 'test', 'invalid'].some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`))) return null
    return url
  } catch { return null }
}

export function extractLinks(content) {
  const candidates = [...new Set((String(content).match(urlPattern) || []).map((value) => value.replace(/[),.!?]+$/, '')))].slice(0, 5)
  const links = []
  for (const candidate of candidates) {
    const url = safeUrl(candidate)
    if (url) links.push({ url: url.toString(), domain: url.hostname, title: '' })
  }
  return links
}
