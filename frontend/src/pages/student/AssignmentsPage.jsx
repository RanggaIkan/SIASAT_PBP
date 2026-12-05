import React, { useEffect, useMemo, useState } from 'react'
import { Award, CalendarClock, ExternalLink, FileText } from 'lucide-react'
import api, { unwrapData, unwrapList } from '../../lib/api'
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

export function AssignmentsPage() {
  const { showToast } = useToast()
  const [assignments, setAssignments] = useState([])
  const [submissionDrafts, setSubmissionDrafts] = useState({})
  const [editingSubmissionIds, setEditingSubmissionIds] = useState({})
  const [submittingId, setSubmittingId] = useState(null)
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
  const submittedAssignments = courseAssignments.filter((assignment) => Boolean(assignment.submissions?.[0]?.drive_url))
  const overdueAssignments = courseAssignments.filter((assignment) => (
    !assignment.submissions?.[0]?.drive_url && new Date(assignment.due_at).getTime() < now
  ))
  const recentAssignments = courseAssignments.filter((assignment) => (
    !assignment.submissions?.[0]?.drive_url && new Date(assignment.due_at).getTime() >= now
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
      setSubmissionErrors((current) => ({ ...current, [assignment.id]: error }))
    } finally {
      setSubmittingId(null)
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
                {assignment.submissions?.[0]?.drive_url && !editingSubmissionIds[assignment.id] ? (
                  <div className="w-full shrink-0 space-y-2 sm:max-w-sm">
                    <a href={assignment.submissions[0].drive_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-[#4338CA]">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />Buka link proyek
                    </a>
                    {!isOverdue && (
                      <div>
                        <LoadingButton
                          variant="secondary"
                          size="sm"
                          icon={FileText}
                          disabled={submittingId === assignment.id}
                          onClick={() => setEditingSubmissionIds((current) => ({ ...current, [assignment.id]: true }))}
                        >
                          Ubah link
                        </LoadingButton>
                      </div>
                    )}
                  </div>
                ) : isOverdue ? (
                  <span className="text-xs text-[#64748B]">Tenggat lewat. Link tidak dapat dikirim.</span>
                ) : (
                  <form className="w-full shrink-0 space-y-2 sm:max-w-sm" onSubmit={(event) => { event.preventDefault(); submitProjectLink(assignment) }}>
                    <Field label="Link proyek di Google Drive" htmlFor={`assignment-link-${assignment.id}`} error={submissionErrors[assignment.id] ? 'Masukkan link Google Drive atau Google Docs.' : undefined}>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id={`assignment-link-${assignment.id}`}
                          type="url"
                          required
                          disabled={submittingId === assignment.id}
                          placeholder="https://drive.google.com/..."
                          value={submissionDrafts[assignment.id] || ''}
                          onChange={(event) => {
                            setSubmissionDrafts((current) => ({ ...current, [assignment.id]: event.target.value }))
                            setSubmissionErrors((current) => ({ ...current, [assignment.id]: null }))
                          }}
                          className={`${getControlClass(Boolean(submissionErrors[assignment.id]))} min-w-0`}
                        />
                        <LoadingButton type="submit" size="sm" loading={submittingId === assignment.id}>
                          {editingSubmissionIds[assignment.id] ? 'Simpan' : 'Kirim'}
                        </LoadingButton>
                      </div>
                    </Field>
                    {editingSubmissionIds[assignment.id] ? (
                      <button
                        type="button"
                        disabled={submittingId === assignment.id}
                        onClick={() => {
                          setSubmissionDrafts((current) => ({ ...current, [assignment.id]: assignment.submissions?.[0]?.drive_url || '' }))
                          setEditingSubmissionIds((current) => ({ ...current, [assignment.id]: false }))
                          setSubmissionErrors((current) => ({ ...current, [assignment.id]: null }))
                        }}
                        className="text-xs font-medium text-[#64748B] hover:text-[#1E293B]"
                      >
                        Batal
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-[#64748B]">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />Belum ada link proyek
                      </span>
                    )}
                  </form>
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
