import React, { useEffect, useState } from 'react'
import { CalendarDays, Clock3, Menu } from 'lucide-react'

const ROLE_LABELS = {
  admin: 'Admin Akademik',
  lecturer: 'Dosen',
  student: 'Mahasiswa',
}

function getInitials(name) {
  if (!name) return 'U'
  const parts = String(name).trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function Topbar({ title, user, activeSemester, semesterOverride, onOpenMenu }) {
  const [now, setNow] = useState(() => new Date())
  const role = user?.role
  const semester = semesterOverride || activeSemester
  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(now)
  const shortDateLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(now)
  const timeLabel = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Jakarta',
  }).format(now)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const identityCode =
    user?.student?.student_number || user?.lecturer?.lecturer_number || null

  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Buka menu navigasi"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-[#1E293B] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
        >
          <Menu className="h-5 w-5" />
        </button>
        {title && (
          <h1 className="font-heading text-base sm:text-lg font-semibold text-[#1E293B] truncate">
            {title}
          </h1>
        )}
        <div
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-[#64748B] sm:gap-2 sm:px-3 sm:text-xs"
          aria-label={`${dateLabel}, pukul ${timeLabel} WIB`}
        >
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" aria-hidden="true" />
          <span className="hidden sm:inline">{dateLabel}</span>
          <span className="sm:hidden">{shortDateLabel}</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <Clock3 className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" aria-hidden="true" />
          <time dateTime={now.toISOString()} className="whitespace-nowrap font-mono text-[#1E293B]">
            {timeLabel} WIB
          </time>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {semester && (
          <div className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-[#64748B]">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{semester.name}</span>
          </div>
        )}

        <div className="flex items-center gap-2.5 pl-1">
          <div
            key={user?.profile_photo_url || 'initials'}
            className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-[#EEF2FF] text-[#4338CA] text-xs font-semibold shrink-0"
          >
            {user?.profile_photo_url ? (
              <img
                src={user.profile_photo_url}
                alt={user?.name || 'Foto profil'}
                className="h-full w-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                  const fallback = e.currentTarget.nextElementSibling
                  if (fallback) fallback.style.display = 'flex'
                }}
              />
            ) : null}
            <span
              className="h-full w-full items-center justify-center"
              style={{ display: user?.profile_photo_url ? 'none' : 'flex' }}
            >
              {getInitials(user?.name)}
            </span>
          </div>
          <div className="hidden sm:block min-w-0">
            <p className="text-xs font-semibold text-[#1E293B] leading-tight truncate max-w-[160px]">
              {user?.name || user?.username}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              {role === 'student' ? (
                identityCode && (
                  <span className="font-mono text-[11px] text-[#64748B]">
                    {identityCode}
                  </span>
                )
              ) : (
                <>
                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                    {ROLE_LABELS[role] || role}
                  </span>
                  {identityCode && (
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {identityCode}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}

export default Topbar
