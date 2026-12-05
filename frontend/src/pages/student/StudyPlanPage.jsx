import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { Link } from 'react-router-dom'
import api, { unwrapData } from '../../lib/api'
import { formatDayName, formatTimeHm } from '../../lib/datetime'
import { useAuth } from '../../context/AuthContext'
import { StudyPlanPrintCard } from '../../components/academic/StudyPlanPrintCard'
import {
  AlertBanner,
  Card,
  DataTable,
  EmptyState,
  LoadingButton,
  SkeletonList,
  StatusBadge,
} from '../../components/ui'

export function StudyPlanPage() {
  const { user } = useAuth()
  const [semester, setSemester] = useState(null)
  const [studyPlan, setStudyPlan] = useState(null)
  const [maxCredits, setMaxCredits] = useState(user?.student?.max_credits ?? 24)
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)

  const fetchStudyPlan = useCallback(async () => {
    setLoading(true)
    setPageError(null)
    try {
      const response = await api.get('/student/study-plan')
      const data = unwrapData(response)
      setSemester(data?.semester || null)
      setStudyPlan(data?.study_plan || null)
      setMaxCredits(Number(data?.max_credits || user?.student?.max_credits || 24))
    } catch (error) {
      setPageError(error)
    } finally {
      setLoading(false)
    }
  }, [user?.student?.max_credits])

  useEffect(() => {
    fetchStudyPlan()
  }, [fetchStudyPlan])

  const items = useMemo(
    () => (Array.isArray(studyPlan?.items) ? studyPlan.items : []),
    [studyPlan]
  )
  const courseClasses = useMemo(
    () => items.map((item) => item.course_class).filter(Boolean),
    [items]
  )
  const totalCredits = Number(
    studyPlan?.total_credits ??
      courseClasses.reduce((sum, courseClass) => sum + Number(courseClass.course?.credits || 0), 0)
  )
  const isConfirmed = studyPlan?.status === 'confirmed'

  const handlePrint = () => {
    const previousTitle = document.title
    const studentNumber = String(user?.student?.student_number || 'mahasiswa')
    const safeStudentNumber = studentNumber.replace(/[^\p{L}\p{N}_-]+/gu, '_')
    const restoreTitle = () => {
      document.title = previousTitle
      window.removeEventListener('afterprint', restoreTitle)
    }

    document.title = `KRS_${safeStudentNumber}`
    window.addEventListener('afterprint', restoreTitle, { once: true })
    window.print()
  }

  const columns = [
    {
      key: 'course',
      label: 'Mata Kuliah',
      className: 'min-w-[220px]',
      render: (courseClass) => (
        <div>
          <span className="font-mono text-xs font-medium text-[#4338CA]">
            {courseClass.course?.course_code || '—'}
          </span>
          <p className="mt-0.5 font-medium">{courseClass.course?.course_name || '—'}</p>
        </div>
      ),
    },
    {
      key: 'class_code',
      label: 'Kelas',
      className: 'whitespace-nowrap',
      render: (courseClass) => `Kelas ${courseClass.class_code || '—'}`,
    },
    {
      key: 'credits',
      label: 'SKS',
      align: 'center',
      className: 'whitespace-nowrap',
      render: (courseClass) => `${Number(courseClass.course?.credits || 0)} SKS`,
    },
    {
      key: 'lecturer',
      label: 'Dosen Pengampu',
      className: 'min-w-[170px]',
      render: (courseClass) => courseClass.lecturer?.user?.name || '—',
    },
    {
      key: 'schedule',
      label: 'Jadwal',
      className: 'min-w-[175px] whitespace-nowrap',
      render: (courseClass) => (
        <>
          {formatDayName(courseClass.day_of_week)},{' '}
          <span className="font-mono text-xs">
            {formatTimeHm(courseClass.start_time)}–{formatTimeHm(courseClass.end_time)}
          </span>
        </>
      ),
    },
    {
      key: 'room',
      label: 'Ruang',
      className: 'whitespace-nowrap',
      render: (courseClass) => courseClass.room || '—',
    },
  ]

  if (loading) {
    return (
      <Card padding="p-0">
        <SkeletonList rows={5} />
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      {pageError && <AlertBanner error={pageError} onDismiss={() => setPageError(null)} />}

      {studyPlan && (
        <StudyPlanPrintCard
          studyPlan={studyPlan}
          semester={semester}
          student={user?.student}
          studentName={user?.name}
        />
      )}

      <Card padding="p-0" className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4338CA]">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-heading text-lg font-semibold text-[#1E293B]">Kartu Studi Tetap</h2>
              <p className="mt-1 text-sm text-[#64748B]">{semester?.name || 'Belum ada semester aktif'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {studyPlan && <StatusBadge type="studyPlan" value={studyPlan.status} />}
            {isConfirmed && (
              <LoadingButton variant="primary" size="sm" icon={Download} onClick={handlePrint}>
                Unduh PDF
              </LoadingButton>
            )}
          </div>
        </div>

        {courseClasses.length > 0 ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 px-5 py-3 text-sm">
              <span className="text-[#64748B]">{courseClasses.length} mata kuliah</span>
              <span className="font-semibold text-[#1E293B]">
                Total {totalCredits} / {maxCredits} SKS
              </span>
            </div>
            <DataTable columns={columns} rows={courseClasses} />
          </>
        ) : (
          <div className="px-5 py-10">
            <EmptyState
              title="Kartu Studi Tetap belum tersedia"
              description="Pilih mata kuliah dan simpan draft KST untuk melihat daftar kelas di sini."
            />
            <div className="mt-4 flex justify-center">
              <Link
                to="/student/krs"
                className="inline-flex h-9 items-center rounded-xl bg-[#EEF2FF] px-4 text-sm font-medium text-[#4338CA] transition hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
              >
                Ambil Mata Kuliah
              </Link>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

export default StudyPlanPage
