import { useEffect, useState } from "react";
import HushnestLanding from "./components/HushnestLanding.jsx";
import FindFriends from "./components/FindFriends.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme || "dark",
  );
  const [notificationPermission, setNotificationPermission] = useState(() =>
    "Notification" in window ? Notification.permission : "unsupported",
  );

  async function enableNotifications() {
    if (!window.isSecureContext) return "insecure";
    if (!("Notification" in window)) return "unsupported";
    try {
      const permission =
        Notification.permission === "default"
          ? await Notification.requestPermission()
          : Notification.permission;
      setNotificationPermission(permission);
      return permission;
    } catch (error) {
      console.warn(
        "Could not request browser notification permission:",
        error.message,
      );
      return "error";
    }
  }

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    localStorage.setItem("connectx-theme", nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    setTheme(nextTheme);
  }

  useEffect(() => {
    const syncTheme = (event) => {
      if (event.key !== "connectx-theme" || !event.newValue) return;
      document.documentElement.dataset.theme = event.newValue;
      document.documentElement.style.colorScheme = event.newValue;
      setTheme(event.newValue);
    };
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .catch(() => {})
      .finally(() => setSessionChecked(true));
  }, []);

  if (!sessionChecked) {
    return (
      <main className="app-loading" aria-live="polite">
        Loading Hushnest…
      </main>
    );
  }

  if (user) {
    return (
      <FindFriends
        user={user}
        onUserUpdate={setUser}
        onLogout={() => setUser(null)}
        theme={theme}
        onToggleTheme={toggleTheme}
        notificationPermission={notificationPermission}
        onEnableNotifications={enableNotifications}
      />
    );
  }

  return (
    <HushnestLanding
      onAuthenticated={setUser}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}
