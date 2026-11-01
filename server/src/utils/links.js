import dns from 'node:dns/promises'
import net from 'node:net'

const urlPattern = /https?:\/\/[^\s<>'"`]+/gi

function isPrivateAddress(address) {
  if (net.isIP(address) === 4) {
    return address.startsWith('10.') || address.startsWith('127.') || address.startsWith('192.168.') || address.startsWith('169.254.') || /^172\.(1[6-9]|2\d|3[01])\./.test(address)
  }
  return address === '::1' || address.startsWith('fc') || address.startsWith('fd') || address.startsWith('fe80:')
}

async function safeUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null
    if (url.hostname === 'localhost' || url.hostname.endsWith('.localhost')) return null
    const addresses = await dns.lookup(url.hostname, { all: true, verbatim: true })
    if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) return null
    return url
  } catch { return null }
}

async function titleFor(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'manual', headers: { 'user-agent': 'Hushnest link preview' } })
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return ''
    const html = (await response.text()).slice(0, 100_000)
    const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    return match ? match[1].replace(/\s+/g, ' ').trim().slice(0, 160) : ''
  } catch { return '' }
}

export async function extractLinks(content) {
  const candidates = [...new Set((String(content).match(urlPattern) || []).map((value) => value.replace(/[),.!?]+$/, '')))].slice(0, 5)
  const links = []
  for (const candidate of candidates) {
    const url = await safeUrl(candidate)
    if (url) links.push({ url: url.toString(), domain: url.hostname, title: await titleFor(url.toString()) })
  }
  return links
}
