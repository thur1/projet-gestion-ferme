import { CircleAlert, Info, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import type { Alert } from '@/lib/types'

const LEVEL = {
  critical: { icon: CircleAlert, tone: 'text-danger bg-danger-soft' },
  warning: { icon: TriangleAlert, tone: 'text-warning bg-warning-soft' },
  info: { icon: Info, tone: 'text-info bg-info-soft' },
}

export function AlertList({ alerts, limit, compact }: { alerts: Alert[]; limit?: number; compact?: boolean }) {
  const shown = limit ? alerts.slice(0, limit) : alerts
  return (
    <ul className="divide-y divide-border">
      {shown.map((a, i) => {
        const { icon: Icon, tone } = LEVEL[a.level]
        const body = (
          <div className={cn('flex items-start gap-3', compact ? 'px-4 py-3' : 'px-5 py-3.5')}>
            <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg', tone)}>
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium leading-snug">{a.title}</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{a.detail}</p>
            </div>
          </div>
        )
        return (
          <li key={`${a.kind}-${i}`}>
            {a.link ? (
              <Link to={a.link} className="block transition-colors hover:bg-surface-2">
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        )
      })}
    </ul>
  )
}
