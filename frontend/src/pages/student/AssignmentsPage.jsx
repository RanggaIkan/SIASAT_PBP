import React, { useEffect, useMemo, useState } from 'react'
import { Award, CalendarClock, Download, ExternalLink, FileText, Image as ImageIcon, Video, Presentation, LoaderCircle, Paperclip, Send, X } from 'lucide-react'
import api, { unwrapData, unwrapList } from '../../lib/api'
import { downloadDraft, getDraftPreviewUrl, getStudentAssignmentAttachmentPreviewUrl, getStudentAssignmentPreviewUrl, openAssignmentFile, openStudentAssignmentAttachment } from '../../lib/assignmentFiles'
import { formatWibDateTime } from '../../lib/datetime'
import { PdfViewer } from '../../components/ui/PdfViewer'
import {
  AlertBanner,
  Card,
  EmptyState,
  Field,
  LoadingButton,
  Modal,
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

function AttachmentCard({ file, onOpen, onRemove, disabled }) {
  const ext = file.file_name.split('.').pop().toUpperCase()
  const [Icon, color] = file.file_mime_type.startsWith('image/') ? [ImageIcon, 'bg-emerald-50 text-emerald-700']
    : file.file_mime_type.startsWith('video/') ? [Video, 'bg-violet-50 text-violet-700']
    : ext.startsWith('PPT') ? [Presentation, 'bg-orange-50 text-orange-700']
    : ext === 'PDF' ? [FileText, 'bg-red-50 text-red-700'] : [FileText, 'bg-blue-50 text-blue-700']
  return (
    <div className="flex w-full items-center rounded-lg border border-slate-200 bg-white">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left hover:bg-slate-50">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-md ${color}`}><Icon size={23} aria-hidden="true" /></span>
        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{file.file_name}</span>
          <span className="text-xs text-slate-500">{ext} · {Math.max(1, Math.ceil(file.file_size / 1024)).toLocaleString('id-ID')} KB</span>
        </span>
      </button>
      {onRemove && <button type="button" aria-label="Hapus lampiran draf" disabled={disabled} onClick={onRemove} className="mr-1 rounded-md p-2 text-slate-500 hover:bg-slate-100"><X size={16} /></button>}
    </div>
  )
}

export function AssignmentsPage() {
  const { showToast } = useToast()
  const [assignments, setAssignments] = useState([])
  const [submissionDrafts, setSubmissionDrafts] = useState({})
  const [editingSubmissionIds, setEditingSubmissionIds] = useState({})
  const [submittingId, setSubmittingId] = useState(null)
  const [activeUpload, setActiveUpload] = useState(null)
  const [submissionErrors, setSubmissionErrors] = useState({})
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)
  const [selectedCourse, setSelectedCourse] = useState('all')
  const [activeTab, setActiveTab] = useState('recent')
  const [confirmation, setConfirmation] = useState(null)
  const [attachmentModes, setAttachmentModes] = useState({})
  const [preview, setPreview] = useState(null)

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
          setEditingSubmissionIds(Object.fromEntries(list.filter(a => a.file_drafts?.length).map(a => [a.id, true])))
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

  const submitProjectLink = async (assignment, driveUrl) => {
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

  const submitProjectFile = async (assignment, file) => {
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
    if (file.size === 0) {
      setSubmissionErrors(current => ({ ...current, [assignment.id]: { type: 'file', message: 'Berkas kosong.' } }))
      return
    }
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
    const reportProgress = (phase, percent = 0) => {
      setActiveUpload({ assignmentId: assignment.id, name: file.name, phase, percent })
    }
    reportProgress('preparing')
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
      let draft = null

      while (offset < file.size) {
        const start = offset
        reportProgress('uploading', Math.floor(start * 100 / file.size))
        const end = Math.min(start + chunkSize, file.size)
        const response = await api.put(`/student/submission-uploads/${uploadId}`, file.slice(offset, end), {
          timeout: 1_200_000,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Range': `bytes ${offset}-${end - 1}/${file.size}`,
          },
          onUploadProgress: (event) => {
            const bytesSent = start + Math.min(event.loaded, end - start)
            if (bytesSent === file.size) reportProgress('processing')
            else reportProgress('uploading', Math.floor(bytesSent * 100 / file.size))
          },
        })
        const result = unwrapData(response)
        if (result?.complete) {
          draft = result.draft
          offset = file.size
          break
        }
        offset = Number(result?.next_offset ?? end)
      }
      if (!draft) throw new Error('Upload belum selesai.')
      setAssignments(current => current.map(item => item.id === assignment.id ? { ...item, file_drafts: [draft] } : item))
      showToast('Lampiran siap dikumpulkan.')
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
      setActiveUpload(null)
    }
  }

  const finishDraft = async (assignment, draft, discard = false) => {
    setSubmittingId(assignment.id)
    setSubmissionErrors(current => ({ ...current, [assignment.id]: null }))
    try {
      const path = `/student/assignment-file-drafts/${draft.id}`
      let updated = {}
      if (discard) {
        await api.delete(path)
      } else {
        updated = unwrapData(await api.post(`${path}/confirm`))
        setEditingSubmissionIds(current => ({ ...current, [assignment.id]: false }))
        if (activeTab === 'recent') setActiveTab('submitted')
        showToast('Tugas berhasil dikumpulkan.')
      }
      setAssignments(current => current.map(item => item.id === assignment.id ? { ...item, ...updated, file_drafts: [] } : item))
    } catch (error) {
      setSubmissionErrors(current => ({ ...current, [assignment.id]: { type: 'file', message: getSubmissionErrorMessage(error, 'Lampiran gagal diperbarui.') } }))
    } finally {
      setSubmittingId(null)
    }
  }

  const openFile = async (submission, download = false, draft = false) => {
    try {
      if (download) {
        await openAssignmentFile(submission, true)
      } else if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(submission.file_mime_type)) {
        setPreview({ name: submission.file_name, office: submission, draft })
      } else {
        setPreview({ name: submission.file_name, mime: submission.file_mime_type, loading: true })
        const url = await (draft ? getDraftPreviewUrl(submission) : getStudentAssignmentPreviewUrl(submission))
        setPreview(current => current?.loading && current.name === submission.file_name ? { ...current, loading: false, url } : current)
      }
    } catch {
      setPreview(null)
      showToast('Berkas tugas tidak dapat dibuka.')
    }
  }

  const openAssignmentMaterial = async (assignment, download = false) => {
    const name = assignment.attachment_file_name
    const mime = assignment.attachment_file_mime_type
    if (download) {
      try { await openStudentAssignmentAttachment(assignment.id, true) } catch { showToast('Lampiran tugas tidak dapat diunduh.') }
      return
    }
    if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(mime)) {
      setPreview({ name, mime, office: true, assignmentAttachment: assignment })
      return
    }
    setPreview({ name, mime, loading: true })
    try {
      const url = await getStudentAssignmentAttachmentPreviewUrl(assignment)
      setPreview((current) => current?.loading && current.name === name ? { ...current, loading: false, url } : current)
    } catch {
      setPreview(null)
      showToast('Lampiran tugas tidak dapat dibuka.')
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
            const upload = activeUpload?.assignmentId === assignment.id ? activeUpload : null
            const draft = assignment.file_drafts?.[0]
            const mode = draft ? 'file' : attachmentModes[assignment.id] || (submission?.drive_url ? 'link' : 'file')
            const fileError = submissionError?.type === 'file' ? submissionError.message : undefined
            const linkError = submissionError?.type === 'link' ? submissionError.message : undefined
            return (
              <Card key={assignment.id} padding="p-0">
                <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(20rem,38%)]">
                <div className="p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-medium text-[#4338CA]">
                        {courseClass.course?.course_name || courseClass.course?.course_code || '—'} · Kelas {courseClass.class_code || '—'}
                      </span>
                      {courseClass.semester?.name && <span className="text-xs text-[#64748B]">{courseClass.semester.name}</span>}
                    </div>
                    <h3 className="font-heading text-base font-semibold text-[#1E293B]">{assignment.title}</h3>
                    {assignment.description && <p className="whitespace-pre-line text-sm text-[#64748B]">{assignment.description}</p>}
                    {assignment.attachment_file_name && <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
                      <button type="button" title={assignment.attachment_file_name} onClick={() => openAssignmentMaterial(assignment)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-indigo-700 hover:underline">
                        <Paperclip size={16} className="shrink-0" /><span className="truncate">{assignment.attachment_file_name}</span>
                      </button>
                      <button type="button" aria-label={`Unduh ${assignment.attachment_file_name}`} onClick={() => openAssignmentMaterial(assignment, true)} className="rounded-md p-2 text-slate-600 hover:bg-slate-100"><Download size={16} /></button>
                    </div>}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        Tenggat {formatWibDateTime(assignment.due_at)}
                      </span>
                      <StatusBadge
                        label={submission ? 'Dikumpulkan' : isOverdue ? 'Terlambat' : 'Belum dikumpulkan'}
                        tone={submission ? 'emerald' : isOverdue ? 'rose' : 'neutral'}
                      />
                    </div>
                  </div>
                </div>
                </div>
                <section className="min-w-0 border-t border-slate-200 p-5 lg:border-l lg:border-t-0">
                  <h4 className="font-heading font-semibold text-slate-800">Tugas Anda</h4>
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
                        <AttachmentCard file={submission} onOpen={() => openFile(submission)} />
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
                  <div className="mt-3 space-y-3">
                    {!draft && <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
                      {['file', 'link'].map(type => <button key={type} type="button" aria-pressed={mode === type} disabled={submittingId !== null}
                        onClick={() => setAttachmentModes(current => ({ ...current, [assignment.id]: type }))}
                        className={`flex-1 rounded-md py-1.5 text-xs font-semibold ${mode === type ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}>
                        {type === 'file' ? 'Berkas' : 'Link'}
                      </button>)}
                    </div>}
                    {mode === 'file' && <div className="space-y-2">
                      {draft && <AttachmentCard file={draft} onOpen={() => openFile(draft, false, true)} onRemove={() => finishDraft(assignment, draft, true)} disabled={submittingId !== null} />}
                      {!draft && !upload && <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-indigo-300 p-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50 focus-within:ring-2">
                        <Paperclip size={16} aria-hidden="true" /> Tambahkan berkas
                        <input type="file" className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp4"
                          disabled={submittingId !== null} onChange={event => {
                            const file = event.target.files?.[0]
                            event.target.value = ''
                            submitProjectFile(assignment, file)
                          }} />
                      </label>}
                      {!draft && !upload && <p className="text-xs text-slate-500">PDF/Word/PowerPoint 50 MB · Gambar 20 MB · MP4 500 MB</p>}
                      {fileError && <p role="alert" className="text-xs text-red-600">{fileError}</p>}
                      {upload && <div className="flex items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3">
                        <LoaderCircle aria-hidden="true" size={22} className="shrink-0 text-indigo-600 motion-safe:animate-spin" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-800">{upload.name}</p>
                          <div className="mt-1 flex justify-between text-xs text-slate-600">
                            <span role="status">{upload.phase === 'preparing' ? 'Menyiapkan unggahan…' : upload.phase === 'processing' ? 'Memproses berkas…' : 'Mengunggah…'}</span>
                            {upload.phase === 'uploading' && <span className="tabular-nums">{upload.percent}%</span>}
                          </div>
                          {upload.phase === 'uploading' && <div role="progressbar" aria-label={`Mengunggah ${upload.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={upload.percent} className="mt-2 h-1 overflow-hidden rounded-full bg-indigo-100">
                            <div className="h-full origin-left rounded-full bg-indigo-600 motion-safe:transition-transform motion-safe:duration-200" style={{ transform: `scaleX(${upload.percent / 100})` }} />
                          </div>}
                        </div>
                      </div>}
                      {draft && <><p className="text-xs text-slate-600">Draf · Belum dikirim ke dosen</p>
                        <LoadingButton icon={Send} size="sm" disabled={submittingId !== null}
                          onClick={() => setConfirmation({ assignment, draft })}>Kumpulkan tugas</LoadingButton></>}
                    </div>}
                    <form hidden={mode !== 'link'} className="space-y-2" onSubmit={(event) => { event.preventDefault(); setConfirmation({ assignment, link: submissionDrafts[assignment.id].trim() }) }}>
                    <Field label="Link tugas" htmlFor={`assignment-link-${assignment.id}`} error={linkError}>
                      <div className="space-y-2">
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
                        <LoadingButton type="submit" size="sm" loading={submittingId === assignment.id} disabled={submittingId !== null || !submissionDrafts[assignment.id]?.trim()}>
                          Tinjau pengumpulan
                        </LoadingButton>
                      </div>
                    </Field>
                    </form>
                    {editingSubmissionIds[assignment.id] && !draft && (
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
                  </div>
                )}
                </section>
                </div>
              </Card>
            )
          })}
          </div>
          )}
        </div>
      )}
      <Modal isOpen={Boolean(confirmation)} onClose={() => setConfirmation(null)} title={confirmation?.assignment.submissions?.length ? 'Ganti pengumpulan?' : 'Kumpulkan tugas?'}
        footer={<>
          <LoadingButton variant="secondary" onClick={() => setConfirmation(null)}>Kembali</LoadingButton>
          <LoadingButton onClick={() => {
            const { assignment, draft, link } = confirmation
            setConfirmation(null)
            if (draft) finishDraft(assignment, draft)
            else submitProjectLink(assignment, link)
          }}>Kirim ke dosen</LoadingButton>
        </>}>
        {confirmation && <div className="space-y-3">
          <p className="font-semibold text-slate-800">{confirmation.assignment.title}</p>
          <div className="break-words rounded-lg border border-slate-200 p-3 text-sm">{confirmation.draft?.file_name || confirmation.link}</div>
          {confirmation.assignment.submissions?.length > 0 && <p className="text-sm text-slate-600">Lampiran ini akan menggantikan pengumpulan sebelumnya.</p>}
        </div>}
      </Modal>
      <Modal isOpen={Boolean(preview)} onClose={() => setPreview(null)} variant="viewer" title={preview?.name || 'Pratinjau berkas'}>
        {preview?.loading ? <div className="flex h-full items-center justify-center text-sm text-white/70">Memuat berkas...</div>
          : preview?.office ? <div className="grid h-full place-content-center justify-items-center gap-3 text-white">
              <FileText size={32} /><p>Unduh dokumen untuk membukanya.</p>
              <LoadingButton onClick={() => (preview.assignmentAttachment ? openStudentAssignmentAttachment(preview.assignmentAttachment.id, true) : preview.draft ? downloadDraft(preview.office) : openAssignmentFile(preview.office, true)).catch(() => showToast('Unduhan gagal.'))}>Unduh berkas</LoadingButton>
            </div>
          : preview?.mime === 'application/pdf' ? <PdfViewer url={preview.url} filename={preview.name} />
            : preview?.mime === 'video/mp4' ? <video controls playsInline src={preview.url} aria-label={preview.name} className="h-full w-full object-contain" />
            : preview?.url ? <img alt={preview.name} src={preview.url} className="h-full w-full object-contain" /> : null}
      </Modal>
    </div>
  )
}

export default AssignmentsPage
