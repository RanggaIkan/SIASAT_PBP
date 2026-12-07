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
  enrollment_days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  enrollment_daily_start_time: '08:00',
  enrollment_daily_end_time: '16:00',
  open_class_ids: [],
  is_active: false,
  term: 'Gasal',
  academic_year: new Date().getFullYear(),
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
    setEditingId(null)
    setForm({
      code: '',
      name: '',
      term: now.getMonth() >= 6 ? 'Gasal' : 'Genap',
      academic_year: now.getFullYear(),
      is_active: false,
    })
    setFormError(null)
    setModalOpen(true)
  }

  const openEdit = async (row) => {
    setEditingId(row.id)
    setForm({
      code: row.code || '',
      name: row.name || '',
      is_active: Boolean(row.is_active),
    })
    setFormError(null)
    setModalOpen(true)
  }

  const parsedFormError = formError ? parseApiError(formError) : null
  const fieldErrors = parsedFormError?.fieldErrors || {}
  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const academicYear = Number(form.academic_year)
      const payload = {
        code: editingId ? form.code.trim() : `${academicYear}${form.term === 'Gasal' ? '1' : '2'}`,
        name: editingId ? form.name.trim() : `Semester ${form.term} ${academicYear}/${academicYear + 1}`,
        is_active: Boolean(form.is_active),
      }
      if (editingId) {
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
          ? `Periode KST ${row.name} dibuka.`
          : `Periode KST ${row.name} ditutup.`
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
      label: 'Periode KST (WIB)',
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
      label: 'Status KST',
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
            title="Buka periode KST"
            aria-label={`Buka periode KST ${row.name}`}
            onClick={() => handleQuickKrs(row, 'open')}
          >
            Buka
          </LoadingButton>
          <LoadingButton
            variant="danger"
            size="sm"
            icon={CalendarX}
            title="Tutup periode KST"
            aria-label={`Tutup periode KST ${row.name}`}
            onClick={() => handleQuickKrs(row, 'close')}
          >
            Tutup
          </LoadingButton>
          <LoadingButton
            variant="secondary"
            size="sm"
            icon={Pencil}
            title="Ubah pengaturan semester dan KST"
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
            title={row.is_active ? 'Semester aktif tidak dapat dihapus.' : 'Semester yang sudah memiliki kelas atau KST tidak dapat dihapus.'}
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
            Manajemen Semester
          </h2>
          <p className="text-sm text-[#64748B]">
            Atur nama, tahun akademik, dan semester aktif.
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
              disabled={saving}
            >
              Simpan
            </LoadingButton>
          </>
        }
      >
        <form id="semester-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && <AlertBanner error={formError} />}

          {!editingId ? <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Periode semester" htmlFor="sem-term" required>
              <select id="sem-term" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} className={getControlClass(false)}>
                <option value="Gasal">Gasal</option><option value="Genap">Genap</option>
              </select>
            </Field>
            <Field label="Tahun akademik mulai" htmlFor="sem-year" required>
              <input id="sem-year" type="number" min="2000" max="2100" value={form.academic_year} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} className={getControlClass(false)} />
            </Field>
            <p className="sm:col-span-2 text-sm text-slate-500">Semester {form.term} {form.academic_year}/{Number(form.academic_year) + 1} · Kode {form.academic_year}{form.term === 'Gasal' ? '1' : '2'}</p>
          </div> : <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          </div>}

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
        description={`Semester ${deleteTarget?.name || ''} akan dihapus. Semester aktif atau semester yang sudah memiliki kelas/KST tidak dapat dihapus.`}
        loading={deleting}
        error={deleteError}
        onClose={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(null) } }}
        onConfirm={handleDelete}
      />
    </div>
  )
}

export default SemestersPage
