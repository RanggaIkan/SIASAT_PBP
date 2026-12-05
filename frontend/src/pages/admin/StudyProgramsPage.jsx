import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import api, { unwrapList } from '../../lib/api'
import { parseApiError } from '../../lib/apiError'
import {
  AlertBanner,
  Card,
  DataTable,
  DeleteConfirmModal,
  Field,
  LoadingButton,
  Modal,
  getControlClass,
  useToast,
} from '../../components/ui'

const EMPTY_FORM = { name: '', faculty_id: '' }

export function StudyProgramsPage() {
  const { showToast } = useToast()
  const [programs, setPrograms] = useState([])
  const [faculties, setFaculties] = useState([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setPageError(null)
    try {
      const [programResponse, facultyResponse] = await Promise.all([
        api.get('/admin/study-programs'),
        api.get('/admin/faculties'),
      ])
      setPrograms(unwrapList(programResponse))
      setFaculties(unwrapList(facultyResponse))
    } catch (error) {
      setPageError(error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const filteredPrograms = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return programs
    return programs.filter((program) => `${program.name} ${program.faculty?.name || ''}`.toLowerCase().includes(query))
  }, [programs, search])

  const openCreate = () => {
    setEditing(null)
    setForm({ ...EMPTY_FORM, faculty_id: faculties[0]?.id ?? '' })
    setFormError(null)
    setModalOpen(true)
  }

  const openEdit = (program) => {
    setEditing(program)
    setForm({ name: program.name, faculty_id: program.faculty_id })
    setFormError(null)
    setModalOpen(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const payload = { name: form.name.trim(), faculty_id: Number(form.faculty_id) }
      if (editing) {
        await api.put(`/admin/study-programs/${editing.id}`, payload)
        showToast('Program studi diperbarui.')
      } else {
        await api.post('/admin/study-programs', payload)
        showToast('Program studi ditambahkan.')
      }
      setModalOpen(false)
      await fetchData()
    } catch (error) {
      setFormError(error)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.delete(`/admin/study-programs/${deleteTarget.id}`)
      showToast('Program studi dihapus.')
      setDeleteTarget(null)
      await fetchData()
    } catch (error) {
      setDeleteError(error)
    } finally {
      setDeleting(false)
    }
  }

  const fieldErrors = formError ? parseApiError(formError).fieldErrors : {}
  const columns = [
    { key: 'name', label: 'Program Studi', render: (row) => <span className="font-medium text-[#1E293B]">{row.name}</span> },
    { key: 'faculty', label: 'Fakultas', render: (row) => row.faculty?.name || '—' },
    { key: 'students_count', label: 'Mahasiswa', align: 'center', render: (row) => row.students_count },
    {
      key: 'actions', label: 'Aksi', align: 'right', render: (row) => {
        const inUse = Number(row.students_count || 0) > 0
        return (
          <div className="inline-flex items-center gap-1.5">
            <LoadingButton variant="secondary" size="sm" icon={Pencil} onClick={() => openEdit(row)}>Ubah</LoadingButton>
            <LoadingButton
              variant="danger"
              size="sm"
              icon={Trash2}
              disabled={inUse}
              title={inUse ? 'Program studi yang dipakai mahasiswa tidak dapat dihapus.' : 'Hapus program studi'}
              onClick={() => { setDeleteTarget(row); setDeleteError(null) }}
            >Hapus</LoadingButton>
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="font-heading text-xl font-semibold text-[#1E293B]">Program Studi</h2></div>
        <LoadingButton icon={Plus} onClick={openCreate} disabled={!faculties.length} title={!faculties.length ? 'Tambahkan fakultas terlebih dahulu.' : undefined}>Tambah Program Studi</LoadingButton>
      </div>
      {pageError && <AlertBanner error={pageError} onDismiss={() => setPageError(null)} />}
      <Card padding="p-0">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" aria-hidden="true" />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari prodi atau fakultas..." className={getControlClass(false, 'pl-9')} />
          </div>
          <span className="whitespace-nowrap text-xs text-[#64748B]">{filteredPrograms.length} program studi</span>
        </div>
        <DataTable columns={columns} rows={filteredPrograms} loading={loading} emptyDescription="Belum ada program studi." />
      </Card>
      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        dismissible={!saving}
        title={editing ? 'Ubah Program Studi' : 'Tambah Program Studi'}
        footer={(
          <>
            <LoadingButton variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</LoadingButton>
            <LoadingButton type="submit" form="study-program-form" loading={saving}>Simpan</LoadingButton>
          </>
        )}
      >
        <form id="study-program-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && <AlertBanner error={formError} />}
          <Field label="Fakultas" htmlFor="program-faculty" required error={fieldErrors.faculty_id?.[0]}>
            <select id="program-faculty" required value={form.faculty_id} onChange={(event) => setForm((current) => ({ ...current, faculty_id: event.target.value }))} className={getControlClass(Boolean(fieldErrors.faculty_id))}>
              <option value="">Pilih fakultas</option>
              {faculties.map((faculty) => <option key={faculty.id} value={faculty.id}>{faculty.name}</option>)}
            </select>
          </Field>
          <Field label="Nama program studi" htmlFor="program-name" required error={fieldErrors.name?.[0]}>
            <input id="program-name" autoFocus required maxLength={120} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className={getControlClass(Boolean(fieldErrors.name))} />
          </Field>
        </form>
      </Modal>
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus program studi?"
        description={`${deleteTarget?.name || 'Program studi'} akan dihapus. Program studi yang sudah dipakai mahasiswa tidak dapat dihapus.`}
        loading={deleting}
        error={deleteError}
        onClose={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(null) } }}
        onConfirm={handleDelete}
      />
    </div>
  )
}

export default StudyProgramsPage
