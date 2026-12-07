import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import api, { unwrapData } from '../lib/api'
import { parseApiError } from '../lib/apiError'
import {
  AlertBanner,
  Card,
  Field,
  LoadingButton,
  Skeleton,
  getControlClass,
  useToast,
} from '../components/ui'

const EMPTY_FORM = {
  email: '',
  bank_name: '',
  bank_account_name: '',
  bank_account_number: '',
}

function toForm(profile) {
  return Object.fromEntries(Object.keys(EMPTY_FORM).map((key) => [key, profile?.[key] || '']))
}

export function AccountProfilePage({ basePath = '/student' }) {
  const { user, updateUser } = useAuth()
  const { showToast } = useToast()
  const isLecturer = basePath === '/lecturer'
  const fileInputRef = useRef(null)
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoError, setPhotoError] = useState(null)
  const [photoImgFailed, setPhotoImgFailed] = useState(false)
  const [error, setError] = useState(null)
  const [saveError, setSaveError] = useState(null)

  useEffect(() => {
    let active = true
    api.get(`${basePath}/profile`)
      .then((response) => {
        if (!active) return
        const data = unwrapData(response)
        setProfile(data)
        setForm(toForm(data))
      })
      .catch((requestError) => {
        if (active) setError(requestError)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [basePath])

  const fieldErrors = saveError ? parseApiError(saveError).fieldErrors : {}
  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setSaveError(null)
    try {
      const response = await api.put(`${basePath}/profile`, {
        email: form.email.trim() || null,
        bank_name: form.bank_name.trim() || null,
        bank_account_name: form.bank_account_name.trim() || null,
        bank_account_number: form.bank_account_number.trim() || null,
      })
      const data = unwrapData(response)
      setProfile(data)
      setForm(toForm(data))
      showToast('Profil disimpan.')
    } catch (requestError) {
      setSaveError(requestError)
    } finally {
      setSaving(false)
    }
  }

  const handlePhotoChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      setPhotoError({ message: 'Format foto harus JPG, PNG, atau WebP.' })
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError({ message: 'Ukuran foto maksimal 2 MB.' })
      return
    }

    setPhotoUploading(true)
    setPhotoError(null)
    try {
      const formData = new FormData()
      formData.append('photo', file)
      const response = await api.post(`${basePath}/profile/photo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const data = unwrapData(response)
      if (data?.user) {
        updateUser(data.user)
        setPhotoImgFailed(false)
      }
      showToast('Foto profil diperbarui.')
    } catch (requestError) {
      setPhotoError(requestError)
    } finally {
      setPhotoUploading(false)
    }
  }

  const initials = (profile?.name || user?.name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U'

  if (loading) return <Skeleton className="h-64 w-full" />
  if (error) return <AlertBanner error={error} />

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-[#1E293B]">Profil {isLecturer ? 'Dosen' : 'Mahasiswa'}</h1>
      </div>

      <Card title="Foto Profil">
        {photoError && (
          <div className="mb-4">
            <AlertBanner error={photoError} onDismiss={() => setPhotoError(null)} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-[#E2E8F0] bg-[#EEF2FF] text-base font-semibold text-[#4338CA] shrink-0">
            {user?.profile_photo_url && !photoImgFailed ? (
              <img
                src={user.profile_photo_url}
                alt={profile?.name || user?.name || 'Foto profil'}
                className="h-full w-full object-cover"
                onError={() => setPhotoImgFailed(true)}
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              className="hidden"
              aria-label="Pilih file foto profil"
            />
            <LoadingButton
              type="button"
              variant="secondary"
              icon={Camera}
              loading={photoUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              Unggah Foto
            </LoadingButton>
            <span className="text-xs text-[#64748B]">JPG, PNG, atau WebP, maks. 2 MB.</span>
          </div>
        </div>
      </Card>

      <Card title="Data Akademik">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-[#64748B]">Nama</dt>
            <dd className="mt-1 text-sm font-medium text-[#1E293B]">{profile?.name || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#64748B]">{isLecturer ? 'NIDN' : 'NIM'}</dt>
            <dd className="mt-1 font-mono text-sm text-[#1E293B]">
              {(isLecturer ? profile?.lecturer_number : profile?.student_number) || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#64748B]">{isLecturer ? 'Fakultas' : 'Program Studi'}</dt>
            <dd className="mt-1 text-sm text-[#1E293B]">
              {(isLecturer ? profile?.faculty : profile?.study_program) || '—'}
            </dd>
          </div>
        </dl>
      </Card>

      <form className="space-y-5" onSubmit={handleSubmit}>
        {saveError && <AlertBanner error={saveError} onDismiss={() => setSaveError(null)} />}

        <Card title="Kontak">
          <div className="max-w-lg">
            <Field label="Email" htmlFor="student-profile-email" error={fieldErrors.email?.[0]}>
              <input
                id="student-profile-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                className={getControlClass(Boolean(fieldErrors.email))}
              />
            </Field>
          </div>
        </Card>

        <Card title="Rekening Bank">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama bank" htmlFor="student-profile-bank" error={fieldErrors.bank_name?.[0]}>
              <input
                id="student-profile-bank"
                maxLength={80}
                value={form.bank_name}
                onChange={(event) => setForm((current) => ({ ...current, bank_name: event.target.value }))}
                className={getControlClass(Boolean(fieldErrors.bank_name))}
              />
            </Field>
            <Field label="Nama pemilik rekening" htmlFor="student-profile-account-name" error={fieldErrors.bank_account_name?.[0]}>
              <input
                id="student-profile-account-name"
                autoComplete="off"
                maxLength={120}
                value={form.bank_account_name}
                onChange={(event) => setForm((current) => ({ ...current, bank_account_name: event.target.value }))}
                className={getControlClass(Boolean(fieldErrors.bank_account_name))}
              />
            </Field>
            <Field label="Nomor rekening" htmlFor="student-profile-account-number" error={fieldErrors.bank_account_number?.[0]}>
              <input
                id="student-profile-account-number"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={30}
                pattern="[0-9]{6,30}"
                value={form.bank_account_number}
                onChange={(event) => setForm((current) => ({ ...current, bank_account_number: event.target.value.replace(/\D/g, '') }))}
                className={getControlClass(Boolean(fieldErrors.bank_account_number), 'font-mono')}
              />
            </Field>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
            {(form.bank_name || form.bank_account_name || form.bank_account_number) && (
              <button
                type="button"
                onClick={() => setForm((current) => ({ ...current, bank_name: '', bank_account_name: '', bank_account_number: '' }))}
                className="h-10 rounded-xl px-4 text-sm font-medium text-[#64748B] hover:bg-slate-50 hover:text-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
              >
                Hapus data rekening
              </button>
            )}
            <LoadingButton type="submit" variant="primary" loading={saving} disabled={saving}>
              Simpan Profil
            </LoadingButton>
          </div>
        </Card>
      </form>

      <Card title="Keamanan Akun">
        <Link
          to={`${basePath}/profile/password`}
          className="inline-flex h-10 items-center justify-center rounded-xl bg-[#E11D48] px-4 text-sm font-semibold text-white transition hover:bg-[#BE123C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E11D48]/40 focus-visible:ring-offset-2"
        >
          Ganti Kata Sandi
        </Link>
      </Card>
    </div>
  )
}

export default AccountProfilePage
