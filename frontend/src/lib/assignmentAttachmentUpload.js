import api, { unwrapData } from './api'
import { validateSessionMaterialFile } from './sessionMaterialUpload'

export async function uploadAssignmentAttachment(assignmentId, file, onProgress) {
  const validationError = validateSessionMaterialFile(file)
  if (validationError) throw new Error(validationError)

  const extension = file.name.split('.').pop().toLowerCase()
  const mimeTypes = {
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4',
  }
  let uploadId = null
  try {
    const started = unwrapData(await api.post(`/lecturer/assignments/${assignmentId}/attachment-uploads`, {
      file_name: file.name,
      mime_type: mimeTypes[extension],
      size: file.size,
    }))
    uploadId = started.upload_id
    const chunkSize = started.chunk_size
    let offset = Number(started.next_offset || 0)
    let assignment = null

    while (offset < file.size) {
      const start = offset
      onProgress?.('uploading', Math.floor(start * 100 / file.size))
      const end = Math.min(start + chunkSize, file.size)
      const response = await api.put(`/lecturer/assignment-attachment-uploads/${uploadId}`, file.slice(start, end), {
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
        assignment = result.assignment
        offset = file.size
      } else {
        offset = Number(result?.next_offset ?? end)
      }
    }
    if (!assignment) throw new Error('Upload lampiran belum selesai.')
    return assignment
  } catch (error) {
    if (uploadId) {
      try { await api.delete(`/lecturer/assignment-attachment-uploads/${uploadId}`) } catch { /* Session may have completed or expired. */ }
    }
    throw error
  }
}
