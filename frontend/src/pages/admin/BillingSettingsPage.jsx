import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { AlertBanner, Card, LoadingButton } from '../../components/ui'

export default function BillingSettingsPage() {
  const [rate, setRate] = useState('')
  const [due, setDue] = useState('')
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => { api.get('/admin/billing-settings').then(({ data }) => { const s = data?.data?.settings; if (s) { setRate(String(s.rate_per_credit)); setDue(String(s.due_at || '').replace(' ', 'T').slice(0, 16)) } }).catch(setError) }, [])
  const submit = async (e) => { e.preventDefault(); setError(null); setSaved(false); try { await api.put('/admin/billing-settings', { rate_per_credit: Number(rate), due_at: new Date(due).toISOString() }); setSaved(true) } catch (e) { setError(e) } }
  return <div className="mx-auto max-w-2xl space-y-5 p-4"><h1 className="font-heading text-2xl font-bold">Pengaturan Tagihan</h1>{error && <AlertBanner error={error} />}{saved && <AlertBanner variant="success" message="Tarif dan tenggat tagihan disimpan." />}<Card title="Tarif SKS"><form onSubmit={submit} className="space-y-4"><label className="block text-sm">Tarif per SKS (Rp)<input required min="1" type="number" value={rate} onChange={(e) => setRate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><label className="block text-sm">Batas akhir pembayaran<input required type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><LoadingButton type="submit">Simpan</LoadingButton></form></Card></div>
}
