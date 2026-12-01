import { cn } from '@/lib/cn'

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; count?: number }[]
  className?: string
}) {
  return (
    <div className={cn('inline-flex rounded-xl border border-border bg-surface-2 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium text-muted transition',
            o.value === value ? 'bg-surface text-fg shadow-card' : 'hover:text-fg',
          )}
        >
          {o.label}
          {o.count !== undefined && (
            <span className={cn('rounded-md px-1.5 text-[11px] tabular', o.value === value ? 'bg-primary-soft text-primary' : 'bg-fg/5')}>
              {o.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
