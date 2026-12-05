import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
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

export function FacultiesPage() {
  const { showToast } = useToast()
  const [faculties, setFaculties] = useState([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const fetchFaculties = useCallback(async () => {
    setLoading(true)
    setPageError(null)
    try {
      setFaculties(unwrapList(await api.get('/admin/faculties')))
    } catch (error) {
      setPageError(error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchFaculties() }, [fetchFaculties])

  const openCreate = () => {
    setEditing(null)
    setName('')
    setFormError(null)
    setModalOpen(true)
  }

  const openEdit = (faculty) => {
    setEditing(faculty)
    setName(faculty.name)
    setFormError(null)
    setModalOpen(true)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const payload = { name: name.trim() }
      if (editing) {
        await api.put(`/admin/faculties/${editing.id}`, payload)
        showToast('Fakultas diperbarui.')
      } else {
        await api.post('/admin/faculties', payload)
        showToast('Fakultas ditambahkan.')
      }
      setModalOpen(false)
      await fetchFaculties()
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
      await api.delete(`/admin/faculties/${deleteTarget.id}`)
      showToast('Fakultas dihapus.')
      setDeleteTarget(null)
      await fetchFaculties()
    } catch (error) {
      setDeleteError(error)
    } finally {
      setDeleting(false)
    }
  }

  const fieldError = formError ? parseApiError(formError).fieldErrors.name?.[0] : null
  const columns = [
    { key: 'name', label: 'Nama Fakultas', render: (row) => <span className="font-medium text-[#1E293B]">{row.name}</span> },
    { key: 'study_programs_count', label: 'Program Studi', align: 'center', render: (row) => row.study_programs_count },
    { key: 'lecturers_count', label: 'Dosen', align: 'center', render: (row) => row.lecturers_count },
    {
      key: 'actions', label: 'Aksi', align: 'right', render: (row) => {
        const inUse = Number(row.study_programs_count || 0) > 0 || Number(row.lecturers_count || 0) > 0
        return (
          <div className="inline-flex items-center gap-1.5">
            <LoadingButton variant="secondary" size="sm" icon={Pencil} onClick={() => openEdit(row)}>Ubah</LoadingButton>
            <LoadingButton
              variant="danger"
              size="sm"
              icon={Trash2}
              disabled={inUse}
              title={inUse ? 'Fakultas yang dipakai program studi atau dosen tidak dapat dihapus.' : 'Hapus fakultas'}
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
        <div><h2 className="font-heading text-xl font-semibold text-[#1E293B]">Fakultas</h2></div>
        <LoadingButton icon={Plus} onClick={openCreate}>Tambah Fakultas</LoadingButton>
      </div>
      {pageError && <AlertBanner error={pageError} onDismiss={() => setPageError(null)} />}
      <Card padding="p-0">
        <DataTable columns={columns} rows={faculties} loading={loading} emptyDescription="Belum ada fakultas." />
      </Card>
      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        dismissible={!saving}
        title={editing ? 'Ubah Fakultas' : 'Tambah Fakultas'}
        footer={(
          <>
            <LoadingButton variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</LoadingButton>
            <LoadingButton type="submit" form="faculty-form" loading={saving}>Simpan</LoadingButton>
          </>
        )}
      >
        <form id="faculty-form" onSubmit={handleSubmit}>
          {formError && <AlertBanner error={formError} />}
          <Field label="Nama fakultas" htmlFor="faculty-name" required error={fieldError}>
            <input id="faculty-name" autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={getControlClass(Boolean(fieldError))} />
          </Field>
        </form>
      </Modal>
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus fakultas?"
        description={`${deleteTarget?.name || 'Fakultas'} akan dihapus. Fakultas yang masih dipakai program studi atau dosen tidak dapat dihapus.`}
        loading={deleting}
        error={deleteError}
        onClose={() => { if (!deleting) { setDeleteTarget(null); setDeleteError(null) } }}
        onConfirm={handleDelete}
      />
    </div>
  )
}

export default FacultiesPage
