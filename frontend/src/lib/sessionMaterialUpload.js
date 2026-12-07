import api, { unwrapData } from './api'

const MIME_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
}

const MAX_BYTES = {
  mp4: 500 * 1024 * 1024,
  jpg: 20 * 1024 * 1024,
  jpeg: 20 * 1024 * 1024,
  png: 20 * 1024 * 1024,
  webp: 20 * 1024 * 1024,
}

export function validateSessionMaterialFile(file) {
  const extension = file?.name?.split('.').pop()?.toLowerCase()
  if (!extension || !MIME_TYPES[extension]) return 'Format berkas tidak didukung.'
  if (!file.size) return 'Berkas kosong.'
  const maximum = MAX_BYTES[extension] || 50 * 1024 * 1024
  if (file.size > maximum) {
    return `Ukuran ${extension.toUpperCase()} melewati batas ${Math.round(maximum / 1024 / 1024)} MB.`
  }
  return null
}

export async function uploadSessionMaterial(sessionId, file, onProgress) {
  const validationError = validateSessionMaterialFile(file)
  if (validationError) throw new Error(validationError)

  const extension = file.name.split('.').pop().toLowerCase()
  let uploadId = null
  try {
    const started = unwrapData(await api.post(`/lecturer/sessions/${sessionId}/material-uploads`, {
      file_name: file.name,
      mime_type: MIME_TYPES[extension],
      size: file.size,
    }))
    uploadId = started.upload_id
    const chunkSize = started.chunk_size
    let offset = Number(started.next_offset || 0)
    let session = null

    while (offset < file.size) {
      const start = offset
      onProgress?.('uploading', Math.floor(start * 100 / file.size))
      const end = Math.min(start + chunkSize, file.size)
      const response = await api.put(`/lecturer/session-material-uploads/${uploadId}`, file.slice(start, end), {
        timeout: 1_200_000,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Range': `bytes ${start}-${end - 1}/${file.size}`,
        },
        onUploadProgress: (event) => {
          const sent = start + Math.min(event.loaded, end - start)
          onProgress?.(sent === file.size ? 'processing' : 'uploading', Math.floor(sent * 100 / file.size))
        },
      })
      const result = unwrapData(response)
      if (result?.complete) {
        session = result.session
        offset = file.size
      } else {
        offset = Number(result?.next_offset ?? end)
      }
    }

    if (!session) throw new Error('Upload materi belum selesai.')
    return session
  } catch (error) {
    if (uploadId) {
      try { await api.delete(`/lecturer/session-material-uploads/${uploadId}`) } catch { /* Upload may have completed already. */ }
    }
    throw error
  }
}
