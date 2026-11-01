export function showBrowserNotification(title, { body, tag } = {}) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false

  try {
    const notification = new Notification(title, { body, tag })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
    return true
  } catch (error) {
    console.warn('Could not display browser notification:', error.message)
    return false
  }
}
