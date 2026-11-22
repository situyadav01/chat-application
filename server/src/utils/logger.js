export function logError(event, error, context = {}) {
  console.error(JSON.stringify({
    level: 'error',
    event,
    message: error?.message || String(error),
    ...context,
    timestamp: new Date().toISOString(),
  }))
}

export function logInfo(event, context = {}) {
  console.log(JSON.stringify({ level: 'info', event, ...context, timestamp: new Date().toISOString() }))
}
