import { useState, type ReactNode } from 'react'
import { Button } from './button'
import { Dialog } from './dialog'

export function Confirm({
  trigger,
  title,
  description,
  confirmLabel = 'Supprimer',
  onConfirm,
}: {
  trigger: (open: () => void) => ReactNode
  title: string
  description?: string
  confirmLabel?: string
  onConfirm: () => Promise<unknown> | void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await onConfirm()
                  setOpen(false)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{description ?? 'Cette action est définitive et sera tracée dans le journal.'}</p>
      </Dialog>
    </>
  )
}
