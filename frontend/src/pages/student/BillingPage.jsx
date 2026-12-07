import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { AlertBanner, Card, LoadingButton } from '../../components/ui'

export default function BillingPage() {
  const [invoices, setInvoices] = useState([])
  const [error, setError] = useState(null)
  const [amounts, setAmounts] = useState({})
  const [busy, setBusy] = useState(false)
  const [snapConfig, setSnapConfig] = useState(null)
  const load = async () => {
    try { const { data } = await api.get('/student/invoices'); setInvoices(data?.data?.invoices || []); setSnapConfig(data?.data) } catch (e) { setError(e) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => { if (!snapConfig?.client_key || document.getElementById('midtrans-snap')) return; const script = document.createElement('script'); script.id = 'midtrans-snap'; script.src = `${snapConfig.snap_url}?client-key=${snapConfig.client_key}`; script.dataset.clientKey = snapConfig.client_key; document.body.appendChild(script); return () => script.remove() }, [snapConfig])
  const pay = async (invoice) => {
    setBusy(true); setError(null)
    try {
      const { data } = await api.post(`/student/invoices/${invoice.id}/payments`, { amount: Number(amounts[invoice.id] || invoice.balance) })
      const payload = data?.data || {}
      if (window.snap && payload.token) window.snap.pay(payload.token, { onSuccess: () => verify(payload.payment.order_id), onPending: () => verify(payload.payment.order_id), onError: () => verify(payload.payment.order_id) })
      else if (payload.redirect_url) window.location.assign(payload.redirect_url)
      else throw new Error('Token pembayaran tidak tersedia.')
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  const verify = async (orderId) => { try { await api.post(`/student/payments/${encodeURIComponent(orderId)}/verify`); await load() } catch (e) { setError(e) } }
  return <div className="mx-auto max-w-4xl space-y-5 p-4"><h1 className="font-heading text-2xl font-bold">Tagihan</h1>{error && <AlertBanner error={error} />}{invoices.map((invoice) => <Card key={invoice.id} title={invoice.semester?.name || `Semester ${invoice.semester_id}`}><div className="space-y-3 text-sm"><p>{invoice.credits} SKS × Rp{Number(invoice.rate_per_credit).toLocaleString('id-ID')}</p><p>Total Rp{Number(invoice.amount).toLocaleString('id-ID')} · Denda Rp{Number(invoice.late_fee).toLocaleString('id-ID')}</p><p className="font-semibold">Sisa Rp{Number(invoice.balance).toLocaleString('id-ID')} · Tenggat {new Date(invoice.due_at).toLocaleDateString('id-ID')}</p><input aria-label="Nominal pembayaran" type="number" min="1" max={invoice.balance} value={amounts[invoice.id] ?? invoice.balance} onChange={(e) => setAmounts((v) => ({ ...v, [invoice.id]: e.target.value }))} className="h-10 rounded-lg border px-3" /><LoadingButton loading={busy} disabled={!Number(invoice.balance)} onClick={() => pay(invoice)}>Bayar Online</LoadingButton><ul className="text-xs text-slate-600">{invoice.payments?.map((p) => <li key={p.id}>Rp{Number(p.amount).toLocaleString('id-ID')} · {p.status}</li>)}</ul></div></Card>)}</div>
}
