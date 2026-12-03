import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { num } from '@/lib/format'
import { Card } from './ui/card'
import { Skeleton } from './ui/feedback'

export function Kpi({
  label,
  value,
  unit,
  icon: Icon,
  deltaPct,
  goodWhen = 'up',
  hint,
  loading,
  className,
}: {
  label: string
  value: ReactNode
  unit?: string
  icon?: LucideIcon
  deltaPct?: number | null
  goodWhen?: 'up' | 'down'
  hint?: ReactNode
  loading?: boolean
  className?: string
}) {
  const hasDelta = deltaPct !== undefined && deltaPct !== null && Number.isFinite(deltaPct)
  const up = (deltaPct ?? 0) >= 0
  const good = goodWhen === 'up' ? up : !up
  return (
    <Card className={cn('min-w-0 p-4 sm:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[13px] font-medium text-muted">{label}</span>
        {Icon && (
          <span className="grid size-8 place-items-center rounded-lg bg-surface-2 text-subtle ring-1 ring-border">
            <Icon className="size-4" />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-28" />
      ) : (
        <div className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
          <span className="min-w-0 break-words text-[22px] font-semibold leading-none tracking-tight tabular sm:text-[26px]">{value}</span>
          {unit && <span className="text-sm font-medium text-subtle">{unit}</span>}
        </div>
      )}
      <div className="mt-2.5 flex min-h-[20px] items-center gap-2 text-xs text-subtle">
        {hasDelta && (
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 font-semibold tabular',
              good ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
            )}
          >
            {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {num(Math.abs(deltaPct!), 1)} %
          </span>
        )}
        {hint && <span className="truncate">{hint}</span>}
      </div>
    </Card>
  )
}
