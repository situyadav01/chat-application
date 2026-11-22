const STORAGE_KEY = 'hushnest-message-outbox-v1'

function read() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function write(items) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(-100)))
}

export function queuedMessagesFor(userId, connectionId) {
  return read().filter((item) => item.userId === String(userId) && (!connectionId || item.connectionId === String(connectionId)))
}

export function saveQueuedMessage(message) {
  const items = read().filter((item) => item.id !== message.id)
  items.push(message)
  write(items)
}

export function updateQueuedMessage(id, patch) {
  write(read().map((item) => item.id === id ? { ...item, ...patch } : item))
}

export function removeQueuedMessage(id) {
  write(read().filter((item) => item.id !== id))
}
