import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-fg/[0.06]', className)} />
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
        <Icon className="size-6" />
      </div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl border border-danger/20 bg-danger-soft px-5 py-4 text-sm text-danger">
      <p className="font-medium">{message ?? 'Impossible de charger les données.'}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-1 text-[13px] font-semibold underline underline-offset-2">
          Réessayer
        </button>
      )}
    </div>
  )
}

export function Progress({ value, tone = 'primary', className }: { value: number; tone?: 'primary' | 'warning' | 'danger' | 'success'; className?: string }) {
  const color = { primary: 'bg-primary', warning: 'bg-warning', danger: 'bg-danger', success: 'bg-success' }[tone]
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-fg/[0.07]', className)}>
      <div className={cn('h-full rounded-full transition-all duration-500', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}
