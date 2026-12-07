import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { AlertBanner, Card, EmptyState, LoadingButton } from '../../components/ui'

export default function BillingPage() {
  const [invoices, setInvoices] = useState([])
  const [error, setError] = useState(null)
  const [amounts, setAmounts] = useState({})
  const [busy, setBusy] = useState(false)
  const [snapConfig, setSnapConfig] = useState(null)
  const [snapReady, setSnapReady] = useState(Boolean(window.snap))
  const load = async () => {
    try { const { data } = await api.get('/student/invoices'); setInvoices(data?.data?.invoices || []); setSnapConfig(data?.data) } catch (e) { setError(e) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!snapConfig?.client_key) return
    if (window.snap) { setSnapReady(true); return }
    let script = document.getElementById('midtrans-snap')
    const onLoad = () => setSnapReady(Boolean(window.snap))
    if (!script) {
      script = document.createElement('script')
      script.id = 'midtrans-snap'
      script.src = `${snapConfig.snap_url}?client-key=${snapConfig.client_key}`
      script.dataset.clientKey = snapConfig.client_key
      script.onerror = () => setError(new Error('Popup pembayaran gagal dimuat. Muat ulang halaman untuk mencoba lagi.'))
      document.body.appendChild(script)
    }
    script.addEventListener('load', onLoad)
    const poll = window.setInterval(() => { if (window.snap) { setSnapReady(true); window.clearInterval(poll) } }, 300)
    return () => { script.removeEventListener('load', onLoad); window.clearInterval(poll) }
  }, [snapConfig])
  useEffect(() => {
    const checkPending = async () => {
      for (const invoice of invoices) {
        for (const payment of invoice.payments || []) {
          if (payment.status === 'pending') {
            try { await api.post(`/student/payments/${encodeURIComponent(payment.order_id)}/verify`) } catch { /* keep the current status until Midtrans is reachable */ }
          }
        }
      }
      await load()
    }
    const onFocus = () => { checkPending() }
    const onVisible = () => { if (document.visibilityState === 'visible') checkPending() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisible) }
  }, [invoices])
  const pay = async (invoice) => {
    setBusy(true); setError(null)
    try {
      const { data } = await api.post(`/student/invoices/${invoice.id}/payments`, { amount: Number(amounts[invoice.id] || invoice.balance) })
      const payload = data?.data || {}
      if (!window.snap || !payload.token) throw new Error('Popup pembayaran belum siap. Muat ulang halaman dan coba lagi.')
      window.snap.pay(payload.token, { onSuccess: () => verify(payload.payment.order_id), onPending: () => verify(payload.payment.order_id), onError: () => verify(payload.payment.order_id), onClose: () => verify(payload.payment.order_id) })
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  const verify = async (orderId) => { try { await api.post(`/student/payments/${encodeURIComponent(orderId)}/verify`); await load() } catch (e) { setError(e) } }
  const methodDetails = (payment) => {
    const payload = payment.gateway_payload || {}
    const type = String(payment.payment_type || payload.payment_type || '').toLowerCase()
    const labels = { bank_transfer: 'Transfer bank', gopay: 'GoPay', qris: 'QRIS', shopeepay: 'ShopeePay', credit_card: 'Kartu kredit', cstore: 'Gerai retail', echannel: 'Mandiri Bill', bca_klikpay: 'BCA KlikPay', bni_va: 'BNI Virtual Account', bri_epay: 'BRImo/BRI ePay', permata_va: 'Permata Virtual Account',akulaku: 'Akulaku PayLater', kredivo: 'Kredivo' }
    let label = labels[type] || (type ? type.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : 'Metode online')
    const bank = payload.bank || payload.va_numbers?.[0]?.bank
    if (bank) label += ` · ${String(bank).toUpperCase()}`
    const va = payload.va_numbers?.[0]?.va_number || payload.permata_va_number || payload.bill_key
    return { label, reference: va ? `Nomor pembayaran ${va}` : payload.payment_code ? `Kode pembayaran ${payload.payment_code}` : '' }
  }
  const openReceipt = (invoice, payment) => {
    const popup = window.open('', '_blank', 'width=760,height=800')
    if (!popup) { setError(new Error('Izinkan popup browser untuk membuka bukti pembayaran.')); return }
    const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
    const money = (value) => `Rp${Number(value).toLocaleString('id-ID')}`
    const method = methodDetails(payment)
    popup.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Bukti Pembayaran ${escape(payment.order_id)}</title><style>body{font:15px Arial,sans-serif;color:#172033;max-width:720px;margin:48px auto;padding:0 24px}header{border-bottom:2px solid #4338ca;padding-bottom:18px;margin-bottom:26px}h1{font-size:24px;margin:0 0 6px}.muted{color:#64748b}.row{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid #e2e8f0;padding:12px 0}.row strong{text-align:right}.paid{margin:24px 0;padding:14px;background:#ecfdf5;color:#047857;font-weight:bold;border-radius:8px}button{padding:10px 16px;background:#4338ca;color:white;border:0;border-radius:8px;cursor:pointer}@media print{button{display:none}body{margin:0 auto}}</style></head><body><header><h1>SIASAT</h1><div class="muted">Bukti pembayaran tagihan akademik</div></header><div class="paid">PEMBAYARAN BERHASIL</div><div class="row"><span>Semester</span><strong>${escape(invoice.semester?.name || `Semester ${invoice.semester_id}`)}</strong></div><div class="row"><span>Nomor tagihan</span><strong>${escape(invoice.id)}</strong></div><div class="row"><span>Nomor transaksi</span><strong>${escape(payment.order_id)}</strong></div><div class="row"><span>ID transaksi Midtrans</span><strong>${escape(payment.transaction_id || '—')}</strong></div><div class="row"><span>Waktu pembayaran</span><strong>${escape(payment.paid_at ? new Date(payment.paid_at).toLocaleString('id-ID') : '—')}</strong></div><div class="row"><span>Metode pembayaran</span><strong>${escape(method.label)}</strong></div>${method.reference ? `<div class="row"><span>Referensi pembayaran</span><strong>${escape(method.reference)}</strong></div>` : ''}<div class="row"><span>Nominal dibayar</span><strong>${money(payment.amount)}</strong></div><p class="muted">Bukti ini mencatat pembayaran yang telah dikonfirmasi Midtrans.</p><button onclick="window.print()">Unduh / Cetak PDF</button><script>window.onload=()=>window.print()</script></body></html>`)
    popup.document.close()
  }
  return <div className="mx-auto max-w-4xl space-y-5 p-4"><h1 className="font-heading text-2xl font-bold">Tagihan</h1>{error && <AlertBanner error={error} />}{invoices.length === 0 && !error && <Card><EmptyState title="Belum ada tagihan" description="Tagihan terbit setelah KST dikonfirmasi final." /></Card>}{invoices.map((invoice) => { const paid = Math.max(0, Number(invoice.amount) + Number(invoice.late_fee) - Number(invoice.balance)); const settled = Number(invoice.balance) <= 0; return <Card key={invoice.id} title={invoice.semester?.name || `Semester ${invoice.semester_id}`}><div className="space-y-3 text-sm"><p>{invoice.credits} SKS × Rp{Number(invoice.rate_per_credit).toLocaleString('id-ID')}</p><p>Total tagihan <strong>Rp{Number(invoice.amount).toLocaleString('id-ID')}</strong> · Denda Rp{Number(invoice.late_fee).toLocaleString('id-ID')}</p><p>Sudah dibayar <strong>Rp{paid.toLocaleString('id-ID')}</strong></p><p className="font-semibold">{settled ? 'Tagihan lunas' : <>Sisa yang perlu dibayar <strong>Rp{Number(invoice.balance).toLocaleString('id-ID')}</strong></>} · Tenggat {new Date(invoice.due_at).toLocaleDateString('id-ID')}</p>{!settled && <div className="flex flex-wrap gap-2"><input aria-label="Nominal pembayaran" type="number" min="1" max={invoice.balance} value={amounts[invoice.id] ?? invoice.balance} onChange={(e) => setAmounts((v) => ({ ...v, [invoice.id]: e.target.value }))} className="h-10 rounded-lg border px-3" /><LoadingButton loading={busy} disabled={!snapReady} onClick={() => pay(invoice)}>{snapReady ? 'Bayar Online' : 'Menyiapkan pembayaran...'}</LoadingButton></div>}<ul className="space-y-2 border-t pt-3 text-xs text-slate-600">{invoice.payments?.map((p) => { const method = methodDetails(p); return <li key={p.id} className="flex flex-wrap items-center justify-between gap-2"><span>Rp{Number(p.amount).toLocaleString('id-ID')} · {method.label} · {p.status === 'settlement' ? 'Lunas' : p.status === 'pending' ? 'Menunggu konfirmasi Midtrans' : p.status}</span>{p.status === 'settlement' && <button type="button" onClick={() => openReceipt(invoice, p)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-50">Lihat bukti / Unduh PDF</button>}</li> })}</ul></div></Card> })}</div>
}
