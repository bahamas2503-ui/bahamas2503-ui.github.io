export function coverUrl(path: string, width: 120 | 320 | 720) {
  return /^\/api\/images\/[\w-]+$/.test(path) ? path + '?w=' + width : path
}

// The server flattens every saved cover and search suggestion to JPEG.
// Only an unsaved upload can still contain transparent artwork.
function opaqueUpload(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(64, image.naturalWidth)
  canvas.height = Math.min(64, image.naturalHeight)
  const context = canvas.getContext('2d')
  if (!context) return false
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 255) return false
  }
  return true
}

export function coverLoaded(image: HTMLImageElement) {
  const src = image.getAttribute('src') || ''
  const stored = src.startsWith("./covers/") || /^\/api\/(images|choices|public)\//.test(src)
  if (!stored && !image.matches('.poster[src^="data:image/"]')) return

  if (image.matches('.poster')) {
    image.style.setProperty('--poster-ratio', String(image.naturalWidth / image.naturalHeight))
  }
  image.classList.toggle('opaque-cover', stored || src.startsWith('data:image/jpeg;') || opaqueUpload(image))
}

document.addEventListener('load', event => {
  const image = event.target
  if (image instanceof HTMLImageElement && !image.matches('.archive-cover > img')) coverLoaded(image)
}, true)
