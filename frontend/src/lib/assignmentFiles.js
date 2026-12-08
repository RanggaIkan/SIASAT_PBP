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

async function getPreviewUrl(path, submission) {
  const response = await api.post(path, { download: false })
  const apiBaseUrl = new URL(api.defaults.baseURL || '/api', window.location.origin)
  const fileUrl = new URL(unwrapData(response).url, apiBaseUrl)
  if (submission.file_mime_type === 'application/pdf') {
    fileUrl.hash = 'toolbar=1&navpanes=0&zoom=100'
  }
  return fileUrl.href
}

export function openAssignmentFile(submission, download = false) {
  return openFile(`/student/assignment-submissions/${submission.id}/file-link`, download)
}

export function getDraftPreviewUrl(draft) {
  return getPreviewUrl(`/student/assignment-file-drafts/${draft.id}/file-link`, draft)
}

export function downloadDraft(draft) {
  return openFile(`/student/assignment-file-drafts/${draft.id}/file-link`, true)
}

export function openLecturerAssignmentFile(submission, download = false) {
  return openFile(`/lecturer/assignment-submissions/${submission.id}/file-link`, download)
}

export function openStudentSessionMaterial(sessionId, download = false) {
  return openFile(`/student/sessions/${sessionId}/material-file-link`, download)
}

export function openLecturerSessionMaterial(sessionId, download = false) {
  return openFile(`/lecturer/sessions/${sessionId}/material-file-link`, download)
}

export function getLecturerSessionMaterialPreviewUrl(sessionId, material) {
  return getPreviewUrl(`/lecturer/sessions/${sessionId}/material-file-link`, {
    file_mime_type: material?.mime_type,
  })
}

export function getStudentSessionMaterialPreviewUrl(sessionId, material) {
  return getPreviewUrl(`/student/sessions/${sessionId}/material-file-link`, {
    file_mime_type: material?.mime_type,
  })
}

export function getStudentAssignmentPreviewUrl(submission) {
  return getPreviewUrl(`/student/assignment-submissions/${submission.id}/file-link`, submission)
}

export function getLecturerAssignmentPreviewUrl(submission) {
  return getPreviewUrl(`/lecturer/assignment-submissions/${submission.id}/file-link`, submission)
}

export function openLecturerAssignmentAttachment(assignmentId, download = false) {
  return openFile(`/lecturer/assignments/${assignmentId}/attachment-file-link`, download)
}

export function getLecturerAssignmentAttachmentPreviewUrl(assignment) {
  return getPreviewUrl(`/lecturer/assignments/${assignment.id}/attachment-file-link`, {
    file_mime_type: assignment?.attachment_file_mime_type,
  })
}

export function openStudentAssignmentAttachment(assignmentId, download = false) {
  return openFile(`/student/assignments/${assignmentId}/attachment-file-link`, download)
}

export function getStudentAssignmentAttachmentPreviewUrl(assignment) {
  return getPreviewUrl(`/student/assignments/${assignment.id}/attachment-file-link`, {
    file_mime_type: assignment?.attachment_file_mime_type,
  })
}
