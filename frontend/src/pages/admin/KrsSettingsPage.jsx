import { useEffect, useMemo, useState } from 'react'
import api, { unwrapList } from '../../lib/api'
import { AlertBanner, Card, LoadingButton } from '../../components/ui'
import { fromWibInputValue, toWibInputValue } from '../../lib/datetime'

const DAYS = [['Monday','Senin'],['Tuesday','Selasa'],['Wednesday','Rabu'],['Thursday','Kamis'],['Friday','Jumat'],['Saturday','Sabtu'],['Sunday','Minggu']]

export default function KrsSettingsPage() {
  const [semesters, setSemesters] = useState([])
  const [semesterId, setSemesterId] = useState('')
  const [classes, setClasses] = useState([])
  const [openIds, setOpenIds] = useState([])
  const [days, setDays] = useState([])
  const [start, setStart] = useState('08:00')
  const [end, setEnd] = useState('16:00')
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const semester = useMemo(() => semesters.find((item) => String(item.id) === String(semesterId)), [semesters, semesterId])

  useEffect(() => { api.get('/admin/semesters').then(({ data }) => { const rows = unwrapList({ data }); setSemesters(rows); if (rows.length) setSemesterId(String(rows[0].id)) }).catch(setError) }, [])
  useEffect(() => {
    if (!semester) return
    setDays(semester.enrollment_days?.length ? semester.enrollment_days : DAYS.slice(0, 5).map(([value]) => value))
    setStart(String(semester.enrollment_daily_start_time || '08:00').slice(0, 5))
    setEnd(String(semester.enrollment_daily_end_time || '16:00').slice(0, 5))
    setPeriodStart(toWibInputValue(semester.enrollment_start_at))
    setPeriodEnd(toWibInputValue(semester.enrollment_end_at))
    setOpenIds((semester.available_classes || []).map((item) => Number(item.id)))
    api.get(`/admin/classes?semester_id=${semester.id}`).then(({ data }) => setClasses(unwrapList({ data }))).catch(setError)
  }, [semester])

  const save = async (event) => {
    event.preventDefault(); if (!semester) return
    setBusy(true); setError(null); setSaved(false)
    try {
      await api.put(`/admin/semesters/${semester.id}`, {
        code: semester.code, name: semester.name, is_active: semester.is_active,
        enrollment_start_at: periodStart ? fromWibInputValue(periodStart) : null,
        enrollment_end_at: periodEnd ? fromWibInputValue(periodEnd) : null,
        enrollment_days: days, enrollment_daily_start_time: start, enrollment_daily_end_time: end,
        open_class_ids: openIds,
      })
      const { data } = await api.get('/admin/semesters'); setSemesters(unwrapList({ data })); setSaved(true)
    } catch (err) { setError(err) } finally { setBusy(false) }
  }

  const toggle = (id) => setOpenIds((current) => current.includes(Number(id)) ? current.filter((value) => value !== Number(id)) : [...current, Number(id)])
  return <main className="mx-auto max-w-4xl space-y-5 p-4"><div><h1 className="font-heading text-2xl font-bold">Pengaturan KST</h1><p className="text-sm text-slate-500">Atur periode, jadwal, dan kelas yang tersedia untuk KST.</p></div>{error && <AlertBanner error={error} />}{saved && <AlertBanner variant="success" message="Pengaturan KST berhasil disimpan." />}<Card><form onSubmit={save} className="space-y-5"><label className="block text-sm font-medium">Semester<select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3">{semesters.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_active ? ' (Aktif)' : ''}</option>)}</select></label>{semester && <><section className="space-y-3"><div><h2 className="font-semibold">Periode KST</h2><p className="text-sm text-slate-500">Kosongkan tanggal untuk menutup periode KST.</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Mulai (WIB)<input type="datetime-local" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><label className="text-sm">Selesai (WIB)<input type="datetime-local" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label></div></section><section className="space-y-3"><div><h2 className="font-semibold">Jadwal pengisian</h2><p className="text-sm text-slate-500">Hari dan jam layanan selama periode KST.</p></div><div className="flex flex-wrap gap-4">{DAYS.map(([value,label]) => <label key={value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={days.includes(value)} onChange={() => setDays((current) => current.includes(value) ? current.filter((day) => day !== value) : [...current,value])} />{label}</label>)}</div><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Jam buka<input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label><label className="text-sm">Jam tutup<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" /></label></div></section><section className="space-y-3"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold">Kelas yang dibuka</h2><p className="text-sm text-slate-500">{openIds.length} dari {classes.length} kelas aktif untuk KST.</p></div><button type="button" onClick={() => setOpenIds(openIds.length === classes.length ? [] : classes.map((item) => Number(item.id)))} className="text-sm font-medium text-indigo-700">{openIds.length === classes.length ? 'Nonaktifkan semua' : 'Aktifkan semua'}</button></div>{classes.length ? <ul className="divide-y rounded-lg border">{classes.map((item) => <li key={item.id} className="flex items-center justify-between gap-4 p-3"><div><p className="font-medium">{item.course?.course_code} · {item.course?.course_name} <span className="text-slate-500">Kelas {item.class_code}</span></p><p className="text-xs text-slate-500">{item.lecturer?.user?.name || 'Dosen belum ditentukan'} · {item.day_of_week} {String(item.start_time).slice(0,5)}–{String(item.end_time).slice(0,5)} · Kuota {item.enrolled_count}/{item.quota}</p></div><input type="checkbox" aria-label={`Buka ${item.course?.course_name} kelas ${item.class_code} untuk KST`} checked={openIds.includes(Number(item.id))} onChange={() => toggle(item.id)} /></li>)}</ul> : <p className="rounded-lg border p-4 text-sm text-slate-500">Belum ada kelas paralel untuk semester ini.</p>}</section><div className="flex justify-end"><LoadingButton type="submit" loading={busy} disabled={busy || !days.length || end <= start || Boolean(periodStart && periodEnd && new Date(periodEnd) <= new Date(periodStart))}>Simpan Pengaturan KST</LoadingButton></div></>}</form></Card></main>
}
