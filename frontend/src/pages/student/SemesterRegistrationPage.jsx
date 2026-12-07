import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../lib/api'
import { AlertBanner, Card, LoadingButton } from '../../components/ui'

const rupiah = (v) => Number(v || 0).toLocaleString('id-ID')

export default function SemesterRegistrationPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = () => api.get('/student/semester-registration').then(({ data: r }) => setData(r?.data)).catch(setError)
  useEffect(() => { load() }, [])
  const register = async () => { setBusy(true); setError(null); try { await api.post('/student/semester-registration'); await load() } catch (e) { setError(e) } finally { setBusy(false) } }
  if (!data) return <div className="p-4">Memuat registrasi semester…</div>
  return <main className="mx-auto max-w-3xl space-y-5 p-4"><h1 className="font-heading text-2xl font-bold">Registrasi Semester</h1>{error && <AlertBanner error={error} />}<Card title={data.semester?.name || 'Tidak ada semester aktif'}><div className="space-y-4 text-sm">{!data.semester ? <p>Registrasi belum dibuka.</p> : <><p>SPP semester ini <strong>Rp{rupiah(data.base_spp)}</strong></p>{!data.invoice ? <LoadingButton loading={busy} disabled={!data.base_spp} onClick={register}>Daftar dan buat tagihan SPP</LoadingButton> : <><p>{Number(data.invoice.balance ?? data.base_spp) <= 0 ? 'SPP lunas. Anda dapat mengambil mata kuliah.' : 'Tagihan SPP belum lunas. Lunasi melalui halaman tagihan sebelum mengambil mata kuliah.'}</p><Link className="font-medium text-indigo-700 underline" to="/student/billing">Buka tagihan</Link></>}</>}</div></Card></main>
}
