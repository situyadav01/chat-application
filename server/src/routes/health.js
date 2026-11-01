import { Router } from 'express'

const router = Router()

router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'Hushnest',
    message: 'Backend is ready for the next development step.',
  })
})

export default router
