import multer from 'multer'
import path from 'node:path'
import fs from 'node:fs'

const uploadDir = 'uploads/invoices'
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true })
}

const allowedExtensions = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png'
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir)
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E9)}`
    const extension = allowedExtensions[file.mimetype] || path.extname(file.originalname).toLowerCase()
    cb(null, `invoice-${uniqueSuffix}${extension}`)
  }
})

const fileFilter = (req, file, cb) => {
  if (Object.hasOwn(allowedExtensions, file.mimetype)) {
    return cb(null, true)
  }
  const error = new Error('Invalid file type. Only PDF, JPEG, PNG are allowed.')
  error.statusCode = 400
  error.expose = true
  return cb(error, false)
}

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },
  fileFilter
})

export default upload
