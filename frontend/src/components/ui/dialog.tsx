import * as D from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Drawer } from 'vaul'
import { useIsMobile } from '@/hooks/media'
import { cn } from '@/lib/cn'

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}

/** Fenêtre modale sur ordinateur, feuille glissante (bottom sheet) sur mobile. */
export function Dialog(props: DialogProps) {
  const mobile = useIsMobile()
  return mobile ? <Sheet {...props} /> : <Modal {...props} />
}

function Sheet({ open, onOpenChange, title, description, children, footer }: DialogProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-[22px] border-t border-border bg-surface shadow-pop focus:outline-none">
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-fg/15" />
          <div className="px-5 pb-3 pt-3">
            <Drawer.Title className="text-[17px] font-semibold tracking-tight">{title}</Drawer.Title>
            <Drawer.Description className={cn('mt-0.5 text-[13px] text-muted', !description && 'sr-only')}>
              {description ?? (typeof title === 'string' ? title : '')}
            </Drawer.Description>
          </div>
          <div className="scrollbar-thin overflow-y-auto px-5 pb-5">{children}</div>
          {footer && (
            <div className="flex flex-col-reverse gap-2 border-t border-border bg-surface-2/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&_button]:h-12 [&_button]:w-full">
              {footer}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

function Modal({ open, onOpenChange, title, description, children, footer, size = 'md' }: DialogProps) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <D.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border bg-surface shadow-pop focus:outline-none data-[state=open]:animate-pop-in',
            { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[size],
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <D.Title className="text-base font-semibold tracking-tight">{title}</D.Title>
              <D.Description className={cn('mt-0.5 text-[13px] text-muted', !description && 'sr-only')}>
                {description ?? (typeof title === 'string' ? title : '')}
              </D.Description>
            </div>
            <D.Close className="focus-ring -mr-2 rounded-lg p-1.5 text-subtle hover:bg-fg/5 hover:text-fg" aria-label="Fermer">
              <X className="size-4" />
            </D.Close>
          </div>
          <div className="scrollbar-thin overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="flex flex-col-reverse gap-2 rounded-b-2xl border-t border-border bg-surface-2/60 px-6 py-3.5 sm:flex-row sm:justify-end">
              {footer}
            </div>
          )}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
