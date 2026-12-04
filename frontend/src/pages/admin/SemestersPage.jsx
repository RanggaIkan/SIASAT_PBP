import React, { useCallback, useEffect, useState } from 'react'
import { CalendarCheck, CalendarX, Pencil, Plus, Trash2 } from 'lucide-react'
import api, { unwrapList } from '../../lib/api'
import { parseApiError } from '../../lib/apiError'
import {
  formatDayName,
  formatWibDateTime,
  fromWibInputValue,
  getKrsPeriodStatus,
  toWibInputValue,
} from '../../lib/datetime'
import { useAuth } from '../../context/AuthContext'
import {
  AlertBanner,
  Card,
  DataTable,
  DeleteConfirmModal,
  Field,
  LoadingButton,
  Modal,
  StatusBadge,
  getControlClass,
  useToast,
} from '../../components/ui'

const EMPTY_FORM = {
  code: '',
  name: '',
  enrollment_start_at: '',
  enrollment_end_at: '',
  enrollment_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  enrollment_daily_start_time: '08:00',
  enrollment_daily_end_time: '16:00',
  open_class_ids: [],
  is_active: false,
}

const KRS_DAYS = [
  { value: 'Monday', label: 'Senin' },
  { value: 'Tuesday', label: 'Selasa' },
  { value: 'Wednesday', label: 'Rabu' },
  { value: 'Thursday', label: 'Kamis' },
  { value: 'Friday', label: 'Jumat' },
  { value: 'Saturday', label: 'Sabtu' },
  { value: 'Sunday', label: 'Minggu' },
]

