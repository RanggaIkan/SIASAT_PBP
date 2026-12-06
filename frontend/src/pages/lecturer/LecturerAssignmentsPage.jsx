import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Award, CalendarClock, ChevronDown, ClipboardList, Download, ExternalLink, FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import api, { unwrapData, unwrapList } from '../../lib/api'
import { getLecturerAssignmentPreviewUrl, openLecturerAssignmentFile } from '../../lib/assignmentFiles'
import { parseApiError } from '../../lib/apiError'
import { formatWibDateTime, fromWibInputValue, toWibInputValue } from '../../lib/datetime'
import { preventInvalidNumericKey, preventInvalidNumericPaste } from '../../lib/numericInput'
import { PdfViewer } from '../../components/ui/PdfViewer'
import {
  AlertBanner,
  Card,
  EmptyState,
  Field,
  LoadingButton,
  Modal,
  SkeletonList,
  getControlClass,
  useToast,
} from '../../components/ui'

const EMPTY_FORM = { title: '', description: '', due_date: '', due_hour: '23', due_minute: '59', assessment_component_id: '' }
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'))
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, '0'))

export function LecturerAssignmentsPage() {
  const { showToast } = useToast()
  const [classes, setClasses] = useState([])
  const [selectedClassId, setSelectedClassId] = useState('')
  const [assignments, setAssignments] = useState([])
  const [assessmentComponents, setAssessmentComponents] = useState([])
  const [loadingClasses, setLoadingClasses] = useState(true)
  const [loadingAssignments, setLoadingAssignments] = useState(false)
  const [pageError, setPageError] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingAssignment, setEditingAssignment] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [gradingSubmission, setGradingSubmission] = useState(null)
  const [gradeForm, setGradeForm] = useState({ score: '', feedback: '' })
  const [gradeError, setGradeError] = useState(null)
  const [savingGrade, setSavingGrade] = useState(false)
  const [dueDateError, setDueDateError] = useState('')
  const [preview, setPreview] = useState(null)
  const nowWibInput = toWibInputValue(new Date().toISOString())
  const minDueDate = nowWibInput.slice(0, 10)
  const minDueTime = nowWibInput.slice(11, 16)

  const selectedClass = useMemo(
    () => classes.find((item) => String(item.id) === String(selectedClassId)) || null,
    [classes, selectedClassId]
  )
  const fieldErrors = formError ? parseApiError(formError).fieldErrors : {}
  const gradeFieldErrors = gradeError ? parseApiError(gradeError).fieldErrors : {}

  useEffect(() => {
    let active = true
    const loadClasses = async () => {
      setLoadingClasses(true)
      setPageError(null)
      try {
        const response = await api.get('/lecturer/classes')
        if (!active) return
        const list = unwrapList(response)
        setClasses(list)
        setSelectedClassId((current) =>
          list.some((item) => String(item.id) === String(current))
            ? current
            : String(list[0]?.id || '')
        )
      } catch (error) {
        if (active) setPageError(error)
      } finally {
        if (active) setLoadingClasses(false)
      }
    }
    loadClasses()
    return () => { active = false }
  }, [])

  const fetchAssignments = useCallback(async () => {
    if (!selectedClassId) {
      setAssignments([])
      return
    }
    setLoadingAssignments(true)
    setPageError(null)
    try {
      const response = await api.get(`/lecturer/classes/${selectedClassId}/assignments`)
      const payload = unwrapData(response)
      setAssignments(Array.isArray(payload?.assignments) ? payload.assignments : [])
      setAssessmentComponents(Array.isArray(payload?.assessment_components) ? payload.assessment_components : [])
    } catch (error) {
      setPageError(error)
    } finally {
      setLoadingAssignments(false)
    }
  }, [selectedClassId])

  useEffect(() => {
    fetchAssignments()
  }, [fetchAssignments])

  const openCreate = () => {
    setEditingAssignment(null)
    const defaultDue = toWibInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString())
    const nextTaskComponent = assessmentComponents.find((component) =>
      /^Tugas\s+\d+$/i.test(component.name.trim()) && !component.assignment_id
    )
    setForm({
      ...EMPTY_FORM,
      due_date: defaultDue.slice(0, 10),
      due_hour: '23',
      due_minute: '59',
      assessment_component_id: nextTaskComponent ? String(nextTaskComponent.id) : '',
    })
    setFormError(null)
    setDueDateError('')
    setModalOpen(true)
  }

  const openEdit = (assignment) => {
    setEditingAssignment(assignment)
    setForm({
      title: assignment.title || '',
      description: assignment.description || '',
      assessment_component_id: assignment.assessment_component_id ? String(assignment.assessment_component_id) : '',
      due_date: toWibInputValue(assignment.due_at).slice(0, 10),
      due_hour: toWibInputValue(assignment.due_at).slice(11, 13),
      due_minute: toWibInputValue(assignment.due_at).slice(14, 16),
    })
    setFormError(null)
    setDueDateError('')
    setModalOpen(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const dueAt = fromWibInputValue(`${form.due_date}T${form.due_hour}:${form.due_minute}`)
    if (!dueAt || new Date(dueAt).getTime() <= Date.now()) {
      setDueDateError('Pilih tenggat pada waktu yang akan datang.')
      return
    }
    setSaving(true)
    setFormError(null)
    setDueDateError('')
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      due_at: dueAt,
      assessment_component_id: form.assessment_component_id ? Number(form.assessment_component_id) : null,
    }
    try {
      if (editingAssignment) {
        await api.put(`/lecturer/assignments/${editingAssignment.id}`, payload)
        showToast('Tugas berhasil diperbarui.')
      } else {
        await api.post(`/lecturer/classes/${selectedClassId}/assignments`, payload)
        showToast('Tugas berhasil dibuat.')
      }
      setModalOpen(false)
      await fetchAssignments()
    } catch (error) {
      setFormError(error)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.delete(`/lecturer/assignments/${deleteTarget.id}`)
      showToast('Tugas berhasil dihapus.')
      setDeleteTarget(null)
      await fetchAssignments()
    } catch (error) {
      setPageError(error)
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  const openGrade = (submission) => {
    setGradingSubmission(submission)
    setGradeForm({
      score: submission.score ?? '',
      feedback: submission.feedback || '',
    })
    setGradeError(null)
  }

  const handleGradeSubmit = async (event) => {
    event.preventDefault()
    if (!gradingSubmission) return

    setSavingGrade(true)
    setGradeError(null)
    try {
      await api.put(`/lecturer/assignment-submissions/${gradingSubmission.id}/grade`, {
        score: Number(gradeForm.score),
        feedback: gradeForm.feedback.trim() || null,
      })
      showToast('Nilai tugas berhasil disimpan.')
      setGradingSubmission(null)
      await fetchAssignments()
    } catch (error) {
      setGradeError(error)
    } finally {
      setSavingGrade(false)
    }
  }

  const openFile = async (submission, download = false) => {
    try {
      if (download) {
        await openLecturerAssignmentFile(submission, true)
      } else {
        setPreview({ id: submission.id, name: submission.file_name, mime: submission.file_mime_type, loading: true })
        const url = await getLecturerAssignmentPreviewUrl(submission)
        setPreview(current => current?.id === submission.id ? { ...current, loading: false, url } : current)
      }
    } catch {
      setPreview(null)
      showToast('Berkas tugas tidak dapat dibuka.')
    }
  }

  if (loadingClasses) return <Card padding="p-0"><SkeletonList rows={4} /></Card>

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-heading text-xl font-semibold text-[#1E293B]">Pengelolaan Tugas</h2>
          <p className="text-sm text-[#64748B]">{selectedClass?.course?.course_name || 'Pilih kelas yang diampu'}</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            value={selectedClassId}
            onChange={(event) => setSelectedClassId(event.target.value)}
            className={`${getControlClass(false)} sm:min-w-72`}
            disabled={classes.length === 0}
            aria-label="Pilih kelas"
          >
            {classes.map((courseClass) => (
              <option key={courseClass.id} value={courseClass.id}>
                {courseClass.course?.course_code} · {courseClass.course?.course_name} · Kelas {courseClass.class_code}
              </option>
            ))}
          </select>
          <LoadingButton icon={Plus} disabled={!selectedClassId} onClick={openCreate}>
            Tambah Tugas
          </LoadingButton>
        </div>
      </div>

      {pageError && <AlertBanner error={pageError} onDismiss={() => setPageError(null)} />}

      {!selectedClass ? (
        <Card><EmptyState title="Belum ada kelas diampu" description="Tugas dapat dibuat setelah kelas ditetapkan kepada Anda." /></Card>
      ) : loadingAssignments ? (
        <Card padding="p-0"><SkeletonList rows={3} /></Card>
      ) : assignments.length === 0 ? (
        <Card><EmptyState title="Belum ada tugas" description="Belum ada tugas untuk kelas ini." /></Card>
      ) : (
        <div className="space-y-3">
          {assignments.map((assignment) => {
            const submissions = assignment.submissions || []
            const pending = submissions.filter(item => item.score == null).length
            return (
              <Card key={assignment.id} padding="p-0">
                <div className="flex flex-wrap items-start justify-between gap-4 p-5">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700"><ClipboardList size={20} aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <h3 className="break-words font-heading text-lg font-semibold text-slate-800">{assignment.title}</h3>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600"><CalendarClock size={14} /> Tenggat {formatWibDateTime(assignment.due_at)}</p>
                      {assignment.description && <p className="mt-3 whitespace-pre-line break-words text-sm text-slate-600">{assignment.description}</p>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <LoadingButton variant="secondary" size="sm" icon={Pencil} onClick={() => openEdit(assignment)}>Ubah</LoadingButton>
                    <LoadingButton variant="danger" size="sm" icon={Trash2} onClick={() => setDeleteTarget(assignment)}>Hapus</LoadingButton>
                  </div>
                </div>
                {submissions.length === 0 ? (
                  <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">Belum ada pengumpulan.</p>
                ) : (
                  <details className="group border-t border-slate-200">
                    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-b-xl px-5 py-3 hover:bg-slate-50 focus-visible:outline-indigo-600">
                      <ChevronDown size={16} aria-hidden="true" className="-rotate-90 text-slate-500 group-open:rotate-0" />
                      <span className="text-sm font-semibold text-slate-800">Pengumpulan ({submissions.length})</span>
                      <span className="ml-auto text-right text-xs text-slate-600">{pending ? `${pending} belum dinilai` : 'Semua sudah dinilai'}</span>
                    </summary>
                    <ul className="divide-y divide-slate-100 border-t border-slate-100 px-5">
                      {submissions.map(submission => {
                        const student = submission.student
                        const hasGrade = submission.score != null
                        const canPreview = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(submission.file_mime_type)
                        return (
                          <li key={submission.id} className="grid items-center gap-x-5 gap-y-3 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-slate-800">{student?.user?.name || 'Mahasiswa'}</p>
                              <p className="text-xs text-slate-500">{student?.student_number}</p>
                            </div>
                            {submission.file_name ? (
                              <div className="flex min-w-0 items-center gap-1 rounded-lg border border-slate-200">
                                <button type="button" title={submission.file_name} onClick={() => openFile(submission, !canPreview)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-2 text-left text-sm text-indigo-700 hover:bg-indigo-50">
                                  <FileText size={18} className="shrink-0" /><span className="truncate">{submission.file_name}</span>
                                </button>
                                {canPreview && <button type="button" title="Unduh berkas" aria-label={`Unduh ${submission.file_name}`} onClick={() => openFile(submission, true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Download size={16} /></button>}
                              </div>
                            ) : (
                              <a href={submission.drive_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-indigo-700 hover:underline"><ExternalLink size={16} /> Buka link pengumpulan</a>
                            )}
                            <div className="flex items-center justify-between gap-3">
                              <span className={`text-xs font-semibold ${hasGrade ? 'text-emerald-700' : 'text-amber-700'}`}>{hasGrade ? `Nilai ${Number(submission.score).toLocaleString('id-ID')}` : 'Belum dinilai'}</span>
                              <LoadingButton variant={hasGrade ? 'secondary' : 'primary'} size="sm" icon={Award} onClick={() => openGrade(submission)}>{hasGrade ? 'Ubah nilai' : 'Beri nilai'}</LoadingButton>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </details>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        dismissible={!saving}
        title={editingAssignment ? 'Ubah Tugas' : 'Tambah Tugas'}
        size="lg"
        footer={<>
          <LoadingButton variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</LoadingButton>
          <LoadingButton variant="primary" loading={saving} loadingText="Menyimpan..." onClick={() => document.getElementById('assignment-form')?.requestSubmit()}>Simpan Tugas</LoadingButton>
        </>}
      >
        <form id="assignment-form" className="space-y-4" onSubmit={handleSubmit}>
          {formError && <AlertBanner error={formError} onDismiss={() => setFormError(null)} />}
          <Field label="Judul tugas" htmlFor="assignment-title" required error={fieldErrors.title?.[0]}>
            <input id="assignment-title" required maxLength={180} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className={getControlClass(Boolean(fieldErrors.title))} />
          </Field>
          <Field label="Deskripsi" htmlFor="assignment-description" error={fieldErrors.description?.[0]}>
            <textarea id="assignment-description" rows={4} maxLength={5000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className={getControlClass(Boolean(fieldErrors.description))} />
          </Field>
          <Field
            label="Komponen nilai"
            htmlFor="assignment-component"
            error={fieldErrors.assessment_component_id?.[0]}
            helper={assessmentComponents.length > 0
              ? 'Skor tugas masuk ke komponen ini. Bobot diatur di Penilaian Kelas.'
              : 'Atur komponen di Penilaian Kelas.'}
          >
            <select
              id="assignment-component"
              value={form.assessment_component_id}
              onChange={(event) => setForm((current) => ({ ...current, assessment_component_id: event.target.value }))}
              className={getControlClass(Boolean(fieldErrors.assessment_component_id))}
              disabled={Boolean(editingAssignment?.submissions?.some((submission) => submission.score !== null && submission.score !== undefined))}
            >
              <option value="">Tanpa komponen</option>
              {assessmentComponents.map((component) => {
                const isUsedByAnotherAssignment = component.assignment_id
                  && Number(component.assignment_id) !== Number(editingAssignment?.id)
                return (
                  <option key={component.id} value={component.id} disabled={Boolean(isUsedByAnotherAssignment)}>
                    {component.name} · {component.weight}%{isUsedByAnotherAssignment ? ' · sudah dipakai' : ''}
                  </option>
                )
              })}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tanggal tenggat" htmlFor="assignment-due-date" required error={dueDateError || fieldErrors.due_at?.[0]}>
              <input id="assignment-due-date" type="date" required min={minDueDate} value={form.due_date} onChange={(event) => { setForm((current) => ({ ...current, due_date: event.target.value })); setDueDateError('') }} className={getControlClass(Boolean(dueDateError || fieldErrors.due_at))} />
            </Field>
            <Field label="Jam tenggat (WIB)" htmlFor="assignment-due-hour" required error={dueDateError ? undefined : fieldErrors.due_at?.[0]}>
              <div className="flex items-center gap-2">
                <select
                  id="assignment-due-hour"
                  aria-label="Jam"
                  required
                  value={form.due_hour}
                  onChange={(event) => { setForm((current) => ({ ...current, due_hour: event.target.value })); setDueDateError('') }}
                  className={getControlClass(Boolean(dueDateError || fieldErrors.due_at))}
                >
                  {HOUR_OPTIONS.map((hour) => <option key={hour} value={hour}>{hour}</option>)}
                </select>
                <span aria-hidden="true" className="font-semibold text-[#64748B]">:</span>
                <select
                  aria-label="Menit"
                  required
                  value={form.due_minute}
                  onChange={(event) => { setForm((current) => ({ ...current, due_minute: event.target.value })); setDueDateError('') }}
                  className={getControlClass(Boolean(dueDateError || fieldErrors.due_at))}
                >
                  {MINUTE_OPTIONS.map((minute) => <option key={minute} value={minute}>{minute}</option>)}
                </select>
              </div>
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(gradingSubmission)}
        onClose={() => !savingGrade && setGradingSubmission(null)}
        dismissible={!savingGrade}
        title="Nilai tugas mahasiswa"
        size="md"
        footer={<>
          <LoadingButton variant="secondary" disabled={savingGrade} onClick={() => setGradingSubmission(null)}>Batal</LoadingButton>
          <LoadingButton type="submit" form="assignment-grade-form" variant="primary" loading={savingGrade} loadingText="Menyimpan...">Simpan nilai</LoadingButton>
        </>}
      >
        <form id="assignment-grade-form" className="space-y-4" onSubmit={handleGradeSubmit}>
          {gradeError && <AlertBanner error={gradeError} onDismiss={() => setGradeError(null)} />}
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-[#475569]">
            {gradingSubmission?.student?.user?.name || gradingSubmission?.student?.student_number || 'Mahasiswa'}
          </div>
          <Field label="Nilai (0–100)" htmlFor="assignment-grade-score" required error={gradeFieldErrors.score?.[0]}>
            <input
              id="assignment-grade-score"
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              step="0.01"
              required
              value={gradeForm.score}
              onKeyDown={(event) => preventInvalidNumericKey(event, { allowDecimal: true })}
              onPaste={(event) => preventInvalidNumericPaste(event, { allowDecimal: true })}
              onChange={(event) => setGradeForm((current) => ({ ...current, score: event.target.value }))}
              className={getControlClass(Boolean(gradeFieldErrors.score))}
            />
          </Field>
          <Field label="Umpan balik" htmlFor="assignment-grade-feedback" error={gradeFieldErrors.feedback?.[0]}>
            <textarea
              id="assignment-grade-feedback"
              rows={4}
              maxLength={5000}
              value={gradeForm.feedback}
              onChange={(event) => setGradeForm((current) => ({ ...current, feedback: event.target.value }))}
              className={getControlClass(Boolean(gradeFieldErrors.feedback))}
            />
          </Field>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        dismissible={!deleting}
        size="sm"
        title="Hapus tugas?"
        footer={<>
          <LoadingButton variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Batal</LoadingButton>
          <LoadingButton variant="danger" loading={deleting} loadingText="Menghapus..." onClick={handleDelete}>Hapus</LoadingButton>
        </>}
      >
        <p className="text-sm text-[#64748B]">Tugas “{deleteTarget?.title}” akan dihapus dari kelas ini.</p>
      </Modal>

      <Modal isOpen={Boolean(preview)} onClose={() => setPreview(null)} variant="viewer" title={preview?.name || 'Pratinjau berkas'}>
        {preview?.loading ? <div className="flex h-full items-center justify-center text-sm text-white/70">Memuat berkas...</div>
          : preview?.mime === 'application/pdf' ? <PdfViewer url={preview.url} filename={preview.name} />
            : preview?.mime === 'video/mp4' ? <video controls playsInline src={preview.url} className="h-full w-full object-contain" />
            : preview?.url ? <img alt={preview.name} src={preview.url} className="h-full w-full object-contain" /> : null}
      </Modal>
    </div>
  )
}

export default LecturerAssignmentsPage
