import { useState } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../lib/api'
import { parseApiError } from '../lib/apiError'
import { AlertBanner, Card, Field, LoadingButton, getControlClass, useToast } from '../components/ui'

const EMPTY_FORM = {
  current_password: '',
  password: '',
}

export function AccountPasswordPage({ basePath = '/student' }) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [form, setForm] = useState(EMPTY_FORM)
  const [visible, setVisible] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = error ? parseApiError(error).fieldErrors : {}

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await api.put(`${basePath}/profile/password`, form)
      showToast('Kata sandi diubah.')
      navigate(`${basePath}/profile`, { replace: true })
    } catch (requestError) {
      setError(requestError)
    } finally {
      setSaving(false)
    }
  }

  const passwordField = (key, label, autoComplete, minLength) => {
    const isVisible = Boolean(visible[key])
    const inputId = `account-password-${key}`
    const fieldError = fieldErrors[key]?.[0]

    return (
      <Field label={label} htmlFor={inputId} error={fieldError}>
        <div className="relative">
          <input
            id={inputId}
            type={isVisible ? 'text' : 'password'}
            autoComplete={autoComplete}
            required
            minLength={minLength}
            maxLength={255}
            value={form[key]}
            onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
            className={getControlClass(Boolean(fieldError), 'pr-11')}
          />
          <button
            type="button"
            onClick={() => setVisible((current) => ({ ...current, [key]: !current[key] }))}
            aria-label={isVisible ? `Sembunyikan ${label.toLowerCase()}` : `Lihat ${label.toLowerCase()}`}
            className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-[#64748B] hover:text-[#1E293B]"
          >
            {isVisible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </Field>
    )
  }

  return (
    <div className="space-y-5">
      <Link
        to={`${basePath}/profile`}
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-[#1E293B] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Kembali ke Profil
      </Link>

      <div>
        <h1 className="font-heading text-2xl font-bold text-[#1E293B]">Ganti Kata Sandi</h1>
      </div>

      <form onSubmit={handleSubmit}>
        <Card title="Kata Sandi">
          {error && <AlertBanner error={error} onDismiss={() => setError(null)} />}
          <div className="max-w-lg space-y-4">
            {passwordField('current_password', 'Kata sandi saat ini', 'current-password')}
            {passwordField('password', 'Kata sandi baru', 'new-password', 8)}
          </div>
          <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
            <LoadingButton type="submit" variant="primary" loading={saving} disabled={saving}>
              Simpan Kata Sandi
            </LoadingButton>
          </div>
        </Card>
      </form>
    </div>
  )
}

export default AccountPasswordPage