export function SemestersPage() {
  const { showToast } = useToast()
  const { refreshSemester } = useAuth()

  const [semesters, setSemesters] = useState([])
  const [classOptions, setClassOptions] = useState([])
  const [loadingClassOptions, setLoadingClassOptions] = useState(false)
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const fetchSemesters = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setPageError(null)
    try {
      const res = await api.get('/admin/semesters')
      setSemesters(unwrapList(res))
    } catch (err) {
      setPageError(err)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchSemesters()
  }, [fetchSemesters])

  const openCreate = () => {
    const now = new Date()
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    setEditingId(null)
    setForm({
      code: '',
      name: '',
      enrollment_start_at: toWibInputValue(now.toISOString()),
      enrollment_end_at: toWibInputValue(nextWeek.toISOString()),
      enrollment_days: [...EMPTY_FORM.enrollment_days],
      enrollment_daily_start_time: EMPTY_FORM.enrollment_daily_start_time,
      enrollment_daily_end_time: EMPTY_FORM.enrollment_daily_end_time,
      open_class_ids: [],
      is_active: false,
    })
    setClassOptions([])
    setFormError(null)
    setModalOpen(true)
  }

  const openEdit = async (row) => {
    setEditingId(row.id)
    setForm({
      code: row.code || '',
      name: row.name || '',
      enrollment_start_at: toWibInputValue(row.enrollment_start_at),
      enrollment_end_at: toWibInputValue(row.enrollment_end_at),
      enrollment_days: row.enrollment_days?.length ? row.enrollment_days : [...EMPTY_FORM.enrollment_days],
      enrollment_daily_start_time: String(row.enrollment_daily_start_time || EMPTY_FORM.enrollment_daily_start_time).slice(0, 5),
      enrollment_daily_end_time: String(row.enrollment_daily_end_time || EMPTY_FORM.enrollment_daily_end_time).slice(0, 5),
      open_class_ids: (row.available_classes || []).map((item) => Number(item.id)),
      is_active: Boolean(row.is_active),
    })
    setFormError(null)
    setModalOpen(true)
    setClassOptions([])
    setLoadingClassOptions(true)
    try {
      const response = await api.get(`/admin/classes?semester_id=${row.id}`)
      setClassOptions(unwrapList(response))
    } catch (err) {
      setFormError(err)
    } finally {
      setLoadingClassOptions(false)
    }
  }

  const parsedFormError = formError ? parseApiError(formError) : null
  const fieldErrors = parsedFormError?.fieldErrors || {}
  const invalidDailySchedule = form.enrollment_days.length === 0
    || !form.enrollment_daily_start_time
    || !form.enrollment_daily_end_time
    || form.enrollment_daily_end_time <= form.enrollment_daily_start_time

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        enrollment_start_at: fromWibInputValue(form.enrollment_start_at),
        enrollment_end_at: fromWibInputValue(form.enrollment_end_at),
        enrollment_days: form.enrollment_days,
        enrollment_daily_start_time: form.enrollment_daily_start_time,
        enrollment_daily_end_time: form.enrollment_daily_end_time,
        is_active: Boolean(form.is_active),
      }
      if (editingId) {
        payload.open_class_ids = form.open_class_ids
        await api.put(`/admin/semesters/${editingId}`, payload)
        showToast('Data semester berhasil diperbarui.')
      } else {
        await api.post('/admin/semesters', payload)
        showToast('Semester baru berhasil ditambahkan.')
      }
      setModalOpen(false)
      await Promise.all([fetchSemesters(true), refreshSemester()])
    } catch (err) {
      setFormError(err)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.delete(`/admin/semesters/${deleteTarget.id}`)
      showToast('Semester berhasil dihapus.')
      setDeleteTarget(null)
      await fetchSemesters(true)
    } catch (error) {
      setDeleteError(error)
    } finally {
      setDeleting(false)
    }
  }

  const handleQuickKrs = async (row, mode) => {
    setPageError(null)
    const now = Date.now()
    let startIso
    let endIso

    if (mode === 'open') {
      startIso = new Date(now - 60 * 60 * 1000).toISOString()
      endIso = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString()
    } else {
      const origStart = row.enrollment_start_at
        ? new Date(row.enrollment_start_at).getTime()
        : now - 2 * 60 * 60 * 1000
      const endMs = now - 60 * 1000
      const startMs = origStart < endMs ? origStart : endMs - 60 * 60 * 1000
      startIso = new Date(startMs).toISOString()
      endIso = new Date(endMs).toISOString()
    }

    try {
      await api.put(`/admin/semesters/${row.id}`, {
        code: row.code,
        name: row.name,
        enrollment_start_at: startIso,
        enrollment_end_at: endIso,
        is_active: Boolean(row.is_active),
      })
      showToast(
        mode === 'open'
          ? `Periode KRS ${row.name} dibuka.`
          : `Periode KRS ${row.name} ditutup.`
      )
      await Promise.all([fetchSemesters(true), refreshSemester()])
    } catch (err) {
      setPageError(err)
    }
  }

  const columns = [
    {
      key: 'code',
      label: 'Kode',
      className: 'min-w-[72px] whitespace-nowrap',
      render: (row) => (
        <span className="font-mono text-[13px] font-medium">{row.code}</span>
      ),
    },
    {
      key: 'name',
      label: 'Nama Semester',
      className: 'min-w-[165px]',
      render: (row) => <span className="font-medium">{row.name}</span>,
    },
    {
      key: 'period',
      label: 'Periode KRS (WIB)',
      className: 'min-w-[210px]',
      render: (row) => (
        <div className="text-xs text-[#64748B] space-y-0.5">
          <p>Mulai: {formatWibDateTime(row.enrollment_start_at)}</p>
          <p>Selesai: {formatWibDateTime(row.enrollment_end_at)}</p>
        </div>
      ),
    },
    {
      key: 'krs_schedule',
      label: 'Jadwal & Kelas Dibuka',
      className: 'min-w-[190px]',
      render: (row) => (
        <div className="space-y-0.5 text-xs text-[#64748B]">
          <p>{(row.enrollment_days?.length ? row.enrollment_days : EMPTY_FORM.enrollment_days).map(formatDayName).join(', ')}</p>
          <p className="font-mono">{String(row.enrollment_daily_start_time || '08:00').slice(0, 5)}–{String(row.enrollment_daily_end_time || '16:00').slice(0, 5)} WIB</p>
          <p>{row.available_classes?.length || 0} kelas dibuka</p>
        </div>
      ),
    },
    {
      key: 'krs_status',
      label: 'Status KRS',
      className: 'min-w-[125px] whitespace-nowrap',
      render: (row) => <StatusBadge preset={getKrsPeriodStatus(row)} />,
    },
    {
      key: 'is_active',
      label: 'Status Semester',
      className: 'min-w-[145px] whitespace-nowrap',
      render: (row) => <StatusBadge type="active" value={Boolean(row.is_active)} />,
    },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'right',
      className: 'min-w-[290px] whitespace-nowrap',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <LoadingButton
            variant="soft"
            size="sm"
            icon={CalendarCheck}
            title="Buka periode KRS"
            aria-label={`Buka periode KRS ${row.name}`}
            onClick={() => handleQuickKrs(row, 'open')}
          >
            Buka
          </LoadingButton>
          <LoadingButton
            variant="danger"
            size="sm"
            icon={CalendarX}
            title="Tutup periode KRS"
            aria-label={`Tutup periode KRS ${row.name}`}
            onClick={() => handleQuickKrs(row, 'close')}
          >
            Tutup
          </LoadingButton>
          <LoadingButton
            variant="secondary"
            size="sm"
            icon={Pencil}
            title="Ubah pengaturan semester dan KRS"
            aria-label={`Ubah ${row.name}`}
            onClick={() => openEdit(row)}
          >
            Ubah
          </LoadingButton>
          <LoadingButton
            variant="danger"
            size="sm"
            icon={Trash2}
            disabled={Boolean(row.is_active) || Number(row.course_classes_count || 0) > 0 || Number(row.study_plans_count || 0) > 0}
            title={row.is_active ? 'Semester aktif tidak dapat dihapus.' : 'Semester yang sudah memiliki kelas atau KRS tidak dapat dihapus.'}
            aria-label={`Hapus ${row.name}`}
            onClick={() => { setDeleteTarget(row); setDeleteError(null) }}
          >
            Hapus
          </LoadingButton>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold text-[#1E293B]">
            Manajemen Semester & Periode KRS
          </h2>
          <p className="text-sm text-[#64748B]">
            Atur periode, jam layanan, dan kelas yang tersedia untuk KRS.
          </p>
        </div>
        <LoadingButton icon={Plus} onClick={openCreate}>
          Tambah Semester
        </LoadingButton>
      </div>

      {pageError && <AlertBanner error={pageError} onDismiss={() => setPageError(null)} />}

      <Card padding="p-0">
        <DataTable
          columns={columns}
          rows={semesters}
          loading={loading}
          emptyDescription="Belum ada data semester."
        />
      </Card>

      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        dismissible={!saving}
        title={editingId ? 'Ubah Semester' : 'Tambah Semester'}
        size="lg"
        footer={
          <>
            <LoadingButton
              variant="secondary"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Batal
            </LoadingButton>
            <LoadingButton
              type="submit"
              form="semester-form"
              loading={saving}
              loadingText="Menyimpan..."
              disabled={saving || loadingClassOptions || invalidDailySchedule}
            >
              Simpan
            </LoadingButton>
          </>
        }
      >
        <form id="semester-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && <AlertBanner error={formError} />}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Kode" htmlFor="sem-code" required error={fieldErrors.code?.[0]}>
              <input
                id="sem-code"
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className={getControlClass(Boolean(fieldErrors.code), 'font-mono')}
                placeholder="20261"
              />
            </Field>

            <div className="sm:col-span-2">
              <Field
                label="Nama Semester"
                htmlFor="sem-name"
                required
                error={fieldErrors.name?.[0]}
              >
                <input
                  id="sem-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={getControlClass(Boolean(fieldErrors.name))}
                  placeholder="Semester Gasal 2026/2027"
                />
              </Field>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Mulai KRS (WIB)"
              htmlFor="sem-start"
              required
              error={fieldErrors.enrollment_start_at?.[0]}
            >
              <input
                id="sem-start"
                type="datetime-local"
                value={form.enrollment_start_at}
                onChange={(e) => setForm({ ...form, enrollment_start_at: e.target.value })}
                className={getControlClass(Boolean(fieldErrors.enrollment_start_at))}
              />
            </Field>

            <Field
              label="Selesai KRS (WIB)"
              htmlFor="sem-end"
              required
              error={fieldErrors.enrollment_end_at?.[0]}
            >
              <input
                id="sem-end"
                type="datetime-local"
                value={form.enrollment_end_at}
                onChange={(e) => setForm({ ...form, enrollment_end_at: e.target.value })}
                className={getControlClass(Boolean(fieldErrors.enrollment_end_at))}
              />
            </Field>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1E293B]">Hari dan jam pengisian</h3>
              <p className="text-xs text-[#64748B]">Mahasiswa dapat mengubah KRS pada jadwal ini selama periode semester berlangsung.</p>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {KRS_DAYS.map((day) => (
                <label key={day.value} className="inline-flex items-center gap-2 text-sm text-[#334155]">
                  <input
                    type="checkbox"
                    checked={form.enrollment_days.includes(day.value)}
                    onChange={(event) => setForm((prev) => ({
                      ...prev,
                      enrollment_days: event.target.checked
                        ? [...prev.enrollment_days, day.value]
                        : prev.enrollment_days.filter((item) => item !== day.value),
                    }))}
                    className="h-4 w-4 rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5]"
                  />
                  {day.label}
                </label>
              ))}
            </div>
            {form.enrollment_days.length === 0 && <p className="text-xs text-[#BE123C]">Pilih minimal satu hari.</p>}
            {fieldErrors.enrollment_days?.[0] && <p className="text-xs text-[#BE123C]">{fieldErrors.enrollment_days[0]}</p>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Jam buka" htmlFor="krs-daily-start" required error={fieldErrors.enrollment_daily_start_time?.[0]}>
                <input
                  id="krs-daily-start"
                  type="time"
                  required
                  value={form.enrollment_daily_start_time}
                  onChange={(event) => setForm((prev) => ({ ...prev, enrollment_daily_start_time: event.target.value }))}
                  className={getControlClass(Boolean(fieldErrors.enrollment_daily_start_time))}
                />
              </Field>
              <Field label="Jam tutup" htmlFor="krs-daily-end" required error={fieldErrors.enrollment_daily_end_time?.[0]}>
                <input
                  id="krs-daily-end"
                  type="time"
                  required
                  value={form.enrollment_daily_end_time}
                  onChange={(event) => setForm((prev) => ({ ...prev, enrollment_daily_end_time: event.target.value }))}
                  className={getControlClass(Boolean(fieldErrors.enrollment_daily_end_time))}
                />
              </Field>
            </div>
            {form.enrollment_daily_end_time && form.enrollment_daily_start_time && form.enrollment_daily_end_time <= form.enrollment_daily_start_time && (
              <p className="text-xs text-[#BE123C]">Jam tutup harus setelah jam buka.</p>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="text-sm font-semibold text-[#1E293B]">Kelas yang dibuka</h3>
              <p className="text-xs text-[#64748B]">Dosen, jadwal kuliah, dan kuota mengikuti data kelas paralel.</p>
            </div>
            {!editingId ? (
              <p className="text-sm text-[#64748B]">Simpan semester, lalu pilih kelas yang akan dibuka.</p>
            ) : loadingClassOptions ? (
              <p className="text-sm text-[#64748B]">Memuat kelas semester...</p>
            ) : classOptions.length === 0 ? (
              <p className="text-sm text-[#64748B]">Belum ada kelas paralel untuk semester ini.</p>
            ) : (
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-100">
                {classOptions.map((courseClass) => {
                  const selected = form.open_class_ids.includes(Number(courseClass.id))
                  return (
                    <label key={courseClass.id} className="flex cursor-pointer items-start gap-3 p-3 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(event) => setForm((prev) => ({
                          ...prev,
                          open_class_ids: event.target.checked
                            ? [...prev.open_class_ids, Number(courseClass.id)]
                            : prev.open_class_ids.filter((id) => id !== Number(courseClass.id)),
                        }))}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-[#1E293B]">
                          <span>{courseClass.course?.course_code} · {courseClass.course?.course_name}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Kelas {courseClass.class_code}</span>
                        </span>
                        <span className="mt-1 block text-xs text-[#64748B]">
                          {courseClass.lecturer?.user?.name || 'Dosen belum ditentukan'} · {formatDayName(courseClass.day_of_week)} {String(courseClass.start_time).slice(0, 5)}–{String(courseClass.end_time).slice(0, 5)} · Kuota {courseClass.enrolled_count}/{courseClass.quota}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
            {fieldErrors.open_class_ids?.[0] && <p className="text-xs text-[#BE123C]">{fieldErrors.open_class_ids[0]}</p>}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm font-medium text-[#1E293B]">
                Jadikan semester aktif
              </span>
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5]"
              />
            </label>
            <p className="text-xs text-[#64748B]">
              Semester aktif lain akan dinonaktifkan secara otomatis.
            </p>
          </div>
        </form>
      </Modal>
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus semester?"
        description={`Semester ${deleteTarget?.name || ''} akan dihapus. Semester aktif atau semester yang sudah memiliki kelas/KRS tidak dapat dihapus.`}
        loading={deleting}
        error={deleteError}
        onClose={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(null) } }}
        onConfirm={handleDelete}
      />
    </div>
  )
}

export default SemestersPage
