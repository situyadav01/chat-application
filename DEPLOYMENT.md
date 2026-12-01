# Hushnest deployment runbook

This project is ready for a first production deployment as two services:

```text
Browser (HTTPS frontend)
  ├── HTTPS /api requests ───────> Node/Express API (one instance)
  ├── WSS /socket.io ────────────> same API instance
  ├── WebRTC audio (peer-to-peer) <──> Browser of the other user
  ├── media upload ──────────────> Cloudinary
  └── persistence ───────────────> MongoDB Atlas (or managed MongoDB)
```

## Production requirements

- Use HTTPS for the frontend and API. Microphone access and secure cookies require it.
- Set `NODE_ENV=production` on the API.
- Set `CLIENT_ORIGINS` to the exact frontend origin, with no trailing slash.
- Set a long random `JWT_SECRET` (at least 32 random bytes).
- Set `MONGODB_URI` with a least-privilege database user and an IP/network policy that allows the API host.
- Set all three Cloudinary values: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`.
- Set the frontend `VITE_API_BASE_URL` only when the frontend and API are on different origins. Same-origin deployment can leave API calls relative.

## Deploy order

1. Create the managed MongoDB database and Cloudinary account.
2. Deploy the API from `server/` with `npm ci` and `npm start`.
3. Verify `GET /api/health/live` and `GET /api/health` return 200.
4. Deploy the frontend from `client/` with `npm ci`, `npm run build`, and serve `dist/` as an SPA.
5. Configure the frontend origin in the API's `CLIENT_ORIGINS` and redeploy the API.
6. Enable WebSocket upgrade support for `/socket.io` in the frontend/API proxy.

The current server keeps active calls and rate-limit buckets in process memory. Run exactly one API instance initially. Before adding a second instance, add a shared Redis store and the Socket.IO Redis adapter, then configure sticky WebSocket routing if the hosting provider requires it.

## Smoke test after deployment

- Open the frontend over HTTPS and create an account.
- Log in, refresh, and log out from another browser/device.
- Send text in both directions and confirm delivered/read state.
- Upload an image and a voice message; verify the Cloudinary URL loads.
- Open a chat on two devices, start and end an audio call, and verify the call history entry.
- Test a mobile browser on cellular data. If a call cannot connect, configure a TURN server; the client currently has STUN only.
- Confirm invalid origins are rejected and `/api/health` reports the database as connected.

## Current application limits

- Text messages: 60 per user per minute.
- Media uploads: 12 per user per minute.
- Media file size: 25 MB; voice files: 10 MB.
- Calls: one-to-one; call signaling is authenticated through Socket.IO.

These are application limits, not a capacity guarantee. Run a load test against the actual hosting plan before inviting a large user group. Measure API latency, MongoDB latency, memory, CPU, upload failure rate, WebSocket disconnects, and call connection success.

## Known production limitations

- The app is not end-to-end encrypted; messages and media are readable by the API/media provider.
- Browser notifications work only while the app is open; push delivery while closed is not configured.
- WebRTC uses a public STUN server but no TURN relay, so some carrier or corporate networks may block calls.
- Media is buffered in API memory before Cloudinary upload. Keep the first API instance adequately sized and move uploads to direct-to-Cloudinary or a queue before high-volume use.
