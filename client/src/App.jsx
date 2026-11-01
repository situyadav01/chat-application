import { useEffect, useState } from 'react'
import { Bell, BellOff, Moon, Sun } from 'lucide-react'
import Brand from './components/Brand.jsx'
import HushnestLanding from './components/HushnestLanding.jsx'
import FindFriends from './components/FindFriends.jsx'

export default function App() {
  const [user, setUser] = useState(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark')
  const [notificationPermission, setNotificationPermission] = useState(
    () => 'Notification' in window ? Notification.permission : 'unsupported',
  )

  async function enableNotifications() {
    if (!('Notification' in window)) return
    try {
      const permission = await Notification.requestPermission()
      setNotificationPermission(permission)
    } catch (error) {
      console.warn('Could not request browser notification permission:', error.message)
    }
  }

  function toggleTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem('connectx-theme', nextTheme)
    document.documentElement.dataset.theme = nextTheme
    document.documentElement.style.colorScheme = nextTheme
    setTheme(nextTheme)
  }

  useEffect(() => {
    const syncTheme = (event) => {
      if (event.key !== 'connectx-theme' || !event.newValue) return
      document.documentElement.dataset.theme = event.newValue
      document.documentElement.style.colorScheme = event.newValue
      setTheme(event.newValue)
    }
    window.addEventListener('storage', syncTheme)
    return () => window.removeEventListener('storage', syncTheme)
  }, [])

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data?.user) setUser(data.user) })
      .catch(() => {})
      .finally(() => setSessionChecked(true))
  }, [])

  if (!sessionChecked) {
    return <main className="app-loading" aria-live="polite">Loading Hushnest…</main>
  }

  if (user) {
    return (
      <main className="chat-shell calm-ui">
        <nav className="chat-topbar"><Brand /><div className="topbar-actions"><span>PRIVATE SPACE</span><button className="theme-toggle notification-toggle" type="button" onClick={enableNotifications} disabled={notificationPermission === 'granted' || notificationPermission === 'denied' || notificationPermission === 'unsupported'} title={notificationPermission === 'denied' ? 'Notifications are blocked in browser settings' : notificationPermission === 'unsupported' ? 'Browser notifications are not supported' : notificationPermission === 'granted' ? 'Browser notifications are enabled' : 'Enable browser notifications'} aria-label={notificationPermission === 'granted' ? 'Browser notifications enabled' : notificationPermission === 'denied' ? 'Browser notifications blocked; change browser settings to enable' : notificationPermission === 'unsupported' ? 'Browser notifications not supported' : 'Enable browser notifications'}>{notificationPermission === 'denied' || notificationPermission === 'unsupported' ? <BellOff size={17} /> : <Bell size={17} />}</button><button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>{theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}</button></div></nav>
        <FindFriends user={user} onUserUpdate={setUser} onLogout={() => setUser(null)} />
      </main>
    )
  }

  return <HushnestLanding onAuthenticated={setUser} theme={theme} onToggleTheme={toggleTheme} />
}
