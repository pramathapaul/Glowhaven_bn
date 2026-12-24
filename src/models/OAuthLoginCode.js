import mongoose from 'mongoose'

const oauthLoginCodeSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    codeHash: {
      type: String,
      required: true,
      unique: true
    },
    expiresAt: {
      type: Date,
      required: true
    },
    usedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
)

oauthLoginCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const OAuthLoginCode = mongoose.model('OAuthLoginCode', oauthLoginCodeSchema)

export default OAuthLoginCode
