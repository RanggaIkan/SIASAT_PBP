import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Clock, MapPin, User } from 'lucide-react'
import api, { unwrapData } from '../../lib/api'
import { DAY_OPTIONS, formatTimeHm } from '../../lib/datetime'
import {
  AlertBanner,
  Card,
  EmptyState,
  LoadingButton,
  SkeletonList,
} from '../../components/ui'

function timeToMinutes(value) {
  const time = formatTimeHm(value)
  const match = time.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

const durationFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 1,
})

export function SchedulePage() {
  const [semester, setSemester] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedDay, setSelectedDay] = useState('Monday')

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await api.get('/student/schedule')
        if (!active) return
        const data = unwrapData(res)
        setSemester(data?.semester || null)
        const list = Array.isArray(data?.items) ? data.items : []
        setItems(list)
        const firstDayWithClass = DAY_OPTIONS.find((d) =>
          list.some(
            (item) =>
              String(item.course_class?.day_of_week || '').toLowerCase() ===
              d.value.toLowerCase()
          )
        )
        if (firstDayWithClass) {
          setSelectedDay(firstDayWithClass.value)
        }
      } catch (err) {
        if (active) setError(err)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  const groupedByDay = useMemo(() => {
    const groups = {}
    for (const day of DAY_OPTIONS) {
      groups[day.value] = []
    }
    for (const item of items) {
      const cls = item.course_class || item
      const rawDay = String(cls.day_of_week || '').toLowerCase()
      const matched = DAY_OPTIONS.find((d) => d.value.toLowerCase() === rawDay)
      if (matched) {
        groups[matched.value].push({
          id: item.id || cls.id,
          course_class_id: item.course_class_id || cls.id,
          class_code: cls.class_code,
          start_time: cls.start_time,
          end_time: cls.end_time,
          room: cls.room,
          course_code: cls.course?.course_code,
          course_name: cls.course?.course_name,
          credits: cls.course?.credits,
          lecturer_name: cls.lecturer?.user?.name,
        })
      }
    }
    for (const key of Object.keys(groups)) {
      groups[key].sort((a, b) =>
        formatTimeHm(a.start_time).localeCompare(formatTimeHm(b.start_time))
      )
    }
    return groups
  }, [items])

  const selectedDayInfo = DAY_OPTIONS.find((day) => day.value === selectedDay)
  const selectedDayItems = groupedByDay[selectedDay] || []
  const selectedDayMinutes = selectedDayItems.reduce((total, course) => {
    const start = timeToMinutes(course.start_time)
    const end = timeToMinutes(course.end_time)
    return start !== null && end !== null && end > start ? total + end - start : total
  }, 0)
  const selectedDayDuration = durationFormatter.format(selectedDayMinutes / 60)

  if (loading) {
    return (
      <Card padding="p-0">
        <SkeletonList rows={5} />
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-heading text-xl font-semibold text-[#1E293B]">
          Jadwal Kuliah Mingguan
        </h2>
        <p className="text-sm text-[#64748B]">
          {semester ? semester.name : 'Jadwal berdasarkan KRS yang telah dikonfirmasi.'}
        </p>
      </div>

      {error && <AlertBanner error={error} />}

      {!error && items.length === 0 ? (
        <Card>
          <EmptyState
            icon={CalendarDays}
            title="Belum ada jadwal kuliah"
            description="Belum ada jadwal. Konfirmasi KRS terlebih dahulu."
            action={
              <Link to="/student/krs">
                <LoadingButton variant="primary">Buka Halaman KRS</LoadingButton>
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="w-full max-w-5xl">
            <div
              className="grid grid-cols-3 gap-2 sm:grid-cols-6"
              role="group"
              aria-label="Pilih hari jadwal"
            >
              {DAY_OPTIONS.map((day) => {
                const dayItems = groupedByDay[day.value] || []
                const isSelected = day.value === selectedDay
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedDay(day.value)}
                    className={`flex min-h-[68px] flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 ${
                      isSelected
                        ? 'border-[#4F46E5] bg-[#4F46E5] text-white shadow-md shadow-indigo-500/15'
                        : 'border-slate-200 bg-white text-[#1E293B] hover:border-indigo-200 hover:bg-indigo-50/50'
                    }`}
                  >
                    <span className="font-heading text-base font-semibold">{day.label}</span>
                    <span
                      className={`mt-0.5 text-sm ${
                        isSelected ? 'text-indigo-100' : 'text-[#64748B]'
                      }`}
                    >
                      {dayItems.length > 0 ? `${dayItems.length} kelas` : 'Libur'}
                    </span>
                  </button>
                )
              })}
            </div>

            <section className="mt-5" aria-label={`Jadwal ${selectedDayInfo?.label || ''}`}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="font-heading text-lg font-semibold text-[#1E293B]">
                  {selectedDayInfo?.label}
                </h3>
                {selectedDayItems.length > 0 && (
                  <>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-sm text-[#475569]">
                      {selectedDayItems.length} kelas
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-sm text-[#475569]">
                      {selectedDayDuration} jam
                    </span>
                  </>
                )}
              </div>

              {selectedDayItems.length === 0 ? (
                <Card padding="p-5" className="text-sm text-[#64748B]">
                  Tidak ada jadwal kuliah.
                </Card>
              ) : (
                <div className="space-y-3">
                  {selectedDayItems.map((course) => (
                    <Link
                      key={course.id}
                      to={`/student/attendance?class_id=${course.course_class_id}`}
                      className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-[transform,border-color,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:border-[#4F46E5] hover:shadow-md hover:ring-2 hover:ring-[#4F46E5]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 motion-reduce:transition-none"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[13px] font-medium text-[#4338CA]">
                              {course.course_code}
                            </span>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-[#1E293B]">
                              Kelas {course.class_code}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-medium text-[#64748B]">
                            {course.credits} SKS
                          </span>
                        </div>

                        <p className="font-heading text-base font-semibold leading-snug text-[#1E293B]">
                          {course.course_name}
                        </p>

                        <div className="space-y-1.5 text-xs text-[#64748B]">
                          <p className="flex items-center gap-2">
                            <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {course.lecturer_name || 'Dosen Pengampu'}
                            </span>
                          </p>
                          <p className="flex items-center gap-2">
                            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="font-mono text-[#1E293B]">
                              {formatTimeHm(course.start_time)}–
                              {formatTimeHm(course.end_time)}
                            </span>
                          </p>
                          <p className="flex items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="font-mono text-[#1E293B]">{course.room}</span>
                          </p>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}

export default SchedulePage
