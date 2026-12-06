import api, { unwrapData } from './api'

async function openFile(path, download) {
  const previewWindow = download ? null : window.open('about:blank', '_blank')
  if (previewWindow) previewWindow.opener = null

  try {
    const response = await api.post(path, { download })
    const apiBaseUrl = new URL(api.defaults.baseURL || '/api', window.location.origin)
    const fileUrl = new URL(unwrapData(response).url, apiBaseUrl).href
    if (download) {
      const link = document.createElement('a')
      link.href = fileUrl
      document.body.appendChild(link)
      link.click()
      link.remove()
    } else if (previewWindow) {
      previewWindow.location.href = fileUrl
    } else {
      window.location.href = fileUrl
    }
  } catch (error) {
    previewWindow?.close()
    throw error
  }
}

export function openAssignmentFile(submission, download = false) {
  return openFile(`/student/assignment-submissions/${submission.id}/file-link`, download)
}

export function openLecturerAssignmentFile(submission, download = false) {
  return openFile(`/lecturer/assignment-submissions/${submission.id}/file-link`, download)
}
