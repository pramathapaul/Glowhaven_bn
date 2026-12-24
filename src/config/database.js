import mongoose from 'mongoose'
import { getEnv } from './env.js'
import logger from '../utils/logger.js'

const connectDB = async () => {
  try {
    const env = getEnv()
    const conn = await mongoose.connect(env.MONGODB_URI)
    logger.info('database_connected')
    return conn
  } catch (error) {
    logger.error('database_connection_failed', { error })
    process.exit(1)
  }
}

export default connectDB
