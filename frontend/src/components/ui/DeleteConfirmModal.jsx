import React from 'react'
import { AlertTriangle } from 'lucide-react'
import { LoadingButton } from './LoadingButton'
import { Modal } from './Modal'
import { AlertBanner } from './AlertBanner'

export function DeleteConfirmModal({
  isOpen,
  title = 'Hapus data ini?',
  description,
  loading = false,
  error = null,
  onClose,
  onConfirm,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !loading && onClose?.()}
      dismissible={!loading}
      size="sm"
      title={title}
      footer={
        <>
          <LoadingButton variant="secondary" disabled={loading} onClick={onClose}>
            Batal
          </LoadingButton>
          <LoadingButton variant="danger" icon={AlertTriangle} loading={loading} loadingText="Menghapus..." onClick={onConfirm}>
            Hapus
          </LoadingButton>
        </>
      }
    >
      {error && <AlertBanner error={error} className="mb-3" />}
      <p className="text-sm text-[#64748B]">{description}</p>
    </Modal>
  )
}

export default DeleteConfirmModal
