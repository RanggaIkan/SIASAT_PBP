import { useState } from 'react';
import { Award, BookOpen, CheckCircle2, Eye } from 'lucide-react';
import {
  AlertBanner,
  Card,
  EmptyState,
  Modal,
  Skeleton,
  StatusBadge,
} from '../ui';

/**
 * Reusable KHS / Transcript viewer for Student and Admin monitoring pages.
 * Enforces NFR-06: unpublished grades render '—' and 'Belum Dipublikasikan'.
 *
 * @param {{ data: object|null, loading?: boolean, error?: any }} props
 */
export function TranscriptView({ data, loading = false, error = null }) {
  const [selectedItem, setSelectedItem] = useState(null);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error) {
    return <AlertBanner error={error} />;
  }

  if (!data) {
    return (
      <Card>
        <EmptyState
          icon={BookOpen}
          title="Belum ada data KHS"
          description="Pilih semester untuk melihat Kartu Hasil Studi."
        />
      </Card>
    );
  }

  const items = Array.isArray(data.items) ? data.items : [];
  const summary = data.summary || {};
  const enrolledCredits = Number(summary.total_enrolled_credits ?? 0);
  const publishedCredits = Number(summary.total_published_credits ?? 0);
  const gpa = Number(summary.gpa ?? 0);
  const hasPublished = publishedCredits > 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="md:col-span-1">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#64748B]">
                Indeks Prestasi Semester (IPS)
              </p>
              <p className="mt-2 font-heading text-4xl font-bold tracking-tight text-[#4338CA]">
                {gpa.toFixed(2)}
              </p>
              {!hasPublished && (
                <p className="mt-1.5 text-xs text-[#64748B]">
                  Belum ada nilai terpublikasi
                </p>
              )}
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5]">
              <Award className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#64748B]">
                Total SKS Diambil
              </p>
              <p className="mt-2 font-heading text-2xl font-bold text-[#1E293B]">
                {enrolledCredits}{' '}
                <span className="text-sm font-normal text-[#64748B]">SKS</span>
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                KST terkonfirmasi semester ini
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#64748B]">
              <BookOpen className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#64748B]">
                SKS Terpublikasi
              </p>
              <p className="mt-2 font-heading text-2xl font-bold text-[#1E293B]">
                {publishedCredits}{' '}
                <span className="text-sm font-normal text-[#64748B]">
                  / {enrolledCredits} SKS
                </span>
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Dasar perhitungan IPS
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
        </Card>
      </div>

      <Card
        title="Daftar Nilai Mata Kuliah"
        subtitle={
          data.semester?.name
            ? `${data.semester.name}${data.student?.name ? ` • ${data.student.name}` : ''}`
            : undefined
        }
        padding="p-0"
      >
        {items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={BookOpen}
              title="Belum ada mata kuliah"
              description="Belum ada mata kuliah pada KST terkonfirmasi untuk semester ini."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-[#64748B]">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Kode MK</th>
                  <th className="px-5 py-3.5 font-semibold">Mata Kuliah</th>
                  <th className="px-5 py-3.5 font-semibold">Kelas</th>
                  <th className="px-5 py-3.5 font-semibold text-right">SKS</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Nilai Angka</th>
                  <th className="px-5 py-3.5 font-semibold text-center">Huruf</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Bobot</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const published = item.is_published === true;
                  const scoreText =
                    published && item.score !== null && item.score !== undefined
                      ? Number(item.score).toFixed(2)
                      : '—';
                  const letterText =
                    published && item.grade_letter ? item.grade_letter : '—';
                  const pointText =
                    published &&
                    item.grade_point !== null &&
                    item.grade_point !== undefined
                      ? Number(item.grade_point).toFixed(2)
                      : '—';

                  return (
                    <tr
                      key={item.study_plan_item_id ?? `${item.course_code}-${item.class_code}`}
                      className="transition-colors hover:bg-slate-50/60"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[13px] font-medium text-[#1E293B]">
                        {item.course_code}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-[#1E293B]">
                        {item.course_name}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[13px] text-[#64748B]">
                        {item.class_code}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-[13px] text-[#1E293B]">
                        {item.credits}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-[13px] text-[#1E293B]">
                        {scoreText}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-center font-mono text-[13px] font-semibold text-[#1E293B]">
                        {letterText}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-[13px] text-[#1E293B]">
                        {pointText}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge type="published" value={published} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        {published && (
                          <button
                            type="button"
                            onClick={() => setSelectedItem(item)}
                            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-[#4338CA] hover:bg-[#EEF2FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
                            aria-label={`Lihat rincian nilai ${item.course_name}`}
                          >
                            <Eye className="h-4 w-4" />
                            Detail
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title="Rincian nilai"
        size="lg"
        footer={(
          <button
            type="button"
            onClick={() => setSelectedItem(null)}
            className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-[#1E293B] hover:bg-slate-50"
          >
            Tutup
          </button>
        )}
      >
        {selectedItem && (
          <div className="space-y-4">
            <div>
              <p className="font-semibold text-[#1E293B]">
                {selectedItem.course_code} · {selectedItem.course_name}
              </p>
              <p className="mt-1 text-sm text-[#64748B]">
                {selectedItem.class_code} · Nilai akhir{' '}
                {selectedItem.score === null || selectedItem.score === undefined
                  ? '—'
                  : Number(selectedItem.score).toFixed(2)}{' '}
                ({selectedItem.grade_letter || '—'})
              </p>
            </div>

            {selectedItem.assessment_breakdown?.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-[#64748B]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Tugas / Komponen</th>
                      <th className="px-4 py-3 text-right font-semibold">Nilai</th>
                      <th className="px-4 py-3 text-right font-semibold">Bobot</th>
                      <th className="px-4 py-3 text-right font-semibold">Kontribusi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedItem.assessment_breakdown.map((part, index) => (
                      <tr key={`${part.name}-${index}`}>
                        <td className="px-4 py-3 font-medium text-[#1E293B]">{part.name}</td>
                        <td className="px-4 py-3 text-right font-mono text-[#1E293B]">
                          {part.score === null || part.score === undefined ? 'Belum dinilai' : Number(part.score).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#1E293B]">
                          {Number(part.weight).toFixed(2)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#1E293B]">
                          {part.weighted_score === null || part.weighted_score === undefined
                            ? '—'
                            : Number(part.weighted_score).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-[#64748B]">
                Belum ada komponen penilaian untuk mata kuliah ini.
              </p>
            )}

            {selectedItem.grade_letter !== selectedItem.recommended_grade_letter && (
              <p className="text-sm text-[#64748B]">
                Nilai huruf akhir ditetapkan dosen, berbeda dari rekomendasi sistem ({selectedItem.recommended_grade_letter}).
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default TranscriptView;
