import assert from 'node:assert/strict'
import test from 'node:test'
import { extractLinks } from './links.js'

test('extracts public web links without fetching remote pages', () => {
  assert.deepEqual(extractLinks('See https://example.com/page.'), [
    { url: 'https://example.com/page', domain: 'example.com', title: '' },
  ])
})

test('rejects local hosts, IP literals, credentials, and non-web protocols', () => {
  const links = extractLinks([
    'http://localhost/admin',
    'http://service.local/data',
    'http://127.0.0.1/',
    'http://[::1]/',
    'https://user:pass@example.com/',
    'ftp://example.com/file',
  ].join(' '))

  assert.deepEqual(links, [])
})

test('limits extracted links to five unique URLs', () => {
  const links = extractLinks('https://a.example https://b.example https://a.example https://c.example https://d.example https://e.example https://f.example')

  assert.equal(links.length, 5)
  assert.deepEqual(links.map((link) => link.domain), ['a.example', 'b.example', 'c.example', 'd.example', 'e.example'])
})
