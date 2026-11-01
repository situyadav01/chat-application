import { v2 as cloudinary } from 'cloudinary'

export function uploadBuffer(buffer, options) {
  // Configure lazily because ES module imports run before dotenv.config() in server.js.
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  })
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => error ? reject(error) : resolve(result))
    stream.end(buffer)
  })
}

export async function deleteAsset(publicId, resourceType = 'image') {
  if (!publicId) return
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET })
  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType === 'doc' ? 'raw' : resourceType })
}
