import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { AlertBanner, Card, LoadingButton } from '../../components/ui'

const localDateTimeValue = (value) => {
  if (!value) return ''
  const date = new Date(`${value.replace(' ', 'T')}Z`)
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function BillingSettingsPage() {
  const [rate, setRate] = useState('')
  const [spp, setSpp] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => { api.get('/admin/billing-settings').then(({ data }) => { const s = data?.data?.settings; if (s) { setRate(String(s.rate_per_credit)); setSpp(String(s.base_spp ?? 0)); setDue(localDateTimeValue(s.due_at || '')) } }).catch(setError) }, [])
  const submit = async (e) => { e.preventDefault(); setError(null); setSaved(false); try { await api.put('/admin/billing-settings', { rate_per_credit: Number(rate), base_spp: Number(spp), due_at: new Date(due).toISOString() }); setSaved(true) } catch (e) { setError(e) } }
  return <div className="mx-auto max-w-2xl space-y-5 p-4"><h1 className="font-heading text-2xl font-bold">Pengaturan Tagihan</h1>{error && <AlertBanner error={error} />}{saved && <AlertBanner variant="success" message="Tarif dan tenggat tagihan disimpan." />}<Card title="Tarif semester"><form onSubmit={submit} className="space-y-4"><label className="block text-sm">SPP dasar per semester (Rp)<input required min="0" type="number" value={spp} onChange={(e) => setSpp(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><label className="block text-sm">Tarif per SKS (Rp)<input required min="1" type="number" value={rate} onChange={(e) => setRate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><label className="block text-sm">Batas akhir pembayaran<input required type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><LoadingButton type="submit">Simpan</LoadingButton></form></Card></div>
}
