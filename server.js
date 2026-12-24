import app from './src/app.js'
import { getEnv } from './src/config/env.js'

const env = getEnv()

app.listen(env.PORT, () => {
  console.log(`Glow Haven Server running on port ${env.PORT}`)
  console.log(`Environment: ${env.NODE_ENV}`)
})
