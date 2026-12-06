import React, { useEffect, useMemo, useState } from 'react'
import { Award, CalendarClock, Download, ExternalLink, FileText, Upload } from 'lucide-react'
import api, { unwrapData, unwrapList } from '../../lib/api'
import { openAssignmentFile } from '../../lib/assignmentFiles'
import { formatWibDateTime } from '../../lib/datetime'
import {
  AlertBanner,
  Card,
  EmptyState,
  Field,
  LoadingButton,
  SkeletonList,
  StatusBadge,
  Tabs,
  getControlClass,
  useToast,
} from '../../components/ui'

function getSubmissionErrorMessage(error, fallback) {
  const responseMessage = error?.response?.data?.message
  if (typeof responseMessage === 'string' && responseMessage.trim()) return responseMessage
  if (error?.request) return 'Server tidak merespons. Periksa koneksi backend lalu coba lagi.'
  return fallback
}

export function AssignmentsPage() {
  const { showToast } = useToast()
  const [assignments, setAssignments] = useState([])
  const [submissionDrafts, setSubmissionDrafts] = useState({})
  const [selectedFiles, setSelectedFiles] = useState({})
  const [editingSubmissionIds, setEditingSubmissionIds] = useState({})
  const [submittingId, setSubmittingId] = useState(null)
  const [uploadProgress, setUploadProgress] = useState({})
  const [submissionErrors, setSubmissionErrors] = useState({})
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)
  const [selectedCourse, setSelectedCourse] = useState('all')
  const [activeTab, setActiveTab] = useState('recent')

  const courses = useMemo(() => {
    const items = new Map()
    assignments.forEach((assignment) => {
      const course = assignment.course_class?.course
      if (!course) return
      const key = String(course.id ?? course.course_code)
      items.set(key, {
        id: key,
        code: course.course_code || '',
        name: course.course_name || 'Mata Kuliah',
      })
    })
    return [...items.values()].sort((left, right) => left.name.localeCompare(right.name, 'id'))
  }, [assignments])

  const courseAssignments = useMemo(
    () => selectedCourse === 'all'
      ? assignments
      : assignments.filter((assignment) => {
        const course = assignment.course_class?.course
        return String(course?.id ?? course?.course_code) === selectedCourse
      }),
    [assignments, selectedCourse]
  )

  const now = Date.now()
  const hasSubmission = (assignment) => Boolean(assignment.submissions?.[0]?.drive_url || assignment.submissions?.[0]?.file_name)
  const submittedAssignments = courseAssignments.filter(hasSubmission)
  const overdueAssignments = courseAssignments.filter((assignment) => (
    !hasSubmission(assignment) && new Date(assignment.due_at).getTime() < now
  ))
  const recentAssignments = courseAssignments.filter((assignment) => (
    !hasSubmission(assignment) && new Date(assignment.due_at).getTime() >= now
  ))
  const assignmentTabs = {
    all: courseAssignments,
    recent: recentAssignments,
    submitted: submittedAssignments,
    overdue: overdueAssignments,
    tabs: [
      { key: 'recent', label: 'Terbaru', badge: recentAssignments.length },
      { key: 'submitted', label: 'Sudah dikerjakan', badge: submittedAssignments.length },
      { key: 'overdue', label: 'Terlambat', badge: overdueAssignments.length },
      { key: 'all', label: 'Semua tugas', badge: courseAssignments.length },
    ],
  }

  const visibleAssignments = assignmentTabs[activeTab] || assignmentTabs.recent

  useEffect(() => {
    let active = true
    const loadAssignments = async () => {
      setLoading(true)
      setPageError(null)
      try {
        const response = await api.get('/student/assignments')
        if (active) {
          const list = unwrapList(response)
          setAssignments(list)
          setSubmissionDrafts(Object.fromEntries(list.map((assignment) => [
            assignment.id,
            assignment.submissions?.[0]?.drive_url || '',
          ])))
        }
      } catch (error) {
        if (active) setPageError(error)
      } finally {
        if (active) setLoading(false)
      }
    }
    loadAssignments()
    return () => { active = false }
  }, [])

  const submitProjectLink = async (assignment) => {
    const driveUrl = (submissionDrafts[assignment.id] || '').trim()
    setSubmittingId(assignment.id)
    setSubmissionErrors((current) => ({ ...current, [assignment.id]: null }))
    try {
      const response = await api.put(`/student/assignments/${assignment.id}/submission`, { drive_url: driveUrl })
      const updated = unwrapData(response)
      const submission = updated?.submissions?.[0]
      setAssignments((current) => current.map((item) => item.id === assignment.id
        ? { ...item, submissions: submission ? [submission] : item.submissions }
        : item))
      setEditingSubmissionIds((current) => ({ ...current, [assignment.id]: false }))
      if (activeTab === 'recent') setActiveTab('submitted')
      showToast('Link proyek berhasil dikirim.')
    } catch (error) {
      setSubmissionErrors((current) => ({
        ...current,
        [assignment.id]: {
          type: 'link',
          message: getSubmissionErrorMessage(error, 'Link pengumpulan gagal disimpan.'),
        },
      }))
    } finally {
      setSubmittingId(null)
    }
  }

  const submitProjectFile = async (assignment) => {
    const file = selectedFiles[assignment.id]
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase()
    const mimeTypeByExtension = {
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
    const mimeType = mimeTypeByExtension[extension]
    if (!mimeType) {
      setSubmissionErrors((current) => ({
        ...current,
        [assignment.id]: { type: 'file', message: 'Format berkas tidak didukung.' },
      }))
      return
    }
    const maxBytes = extension === 'mp4' ? 500 * 1024 * 1024
      : ['jpg', 'jpeg', 'png', 'webp'].includes(extension) ? 20 * 1024 * 1024 : 50 * 1024 * 1024
    if (file.size > maxBytes) {
      setSubmissionErrors((current) => ({
        ...current,
        [assignment.id]: {
          type: 'file',
          message: `Ukuran ${extension?.toUpperCase()} melewati batas ${Math.round(maxBytes / 1024 / 1024)} MB.`,
        },
      }))
      showToast(`Ukuran ${extension?.toUpperCase()} melewati batas ${Math.round(maxBytes / 1024 / 1024)} MB.`)
      return
    }
    setSubmittingId(assignment.id)
    setSubmissionErrors((current) => ({ ...current, [assignment.id]: null }))
    setUploadProgress((current) => ({ ...current, [assignment.id]: 0 }))
    let uploadId = null
    try {
      const started = unwrapData(await api.post(`/student/assignments/${assignment.id}/submission-uploads`, {
        file_name: file.name,
        mime_type: mimeType,
        size: file.size,
      }))
      uploadId = started.upload_id
      const chunkSize = started.chunk_size
      let offset = started.next_offset || 0
      let completedAssignment = null

      while (offset < file.size) {
        const end = Math.min(offset + chunkSize, file.size)
        const response = await api.put(`/student/submission-uploads/${uploadId}`, file.slice(offset, end), {
          timeout: 1_200_000,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Range': `bytes ${offset}-${end - 1}/${file.size}`,
          },
          onUploadProgress: (event) => {
            const percent = Math.min(99, Math.round(((offset + (event.loaded || 0)) / file.size) * 100))
            setUploadProgress((current) => ({ ...current, [assignment.id]: percent }))
          },
        })
        const result = unwrapData(response)
        if (result?.complete) {
          completedAssignment = result.assignment
          offset = file.size
          break
        }
        offset = Number(result?.next_offset ?? end)
        setUploadProgress((current) => ({ ...current, [assignment.id]: Math.min(99, Math.round((offset / file.size) * 100)) }))
      }
      if (!completedAssignment) throw new Error('Upload belum selesai.')

      const updated = completedAssignment
      const submission = updated?.submissions?.[0]
      setAssignments((current) => current.map((item) => item.id === assignment.id
        ? { ...item, submissions: submission ? [submission] : item.submissions }
        : item))
      setSelectedFiles((current) => ({ ...current, [assignment.id]: null }))
      setEditingSubmissionIds((current) => ({ ...current, [assignment.id]: false }))
      if (activeTab === 'recent') setActiveTab('submitted')
      showToast('Berkas tugas berhasil diunggah.')
    } catch (error) {
      if (uploadId) {
        try { await api.delete(`/student/submission-uploads/${uploadId}`) } catch { /* Session may have expired. */ }
      }
      setSubmissionErrors((current) => ({
        ...current,
        [assignment.id]: {
          type: 'file',
          message: getSubmissionErrorMessage(error, 'Berkas gagal diunggah.'),
        },
      }))
    } finally {
      setSubmittingId(null)
      setUploadProgress((current) => ({ ...current, [assignment.id]: null }))
    }
  }

  const openFile = async (submission, download = false) => {
    try {
      await openAssignmentFile(submission, download)
    } catch {
      showToast('Berkas tugas tidak dapat dibuka.')
    }
  }

  if (loading) return <Card padding="p-0"><SkeletonList rows={5} /></Card>

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-heading text-xl font-semibold text-[#1E293B]">Tugas</h2>
        <p className="text-sm text-[#64748B]">Tugas dari kelas yang KST-nya sudah dikonfirmasi.</p>
      </div>

      {pageError && <AlertBanner error={pageError} onDismiss={() => setPageError(null)} />}

      {assignments.length === 0 ? (
        <Card><EmptyState title="Belum ada tugas" description="Belum ada tugas untuk kelas yang Anda ikuti." /></Card>
      ) : (
        <div className="space-y-4">
          <div className="space-y-3">
            <Field label="Mata kuliah" htmlFor="assignment-course-filter">
              <select
                id="assignment-course-filter"
                value={selectedCourse}
                onChange={(event) => setSelectedCourse(event.target.value)}
                className={`${getControlClass(false)} sm:max-w-sm`}
              >
                <option value="all">Semua mata kuliah</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.code ? `${course.code} · ` : ''}{course.name}
                  </option>
                ))}
              </select>
            </Field>
            <Tabs tabs={assignmentTabs.tabs} activeKey={activeTab} onChange={setActiveTab} />
          </div>

          {visibleAssignments.length === 0 ? (
            <Card>
              <EmptyState
                title={{
                  recent: 'Tidak ada tugas baru',
                  submitted: 'Belum ada tugas yang dikumpulkan',
                  overdue: 'Tidak ada tugas yang terlambat',
                  all: 'Tidak ada tugas',
                }[activeTab] || 'Tidak ada tugas'}
                description={selectedCourse === 'all' ? 'Tidak ada tugas pada kategori ini.' : 'Tidak ada tugas pada mata kuliah ini untuk kategori tersebut.'}
              />
            </Card>
          ) : (
          <div className="space-y-3">
          {visibleAssignments.map((assignment) => {
            const courseClass = assignment.course_class || {}
            const submission = assignment.submissions?.[0] || null
            const isOverdue = new Date(assignment.due_at).getTime() < now
            const submissionError = submissionErrors[assignment.id]
            const fileError = submissionError?.type === 'file' ? submissionError.message : undefined
            const linkError = submissionError?.type === 'link' ? submissionError.message : undefined
            return (
              <Card key={assignment.id} padding="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-medium text-[#4338CA]">
                        {courseClass.course?.course_code || '—'} · Kelas {courseClass.class_code || '—'}
                      </span>
                      {courseClass.semester?.name && <span className="text-xs text-[#64748B]">{courseClass.semester.name}</span>}
                    </div>
                    <h3 className="font-heading text-base font-semibold text-[#1E293B]">{assignment.title}</h3>
                    {assignment.description && <p className="whitespace-pre-line text-sm text-[#64748B]">{assignment.description}</p>}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        Tenggat {formatWibDateTime(assignment.due_at)}
                      </span>
                      <StatusBadge
                        label={isOverdue ? 'Tenggat lewat' : 'Belum lewat tenggat'}
                        tone={isOverdue ? 'rose' : 'emerald'}
                      />
                    </div>
                  </div>
                </div>
                {submission && (
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3" aria-live="polite">
                    {submission.score !== null && submission.score !== undefined ? (
                      <div className="space-y-1.5">
                        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E293B]">
                          <Award className="h-4 w-4 text-[#4338CA]" aria-hidden="true" />Nilai tugas: {Number(submission.score).toLocaleString('id-ID', { maximumFractionDigits: 2 })}
                        </p>
                        {submission.feedback && <p className="whitespace-pre-line text-sm text-[#64748B]">{submission.feedback}</p>}
                      </div>
                    ) : (
                      <p className="text-sm text-[#64748B]">Pengumpulan menunggu penilaian dosen.</p>
                    )}
                  </div>
                )}
                {submission && !editingSubmissionIds[assignment.id] ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {submission.file_name ? (
                      <>
                        <span className="max-w-full truncate text-xs text-[#64748B]">{submission.file_name}</span>
                        {['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(submission.file_mime_type) && (
                          <LoadingButton variant="secondary" size="sm" icon={FileText} onClick={() => openFile(submission)}>
                            Preview
                          </LoadingButton>
                        )}
                        <LoadingButton variant="secondary" size="sm" icon={Download} onClick={() => openFile(submission, true)}>
                          Unduh
                        </LoadingButton>
                      </>
                    ) : (
                      <a href={submission.drive_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[#4338CA]">
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />Buka link pengumpulan
                      </a>
                    )}
                    {!isOverdue && (
                      <LoadingButton variant="secondary" size="sm" icon={FileText} onClick={() => setEditingSubmissionIds((current) => ({ ...current, [assignment.id]: true }))}>
                        Ubah pengumpulan
                      </LoadingButton>
                    )}
                  </div>
                ) : isOverdue ? (
                  <span className="text-xs text-[#64748B]">Tenggat lewat. Pengumpulan tidak dapat diubah.</span>
                ) : (
                  <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); submitProjectFile(assignment) }}>
                      <Field label="Unggah berkas" htmlFor={`assignment-file-${assignment.id}`} error={fileError}>
                        <input
                          id={`assignment-file-${assignment.id}`}
                          type="file"
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp4,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/jpeg,image/png,image/webp,video/mp4"
                          disabled={submittingId === assignment.id}
                          onChange={(event) => setSelectedFiles((current) => ({ ...current, [assignment.id]: event.target.files?.[0] || null }))}
                          className={`${getControlClass(Boolean(fileError))} file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs`}
                        />
                      </Field>
                      <p className="text-xs text-[#64748B]">PDF/DOC/DOCX/PPT/PPTX 50 MB · Gambar 20 MB · MP4 500 MB</p>
                      {uploadProgress[assignment.id] !== null && uploadProgress[assignment.id] !== undefined && (
                        <p className="text-xs text-[#64748B]" role="status">Mengunggah {uploadProgress[assignment.id]}%</p>
                      )}
                      <LoadingButton type="submit" size="sm" icon={Upload} loading={submittingId === assignment.id} disabled={!selectedFiles[assignment.id]}>
                        Unggah
                      </LoadingButton>
                    </form>
                    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); submitProjectLink(assignment) }}>
                    <Field label="Atau kirim link" htmlFor={`assignment-link-${assignment.id}`} error={linkError}>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id={`assignment-link-${assignment.id}`}
                          type="url"
                          required
                          disabled={submittingId === assignment.id}
                          placeholder="https://..."
                          value={submissionDrafts[assignment.id] || ''}
                          onChange={(event) => {
                            setSubmissionDrafts((current) => ({ ...current, [assignment.id]: event.target.value }))
                            setSubmissionErrors((current) => ({ ...current, [assignment.id]: null }))
                          }}
                          className={`${getControlClass(Boolean(linkError))} min-w-0`}
                        />
                        <LoadingButton type="submit" size="sm" loading={submittingId === assignment.id}>
                          {submission ? 'Simpan link' : 'Kirim link'}
                        </LoadingButton>
                      </div>
                    </Field>
                    {editingSubmissionIds[assignment.id] && (
                      <button
                        type="button"
                        disabled={submittingId === assignment.id}
                        onClick={() => {
                          setSubmissionDrafts((current) => ({ ...current, [assignment.id]: submission?.drive_url || '' }))
                          setEditingSubmissionIds((current) => ({ ...current, [assignment.id]: false }))
                          setSubmissionErrors((current) => ({ ...current, [assignment.id]: null }))
                        }}
                        className="text-xs font-medium text-[#64748B] hover:text-[#1E293B]"
                      >
                        Batal
                      </button>
                    )}
                  </form>
                  </div>
                )}
              </Card>
            )
          })}
          </div>
          )}
        </div>
      )}
    </div>
  )
}

export default AssignmentsPage
