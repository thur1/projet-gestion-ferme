import { useLayoutEffect, useRef, type HTMLAttributes, type TdHTMLAttributes, type ThHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

/**
 * Tableau responsive : en dessous de 768 px, chaque ligne devient une carte
 * (les intitulés de colonnes sont recopiés dans `data-label` de chaque cellule).
 */
export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  const ref = useRef<HTMLTableElement>(null)
  useLayoutEffect(() => {
    const table = ref.current
    if (!table) return
    const label = () => {
      const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '')
      table.querySelectorAll('tbody tr').forEach((tr) => {
        ;[...tr.children].forEach((td, i) => {
          if (heads[i] && (td as HTMLElement).dataset.label !== heads[i]) (td as HTMLElement).dataset.label = heads[i]
        })
      })
    }
    label()
    const obs = new MutationObserver(label)
    obs.observe(table, { childList: true, subtree: true })
    return () => obs.disconnect()
  }, [])
  return (
    <div className="scrollbar-thin w-full md:overflow-x-auto">
      <table ref={ref} className={cn('responsive-table w-full border-separate border-spacing-0 text-sm', className)} {...props} />
    </div>
  )
}

export function Th({ className, align, ...props }: ThHTMLAttributes<HTMLTableCellElement> & { align?: 'right' | 'center' }) {
  return (
    <th
      className={cn(
        'sticky top-0 whitespace-nowrap border-b border-border bg-surface-2/80 px-4 py-2.5 text-left text-[11.5px] font-semibold uppercase tracking-wide text-subtle backdrop-blur first:pl-5 last:pr-5',
        align === 'right' && 'text-right',
        align === 'center' && 'text-center',
        className,
      )}
      {...props}
    />
  )
}

export function Td({ className, align, ...props }: TdHTMLAttributes<HTMLTableCellElement> & { align?: 'right' | 'center' }) {
  return (
    <td
      className={cn(
        'whitespace-nowrap border-b border-border/70 px-4 py-3 align-middle first:pl-5 last:pr-5 group-last:border-0',
        align === 'right' && 'text-right tabular',
        align === 'center' && 'text-center',
        className,
      )}
      {...props}
    />
  )
}

export function Tr({ className, onClick, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      onClick={onClick}
      className={cn('group transition-colors hover:bg-surface-2', onClick && 'cursor-pointer active:bg-surface-2', className)}
      {...props}
    />
  )
}
