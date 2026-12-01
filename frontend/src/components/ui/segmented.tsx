import { motion } from 'motion/react'
import { useId } from 'react'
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
  const id = useId()
  return (
    <div className={cn('inline-flex rounded-xl border border-border bg-surface-2 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'focus-ring relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium text-muted transition-colors',
            o.value === value ? 'text-fg' : 'hover:text-fg',
          )}
        >
          {o.value === value && (
            <motion.span
              layoutId={`seg-${id}`}
              className="absolute inset-0 rounded-lg bg-surface shadow-card"
              transition={{ type: 'spring', bounce: 0.18, duration: 0.4 }}
            />
          )}
          <span className="relative">{o.label}</span>
          {o.count !== undefined && (
            <span className={cn('relative rounded-md px-1.5 text-[11px] tabular', o.value === value ? 'bg-primary-soft text-primary' : 'bg-fg/5')}>
              {o.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
