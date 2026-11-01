# Hushnest — private chat

A beginner-friendly starter for your ID-based chat application.

## Stack
- React + Vite (frontend)
- Node.js + Express (backend)
- MongoDB + Mongoose (persistence)
- Socket.IO (real-time messaging)

## Requirements
Install a current LTS version of Node.js. Then open this folder in VS Code.

## 1. Start the backend
Open a VS Code terminal:

```bash
cd server
npm install
npm run dev
```

The backend runs at `http://localhost:5000`.
Visit `http://localhost:5000/api/health` to check it.

## 2. Start the frontend
Open a **second** VS Code terminal:

```bash
cd client
npm install
npm run dev
```

Open the local URL Vite prints (usually `http://localhost:5173`).

## Project structure

```text
hushnest/
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AuthCard.jsx
│   │   │   └── Brand.jsx
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── src/
│   │   ├── routes/
│   │   │   └── health.js
│   │   └── server.js
│   ├── .env.example
│   └── package.json
└── README.md
```

## Important
Account signup, profile editing, and password login are implemented. You can log in with your six-digit Hushnest ID or email; after choosing and saving a unique username in your profile, you can also log in with that username.
Do not put real passwords, API keys, or database credentials in frontend files.
Next steps: complete production hardening, testing, and deployment configuration.

## Audio calls
One-to-one audio calls use WebRTC for peer-to-peer media and the authenticated Socket.IO connection for call signaling. Calls require an accepted, unblocked connection, both users online, and microphone permission. Ended and missed calls appear in the conversation with their duration when connected. In production, serve the app over HTTPS so browsers can grant microphone access. The client includes a public STUN server; networks that block direct peer connections may also require a TURN service.

## Voice messages
In an accepted conversation, use the microphone button beside the message field to record a voice message (up to two minutes, 10 MB). Stop to preview and send it, or cancel to discard it. Microphone permission and a secure browser context (HTTPS, or localhost during development) are required. Voice files are stored with the configured Cloudinary account and follow the conversation's disappearing-message and deletion settings.

## Notifications
Click the bell in the signed-in chat header and allow browser notifications to receive alerts for incoming messages and media, calls, connection requests, and accepted connections. Muted chats do not generate message or call alerts. Browser notifications require a supported browser and a secure context; the app must remain open and connected to receive real-time alerts. Push notifications while the browser is closed are not configured.
