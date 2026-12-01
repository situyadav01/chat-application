import { useEffect, useRef, useState } from 'react'

const rtcConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve({ ok: false, message: 'The server did not respond.' }), 10_000)
    socket.emit(event, payload, (result) => {
      window.clearTimeout(timer)
      resolve(result || { ok: false, message: 'The server did not respond.' })
    })
  })
}

export default function useAudioCall({ socket, connections, onNotice }) {
  const [call, setCall] = useState(null)
  const callRef = useRef(null)
  const socketRef = useRef(socket)
  const connectionsRef = useRef(connections)
  const noticeRef = useRef(onNotice)
  const peerRef = useRef(null)
  const localStreamRef = useRef(null)
  const remoteCandidatesRef = useRef([])
  const acceptedEarlyRef = useRef(null)
  const audioRef = useRef(null)
  const disconnectTimerRef = useRef(null)
  const ringtoneContextRef = useRef(null)
  const ringtoneTimerRef = useRef(null)
  const ringtoneOscillatorsRef = useRef(new Set())
  const ringtoneActiveRef = useRef(false)

  socketRef.current = socket
  connectionsRef.current = connections
  noticeRef.current = onNotice

  function replaceCall(next) {
    callRef.current = next
    setCall(next)
  }

  function patchCall(patch) {
    if (!callRef.current) return
    replaceCall({ ...callRef.current, ...patch })
  }

  function stopRingtone() {
    ringtoneActiveRef.current = false
    window.clearInterval(ringtoneTimerRef.current)
    ringtoneTimerRef.current = null
    ringtoneOscillatorsRef.current.forEach((oscillator) => {
      try {
        oscillator.stop()
      } catch {}
    })
    ringtoneOscillatorsRef.current.clear()
  }

  async function startRingtone() {
    stopRingtone()
    ringtoneActiveRef.current = true
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return

    const context = ringtoneContextRef.current || new AudioContext()
    ringtoneContextRef.current = context
    try {
      await context.resume()
    } catch {
      return
    }
    if (!ringtoneActiveRef.current) return

    const ring = () => {
      if (!ringtoneActiveRef.current) return
      const startTime = context.currentTime
      ;[0, 0.48].forEach((offset) => {
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.value = 440
        gain.gain.setValueAtTime(0.0001, startTime + offset)
        gain.gain.exponentialRampToValueAtTime(0.12, startTime + offset + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + offset + 0.34)
        oscillator.connect(gain).connect(context.destination)
        ringtoneOscillatorsRef.current.add(oscillator)
        oscillator.onended = () => ringtoneOscillatorsRef.current.delete(oscillator)
        oscillator.start(startTime + offset)
        oscillator.stop(startTime + offset + 0.35)
      })
    }
    ring()
    ringtoneTimerRef.current = window.setInterval(ring, 2_000)
  }

  function releaseMedia() {
    window.clearTimeout(disconnectTimerRef.current)
    peerRef.current?.close()
    peerRef.current = null
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    remoteCandidatesRef.current = []
    if (audioRef.current) audioRef.current.srcObject = null
  }

  function finishCall(reason, notifyServer = true) {
    const current = callRef.current
    if (!current) return
    if (notifyServer && current.callId) {
      socketRef.current?.emit('call:finish', { callId: current.callId, reason })
    }
    acceptedEarlyRef.current = null
    stopRingtone()
    releaseMedia()
    replaceCall(null)
  }

  function signal(callId, type, payload) {
    const activeSocket = socketRef.current
    if (!activeSocket || !callRef.current || callRef.current.callId !== callId) return
    activeSocket.emit('call:signal', { callId, type, payload }, (result) => {
      if (!result?.ok && callRef.current?.callId === callId) {
        noticeRef.current?.(result?.message || 'Could not connect the call.')
        finishCall('failed', false)
      }
    })
  }

  async function createPeerConnection() {
    if (peerRef.current) return peerRef.current
    if (!localStreamRef.current) throw new Error('Microphone access is not available.')
    const peer = new RTCPeerConnection(rtcConfiguration)
    peerRef.current = peer
    localStreamRef.current.getAudioTracks().forEach((track) => peer.addTrack(track, localStreamRef.current))
    peer.onicecandidate = (event) => {
      if (event.candidate && callRef.current?.callId) signal(callRef.current.callId, 'candidate', event.candidate.toJSON())
    }
    peer.ontrack = (event) => {
      if (!audioRef.current) return
      audioRef.current.srcObject = event.streams[0] || new MediaStream([event.track])
      audioRef.current.play()
        .then(() => patchCall({ audioPlaybackBlocked: false }))
        .catch(() => patchCall({ audioPlaybackBlocked: true }))
    }
    peer.onconnectionstatechange = () => {
      if (peerRef.current !== peer) return
      if (peer.connectionState === 'connected') {
        window.clearTimeout(disconnectTimerRef.current)
        patchCall({ status: 'connected', connectedAt: callRef.current.connectedAt || Date.now() })
      } else if (peer.connectionState === 'disconnected') {
        patchCall({ status: 'reconnecting' })
        disconnectTimerRef.current = window.setTimeout(() => {
          if (peerRef.current === peer && peer.connectionState === 'disconnected') {
            noticeRef.current?.('The call connection was lost.')
            finishCall('failed')
          }
        }, 8_000)
      } else if (peer.connectionState === 'failed') {
        noticeRef.current?.('Could not establish the call. Check your network and try again.')
        finishCall('failed')
      }
    }
    return peer
  }

  async function flushRemoteCandidates(peer) {
    const candidates = remoteCandidatesRef.current.splice(0)
    for (const candidate of candidates) await peer.addIceCandidate(candidate)
  }

  async function handleSignal({ callId, type, payload }) {
    if (callRef.current?.callId !== callId) return
    try {
      const peer = await createPeerConnection()
      if (type === 'candidate') {
        if (peer.remoteDescription) await peer.addIceCandidate(payload)
        else remoteCandidatesRef.current.push(payload)
        return
      }
      if (type === 'offer') {
        await peer.setRemoteDescription(payload)
        await flushRemoteCandidates(peer)
        const answer = await peer.createAnswer()
        await peer.setLocalDescription(answer)
        signal(callId, 'answer', peer.localDescription.toJSON())
      } else if (type === 'answer') {
        await peer.setRemoteDescription(payload)
        await flushRemoteCandidates(peer)
      }
    } catch (error) {
      noticeRef.current?.(error.message || 'Could not establish the call.')
      finishCall('failed')
    }
  }

  async function startOffer(callId) {
    try {
      const peer = await createPeerConnection()
      const offer = await peer.createOffer()
      await peer.setLocalDescription(offer)
      signal(callId, 'offer', peer.localDescription.toJSON())
    } catch (error) {
      noticeRef.current?.(error.message || 'Could not start the call.')
      finishCall('failed')
    }
  }

  async function startCall(connection) {
    if (!connection || callRef.current) return
    const attemptId = Symbol('audio-call')
    replaceCall({
      attemptId,
      role: 'outgoing',
      status: 'requesting',
      peerName: connection.user.nickname || connection.user.name,
      peerAvatar: connection.user.avatarUrl || '',
    })
    void startRingtone()
    if (!navigator.mediaDevices?.getUserMedia) {
      noticeRef.current?.('Microphone access requires a supported browser and a secure connection.')
      stopRingtone()
      replaceCall(null)
      return
    }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    } catch (error) {
      if (callRef.current?.attemptId === attemptId) {
        stopRingtone()
        replaceCall(null)
        noticeRef.current?.(error.name === 'NotAllowedError' ? 'Allow microphone access to make a call.' : 'Could not access your microphone.')
      }
      return
    }
    if (callRef.current?.attemptId !== attemptId) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    localStreamRef.current = stream
    if (!socketRef.current?.connected) {
      finishCall('failed', false)
      noticeRef.current?.('Live calling is unavailable. Check the server connection.')
      return
    }
    patchCall({ status: 'outgoing' })
    const result = await emitWithAck(socketRef.current, 'call:start', { connectionId: connection.id })
    if (callRef.current?.attemptId !== attemptId) {
      if (result?.callId) socketRef.current?.emit('call:finish', { callId: result.callId, reason: 'cancelled' })
      return
    }
    if (!result?.ok) {
      finishCall('failed', false)
      noticeRef.current?.(result?.message || 'Could not start this call.')
      return
    }
    patchCall({ callId: result.callId, status: 'ringing' })
    if (acceptedEarlyRef.current === result.callId) {
      acceptedEarlyRef.current = null
      patchCall({ status: 'connecting' })
      startOffer(result.callId)
    }
  }

  async function acceptCall() {
    const incoming = callRef.current
    if (!incoming || incoming.role !== 'incoming' || incoming.status !== 'ringing') return
    stopRingtone()
    patchCall({ status: 'requesting' })
    let stream
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires a supported browser and a secure connection.')
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    } catch (error) {
      if (callRef.current?.callId === incoming.callId) {
        finishCall('declined')
        noticeRef.current?.(error.name === 'NotAllowedError' ? 'Allow microphone access to answer the call.' : error.message || 'Could not access your microphone.')
      }
      return
    }
    if (callRef.current?.callId !== incoming.callId) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    localStreamRef.current = stream
    const result = await emitWithAck(socketRef.current, 'call:accept', { callId: incoming.callId })
    if (!result?.ok) {
      finishCall('declined', false)
      noticeRef.current?.(result?.message || 'Could not answer this call.')
      return
    }
    patchCall({ role: 'active', status: 'connecting' })
  }

  function toggleMute() {
    const tracks = localStreamRef.current?.getAudioTracks() || []
    if (!tracks.length) return
    const muted = tracks[0].enabled
    tracks.forEach((track) => { track.enabled = !muted })
    patchCall({ muted: muted })
  }

  async function enableRemoteAudio() {
    try {
      await audioRef.current?.play()
      patchCall({ audioPlaybackBlocked: false })
    } catch (error) {
      noticeRef.current?.(error.message || 'Could not play call audio. Check your speaker settings.')
    }
  }

  useEffect(() => {
    if (!socket) return undefined

    const onIncoming = ({ callId, connectionId, callerId }) => {
      if (callRef.current) {
        socket.emit('call:finish', { callId, reason: 'busy' })
        return
      }
      const connection = connectionsRef.current.find((item) => String(item.user._id || item.user.id) === String(callerId))
      replaceCall({
        callId,
        connectionId,
        peerId: callerId,
        peerName: connection?.user.nickname || connection?.user.name || 'Hushnest contact',
        peerAvatar: connection?.user.avatarUrl || '',
        role: 'incoming',
        status: 'ringing',
      })
      void startRingtone()
    }
    const onAccepted = ({ callId }) => {
      if (callRef.current?.callId !== callId) {
        if (callRef.current?.role === 'outgoing' && !callRef.current.callId) acceptedEarlyRef.current = callId
        return
      }
      stopRingtone()
      patchCall({ status: 'connecting' })
      startOffer(callId)
    }
    const onEnded = ({ callId, reason }) => {
      if (callRef.current?.callId !== callId) return
      const messages = {
        'no-answer': 'No answer.',
        declined: 'Call declined.',
        cancelled: 'Call cancelled.',
        disconnected: 'The other person disconnected.',
        blocked: 'The call ended because this connection is blocked.',
      }
      finishCall(reason, false)
      if (messages[reason]) noticeRef.current?.(messages[reason])
    }

    socket.on('call:incoming', onIncoming)
    socket.on('call:accepted', onAccepted)
    socket.on('call:signal', handleSignal)
    socket.on('call:ended', onEnded)
    return () => {
      socket.off('call:incoming', onIncoming)
      socket.off('call:accepted', onAccepted)
      socket.off('call:signal', handleSignal)
      socket.off('call:ended', onEnded)
    }
  }, [socket])

  useEffect(() => () => {
    const current = callRef.current
    if (current?.callId) socketRef.current?.emit('call:finish', { callId: current.callId, reason: 'cancelled' })
    acceptedEarlyRef.current = null
    stopRingtone()
    releaseMedia()
  }, [])

  return {
    call,
    audioRef,
    startCall,
    acceptCall,
    declineCall: () => finishCall('declined'),
    endCall: () => finishCall(callRef.current?.role === 'incoming' ? 'declined' : 'ended'),
    toggleMute,
    enableRemoteAudio,
  }
}
