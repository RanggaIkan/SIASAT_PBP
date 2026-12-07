import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Archive,
  CalendarDays,
  Clock,
  Eye,
  MapPin,
  Presentation,
  Users,
} from 'lucide-react';
import api, { unwrapList } from '../../lib/api';
import { formatDayName, formatTimeHm } from '../../lib/datetime';
import {
  AlertBanner,
  Card,
  EmptyState,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

function formatTimeRange(start, end) {
  return `${formatTimeHm(start)}–${formatTimeHm(end)}`;
}

export function LecturerClassesPage({ view = 'overview' }) {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const pageContent = {
    overview: {
      title: 'Kelas Diampu',
      description: 'Pilih kelas paralel untuk melihat peserta dan informasi kelas.',
      action: 'Buka Kelas',
      suffix: '',
    },
    attendance: {
      title: 'Presensi',
      description: 'Pilih kelas untuk mengelola pertemuan dan presensi mahasiswa.',
      action: 'Kelola Presensi',
      suffix: '/attendance',
    },
    grades: {
      title: 'Penilaian Kelas',
      description: 'Pilih kelas untuk mengisi, menerbitkan, atau merevisi nilai.',
      action: 'Kelola Penilaian',
      suffix: '/grades',
    },
  }[view];

  useEffect(() => {
    let active = true;

    async function loadClasses() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get('/lecturer/classes');
        if (!active) return;
        setClasses(unwrapList(res));
      } catch (err) {
        if (active) setError(err);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadClasses();
    return () => {
      active = false;
    };
  }, []);

  const activeClasses = classes.filter((cls) => cls.semester?.is_active === true);
  const archivedClasses = classes.filter((cls) => cls.semester?.is_active !== true);
  const visibleClasses = activeClasses;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-[#1E293B]">
          {pageContent.title}
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          {pageContent.description}
        </p>
      </div>

      {error && <AlertBanner error={error} />}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      ) : activeClasses.length === 0 && (view !== 'overview' || archivedClasses.length === 0) ? (
        <Card>
          <EmptyState
            icon={Presentation}
            title="Belum ada kelas yang diampu"
            description="Anda belum ditugaskan pada kelas paralel manapun untuk semester aktif."
          />
        </Card>
      ) : (
        <div className="space-y-8">
          {visibleClasses.length > 0 && (
            <div>
              {view === 'overview' && archivedClasses.length > 0 && (
                <h2 className="mb-4 font-heading text-lg font-semibold text-[#1E293B]">Semester Aktif</h2>
              )}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {visibleClasses.map((cls) => {
                  const courseCode = cls.course?.course_code ?? cls.course_code ?? '—';
                  const courseName = cls.course?.course_name ?? cls.course_name ?? 'Mata Kuliah';
                  const credits = cls.course?.credits ?? cls.credits;
                  const semesterName = cls.semester?.name ?? cls.semester_name ?? '';
                  const enrolled = Number(cls.enrolled_count ?? 0);
                  const quota = Number(cls.quota ?? 0);

                  return (
                    <Card key={cls.id} className="flex flex-col justify-between transition hover:border-indigo-200">
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[13px] font-medium text-[#1E293B]">
                              {courseCode}
                            </span>
                            <span className="rounded-lg bg-[#EEF2FF] px-2.5 py-1 font-mono text-[13px] font-semibold text-[#4338CA]">
                              Kelas {cls.class_code}
                            </span>
                          </div>
                          {credits !== undefined && credits !== null && (
                            <StatusBadge tone="slate" label={`${credits} SKS`} />
                          )}
                        </div>

                        <div>
                          <h2 className="font-heading text-lg font-semibold text-[#1E293B]">
                            {courseName} {cls.class_code}
                          </h2>
                          {semesterName && (
                            <p className="mt-0.5 text-xs text-[#64748B]">{semesterName}</p>
                          )}
                        </div>

                        <div className="space-y-2 text-sm text-[#64748B]">
                          <div className="flex items-center gap-2">
                            <CalendarDays className="h-4 w-4 text-[#4F46E5]" />
                            <span>{formatDayName(cls.day_of_week)}</span>
                            <span className="text-slate-300">•</span>
                            <Clock className="h-4 w-4 text-[#4F46E5]" />
                            <span className="font-mono text-[13px] text-[#1E293B]">
                              {formatTimeRange(cls.start_time, cls.end_time)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-[#4F46E5]" />
                            <span>Ruang</span>
                            <span className="font-mono text-[13px] text-[#1E293B]">
                              {cls.room || '—'}
                            </span>
                          </div>
                        </div>

                        <div className="pt-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#64748B]">
                              <Users className="h-3.5 w-3.5" />
                              Peserta Terdaftar
                            </span>
                            <span className="font-mono font-semibold text-[#1E293B]">
                              {enrolled}/{quota}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <Link
                          to={`/lecturer/classes/${cls.id}${pageContent.suffix}`}
                          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#EEF2FF] px-4 text-sm font-medium text-[#4338CA] transition hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
                        >
                          {pageContent.action}
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {view === 'overview' && archivedClasses.length > 0 && (
            <section aria-labelledby="archived-classes-title">
              <div className="mb-4 flex items-center gap-2">
                <Archive className="h-5 w-5 text-[#64748B]" />
                <h2 id="archived-classes-title" className="font-heading text-lg font-semibold text-[#1E293B]">Arsip Kelas</h2>
              </div>
              <Card padding="p-0">
                <ul className="divide-y divide-slate-100">
                  {archivedClasses.map((cls) => (
                    <li key={cls.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-mono font-medium text-[#1E293B]">{cls.course?.course_code ?? cls.course_code ?? '—'}</span>
                          <span className="text-[#64748B]">Kelas {cls.class_code}</span>
                        </div>
                        <p className="mt-1 font-medium text-[#1E293B]">{cls.course?.course_name ?? cls.course_name ?? 'Mata Kuliah'}</p>
                        <p className="mt-0.5 text-xs text-[#64748B]">{cls.semester?.name ?? cls.semester_name ?? 'Semester sebelumnya'}</p>
                      </div>
                      <Link
                        to={`/lecturer/classes/${cls.id}`}
                        className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-[#334155] transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
                      >
                        <Eye className="h-4 w-4" />
                        Lihat Anggota
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default LecturerClassesPage;
