import { Router } from 'express'
import mongoose from 'mongoose'

const router = Router()

router.get('/', (_req, res) => {
  const databaseReady = mongoose.connection.readyState === 1
  res.status(databaseReady ? 200 : 503).json({
    status: databaseReady ? 'ok' : 'unavailable',
    app: 'Hushnest',
    database: databaseReady ? 'connected' : 'disconnected',
  })
})

router.get('/live', (_req, res) => res.json({ status: 'ok' }))

export default router
