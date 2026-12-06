import React, { useEffect, useRef, useState } from 'react'
import { ExternalLink, Minus, Plus, PanelLeft } from 'lucide-react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

function PageCanvas({ pdf, number, width }) {
  const ref = useRef(null)
  const [ratio, setRatio] = useState(1.414)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const canvas = ref.current
    let active = true
    let task
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      pdf.getPage(number).then(page => {
        if (!active) return
        const base = page.getViewport({ scale: 1 })
        setRatio(base.height / base.width)
        const viewport = page.getViewport({ scale: width / base.width * Math.min(window.devicePixelRatio || 1, 2) })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        task = page.render({ canvas, viewport })
        return task.promise
      }).catch(() => active && setFailed(true))
    }, { rootMargin: '300px' })
    observer.observe(canvas)
    return () => { active = false; observer.disconnect(); task?.cancel() }
  }, [pdf, number, width])
  return failed ? <p>Halaman {number} gagal dimuat.</p> : <canvas ref={ref} aria-label={`Halaman ${number}`} className="block bg-white" style={{ width, height: width * ratio }} />
}

export function PdfViewer({ url, filename }) {
  const [document, setDocument] = useState(null)
  const [pageCount, setPageCount] = useState(0)
  const [pageNumber, setPageNumber] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState(false)
  const pageRefs = useRef([])
  const [showRail, setShowRail] = useState(() => window.innerWidth >= 640)
  const [available, setAvailable] = useState(720)
  const stage = useRef(null)
  useEffect(() => {
    if (!stage.current) return
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width))
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [error])

  useEffect(() => {
    let active = true
    let loadingTask
    const controller = new AbortController()
    fetch(url, { signal: controller.signal, headers: { Accept: 'application/pdf' } }).then(async (response) => {
      if (!response.ok) throw new Error(`PDF request failed (${response.status})`)
      return response.arrayBuffer()
    }).then((data) => {
      if (!active) return
      loadingTask = getDocument({ data: new Uint8Array(data) })
      return loadingTask.promise
    }).then((pdf) => {
      if (!pdf) return
      if (!active) return
      setDocument(pdf)
      setPageCount(pdf.numPages)
    }).catch(() => active && setError(true))
    return () => {
      active = false
      controller.abort()
      loadingTask?.destroy()
    }
  }, [url])

  const goToPage = (number) => {
    const next = Math.min(Math.max(number, 1), pageCount)
    setPageNumber(next)
    pageRefs.current[next - 1]?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }

  if (error) return <iframe title={filename} src={url} className="block h-full w-full border-0" />

  const width = Math.max(1, Math.round(Math.min(available, 720) * zoom))
  return (
    <div className="relative flex h-full flex-col text-[#e8eaed]">
      <a href={url} target="_blank" rel="noreferrer" className="absolute bottom-full right-4 mb-3 inline-flex items-center gap-2 rounded-full border border-white/50 bg-[#171717] px-3 py-1.5 text-xs">Buka <ExternalLink size={13} /></a>
      <div className="mx-3 flex h-11 shrink-0 items-center gap-2 rounded-full bg-[#323436] px-4 text-xs">
        <label>Halaman <input key={pageNumber} aria-label="Nomor halaman" className="ml-1 w-9 rounded border border-white/40 bg-transparent text-center" defaultValue={pageNumber} onBlur={e => goToPage(Number(e.target.value) || 1)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} /></label>
        <span>/ {pageCount || '…'}</span><span className="mx-2 h-4 border-l border-white/20" />
        <button aria-label="Perkecil" onClick={() => setZoom(v => Math.max(.5, v - .25))}><Minus size={16}/></button>
        {Math.round(zoom * 100)}%
        <button aria-label="Perbesar" onClick={() => setZoom(v => Math.min(2.5, v + .25))}><Plus size={16}/></button>
      </div>
      <div className="flex min-h-0 flex-1">
        <button aria-label="Thumbnail halaman" aria-expanded={showRail} className="ml-3 mt-5 grid h-9 w-9 shrink-0 place-items-center self-start rounded-full bg-white/15" onClick={() => setShowRail(v => !v)}><PanelLeft size={16}/></button>
        {showRail && <aside className="w-24 shrink-0 overflow-y-auto py-4 sm:w-28">
          {Array.from({length: pageCount}, (_, i) => <button key={i} aria-label={`Ke halaman ${i+1}`} onClick={() => goToPage(i+1)} className="mb-2 flex w-full items-start justify-end gap-1 pr-1 text-xs">
            {i+1}<span className={`overflow-hidden rounded-md border-2 p-px ${pageNumber === i+1 ? 'border-blue-200' : 'border-transparent'}`}><PageCanvas pdf={document} number={i+1} width={64}/></span>
          </button>)}
        </aside>}
        <main ref={stage} className="min-w-0 flex-1 overflow-auto px-3 py-3" onScroll={e => {
          const top = e.currentTarget.getBoundingClientRect().top + 20
          const index = pageRefs.current.findIndex(el => el && el.getBoundingClientRect().bottom > top)
          if (index >= 0) setPageNumber(index + 1)
        }}>
          {Array.from({length: pageCount}, (_, i) => <div key={i} ref={el => {pageRefs.current[i] = el}} className="mx-auto mb-3 w-fit shadow-lg"><PageCanvas pdf={document} number={i+1} width={width}/></div>)}
        </main>
      </div>
    </div>
  )
}
