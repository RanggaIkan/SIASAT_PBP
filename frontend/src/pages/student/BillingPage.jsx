import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { AlertBanner, Card, EmptyState, LoadingButton, Modal } from '../../components/ui'

export default function BillingPage() {
  const [invoices, setInvoices] = useState([])
  const [error, setError] = useState(null)
  const [amounts, setAmounts] = useState({})
  const [busy, setBusy] = useState(false)
  const [snapConfig, setSnapConfig] = useState(null)
  const [snapReady, setSnapReady] = useState(Boolean(window.snap))
  const [snapError, setSnapError] = useState(false)
  const [receiptTarget, setReceiptTarget] = useState(null)
  const load = async (silent = false) => {
    try { const { data } = await api.get('/student/invoices'); setInvoices(data?.data?.invoices || []); setSnapConfig(data?.data); if (!silent) setError(null) } catch (e) { if (!silent) setError(e) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!snapConfig?.client_key) return
    if (window.snap) { setSnapReady(true); return }
    let script = document.getElementById('midtrans-snap')
    if (script && (script.src !== snapConfig.snap_url || script.getAttribute('data-client-key') !== snapConfig.client_key)) {
      script.remove()
      script = null
      setSnapReady(false)
      setSnapError(false)
    }
    const onLoad = () => setSnapReady(Boolean(window.snap))
    if (!script) {
      script = document.createElement('script')
      script.id = 'midtrans-snap'
      script.src = snapConfig.snap_url
      script.setAttribute('data-client-key', snapConfig.client_key)
      script.onerror = () => setSnapError(true)
      document.body.appendChild(script)
    } else {
      script.setAttribute('data-client-key', snapConfig.client_key)
    }
    script.addEventListener('load', onLoad)
    const poll = window.setInterval(() => { if (window.snap) { setSnapReady(true); window.clearInterval(poll) } }, 300)
    const timeout = window.setTimeout(() => { if (!window.snap) setSnapError(true) }, 10000)
    return () => { script.removeEventListener('load', onLoad); window.clearInterval(poll); window.clearTimeout(timeout) }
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
      await load(true)
    }
    const onFocus = () => { checkPending() }
    const onVisible = () => { if (document.visibilityState === 'visible') checkPending() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisible) }
  }, [invoices])
  const formatRupiah = (value) => Number(value || 0).toLocaleString('id-ID')
  const numericAmount = (value) => Number(String(value ?? '').replace(/\D/g, ''))
  const pay = async (invoice) => {
    if (!window.snap) { setSnapError(true); return }
    setBusy(true); setError(null)
    try {
      const pending = invoice.payments?.find((payment) => payment.status === 'pending')
      if (pending) {
        const { data } = await api.post(`/student/payments/${encodeURIComponent(pending.order_id)}/resume`)
        const token = data?.data?.token
        if (!token) throw new Error('Transaksi tidak dapat dilanjutkan. Silakan buat pembayaran baru.')
        window.snap.pay(token, { onSuccess: () => verify(pending.order_id), onPending: () => verify(pending.order_id), onError: () => verify(pending.order_id), onClose: () => verify(pending.order_id) })
        return
      }
      const amount = numericAmount(amounts[invoice.id] ?? invoice.balance)
      const { data } = await api.post(`/student/invoices/${invoice.id}/payments`, { amount })
      const payload = data?.data || {}
      if (!payload.token) throw new Error('Token pembayaran tidak tersedia.')
      window.snap.pay(payload.token, { onSuccess: () => verify(payload.payment.order_id), onPending: () => verify(payload.payment.order_id), onError: () => verify(payload.payment.order_id), onClose: () => verify(payload.payment.order_id) })
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  const verify = async (orderId) => { try { await api.post(`/student/payments/${encodeURIComponent(orderId)}/verify`); await load(true) } catch { /* status stays pending; retry when the student resumes the checkout */ } }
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
  const paymentAllocation = (invoice, payment) => {
    const settled = (invoice.payments || []).filter((item) => item.status === 'settlement').sort((a, b) => new Date(a.paid_at || 0) - new Date(b.paid_at || 0) || Number(a.id) - Number(b.id))
    let paidBefore = 0
    for (const item of settled) { if (String(item.id) === String(payment.id)) break; paidBefore += Number(item.amount) }
    const spp = Math.min(Number(payment.amount), Math.max(0, Number(invoice.base_spp || 0) - paidBefore))
    return [{ label: 'SPP', amount: spp }, { label: 'Biaya SKS', amount: Math.max(0, Number(payment.amount) - spp) }].filter((item) => item.amount > 0)
  }
  const openReceipt = (invoice, payment) => setReceiptTarget({ invoice, payment })
  const printReceipt = (invoice, payment) => {
    const popup = window.open('', '_blank', 'width=760,height=800')
    if (!popup) { setError(new Error('Izinkan popup browser untuk membuka bukti pembayaran.')); return }
    const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
    const money = (value) => `Rp${Number(value).toLocaleString('id-ID')}`
    const method = methodDetails(payment)
    const allocation = paymentAllocation(invoice, payment)
    popup.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Bukti Pembayaran ${escape(payment.order_id)}</title><style>body{font:15px Arial,sans-serif;color:#172033;max-width:720px;margin:48px auto;padding:0 24px}header{border-bottom:2px solid #4338ca;padding-bottom:18px;margin-bottom:26px}h1{font-size:24px;margin:0 0 6px}.muted{color:#64748b}.row{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid #e2e8f0;padding:12px 0}.row strong{text-align:right}.paid{margin:24px 0;padding:14px;background:#ecfdf5;color:#047857;font-weight:bold;border-radius:8px}button{padding:10px 16px;background:#4338ca;color:white;border:0;border-radius:8px;cursor:pointer}@media print{button{display:none}body{margin:0 auto}}</style></head><body><header><h1>SIASAT</h1><div class="muted">Bukti pembayaran tagihan akademik</div></header><div class="paid">PEMBAYARAN BERHASIL</div><div class="row"><span>Semester</span><strong>${escape(invoice.semester?.name || `Semester ${invoice.semester_id}`)}</strong></div><div class="row"><span>Nomor tagihan</span><strong>${escape(invoice.id)}</strong></div><div class="row"><span>Nomor transaksi</span><strong>${escape(payment.order_id)}</strong></div><div class="row"><span>ID transaksi Midtrans</span><strong>${escape(payment.transaction_id || '—')}</strong></div><div class="row"><span>Waktu pembayaran</span><strong>${escape(payment.paid_at ? new Date(payment.paid_at).toLocaleString('id-ID') : '—')}</strong></div><div class="row"><span>Metode pembayaran</span><strong>${escape(method.label)}</strong></div>${method.reference ? `<div class="row"><span>Referensi pembayaran</span><strong>${escape(method.reference)}</strong></div>` : ''}${allocation.map((item) => `<div class="row"><span>Dibayar untuk ${escape(item.label)}</span><strong>${money(item.amount)}</strong></div>`).join('')}<div class="row"><span>Nominal dibayar</span><strong>${money(payment.amount)}</strong></div><p class="muted">Bukti ini mencatat pembayaran yang telah dikonfirmasi Midtrans.</p><button onclick="window.print()">Unduh / Cetak PDF</button><script>window.onload=()=>window.print()</script></body></html>`)
    popup.document.close()
  }
  return <div className="mx-auto max-w-4xl space-y-5 p-4"><h1 className="font-heading text-2xl font-bold">Tagihan</h1>{error && <AlertBanner error={error} />}{snapError && <AlertBanner error={new Error('Popup pembayaran Midtrans gagal dimuat. Periksa koneksi lalu muat ulang halaman.')} />}{invoices.length === 0 && !error && <Card><EmptyState title="Belum ada tagihan" description="Tagihan terbit setelah KST dikonfirmasi final." /></Card>}{invoices.map((invoice) => { const paid = Math.max(0, Number(invoice.amount) + Number(invoice.late_fee) - Number(invoice.balance)); const settled = Number(invoice.balance) <= 0; const pending = invoice.payments?.find((payment) => payment.status === 'pending'); const amountValue = pending ? formatRupiah(pending.amount) : amounts[invoice.id] ?? '0'; return <Card key={invoice.id} title={invoice.semester?.name || `Semester ${invoice.semester_id}`}><div className="space-y-3 text-sm"><p>SPP dasar Rp{formatRupiah(invoice.base_spp)}{Number(invoice.credits) > 0 && <> · {invoice.credits} SKS × Rp{formatRupiah(invoice.rate_per_credit)}</>}</p><p>Total tagihan <strong>Rp{formatRupiah(invoice.amount)}</strong> · Denda Rp{formatRupiah(invoice.late_fee)}</p><p>Sudah dibayar <strong>Rp{formatRupiah(paid)}</strong></p><p className="font-semibold">{settled ? (Number(invoice.credits) > 0 ? 'Tagihan lunas' : 'SPP lunas') : <>Sisa yang perlu dibayar <strong>Rp{formatRupiah(invoice.balance)}</strong></>} · Tenggat {new Date(invoice.due_at).toLocaleDateString('id-ID')}</p>{!settled && <div className="space-y-2"><label className="block text-xs font-medium text-slate-600" htmlFor={`pay-${invoice.id}`}>Nominal pembayaran (Rp)</label><div className="flex flex-wrap gap-2"><input id={`pay-${invoice.id}`} aria-label="Nominal pembayaran (Rupiah)" inputMode="numeric" disabled={Boolean(pending)} value={amountValue} onChange={(e) => { const digits = e.target.value.replace(/\D/g, ''); setAmounts((v) => ({ ...v, [invoice.id]: digits ? formatRupiah(digits) : '' })) }} className="h-10 w-48 rounded-lg border px-3 disabled:bg-slate-50" />{!pending && <button type="button" onClick={() => setAmounts((v) => ({ ...v, [invoice.id]: formatRupiah(invoice.balance) }))} className="h-10 rounded-lg border border-slate-200 px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50">Bayar penuh</button>}<LoadingButton loading={busy} disabled={(!pending && (!snapReady || numericAmount(amountValue) <= 0 || numericAmount(amountValue) > Number(invoice.balance)))} onClick={() => pay(invoice)}>{pending ? 'Lanjutkan pembayaran' : snapReady ? 'Bayar' : 'Menyiapkan pembayaran...'}</LoadingButton></div></div>}<ul className="space-y-2 border-t pt-3 text-xs text-slate-600">{invoice.payments?.map((p) => { const method = methodDetails(p); return <li key={p.id} className="flex flex-wrap items-center justify-between gap-2"><span>Rp{formatRupiah(p.amount)} · {method.label} · {p.status === 'settlement' ? 'Lunas' : p.status === 'pending' ? 'Menunggu konfirmasi Midtrans' : p.status}</span>{p.status === 'settlement' && <button type="button" onClick={() => openReceipt(invoice, p)} className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-indigo-700 hover:bg-indigo-50">Lihat bukti</button>}</li> })}</ul></div></Card> })}
    <Modal isOpen={Boolean(receiptTarget)} onClose={() => setReceiptTarget(null)} title="Bukti pembayaran" size="md" footer={<><button type="button" onClick={() => setReceiptTarget(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium">Tutup</button><button type="button" onClick={() => printReceipt(receiptTarget.invoice, receiptTarget.payment)} className="h-10 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">Unduh / Cetak PDF</button></>}>
      {receiptTarget && (() => { const { invoice, payment } = receiptTarget; const method = methodDetails(payment); const allocation = paymentAllocation(invoice, payment); return <div className="space-y-3 text-sm"><div className="rounded-lg bg-emerald-50 px-4 py-3 font-semibold text-emerald-700">Pembayaran berhasil</div><p>{invoice.semester?.name || `Semester ${invoice.semester_id}`}</p><dl className="divide-y divide-slate-100">{[['Nomor tagihan', invoice.id], ['Nomor transaksi', payment.order_id], ['ID transaksi Midtrans', payment.transaction_id || '—'], ['Waktu pembayaran', payment.paid_at ? new Date(payment.paid_at).toLocaleString('id-ID') : '—'], ['Metode pembayaran', method.label], ['Referensi pembayaran', method.reference || '—'], ...allocation.map((item) => [`Dibayar untuk ${item.label}`, `Rp${Number(item.amount).toLocaleString('id-ID')}`]), ['Nominal dibayar', `Rp${Number(payment.amount).toLocaleString('id-ID')}`]].map(([label, value]) => <div key={label} className="flex justify-between gap-4 py-2"><dt className="text-slate-500">{label}</dt><dd className="text-right font-medium text-slate-800">{value}</dd></div>)}</dl></div> })()}
    </Modal>
  </div>
}
