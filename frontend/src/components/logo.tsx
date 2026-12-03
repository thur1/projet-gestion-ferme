import { cn } from '@/lib/cn'

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8', className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="hsl(152 58% 28%)" />
      <path d="M32 12c-9 6-14 14-14 22a14 14 0 0 0 28 0c0-8-5-16-14-22Z" fill="hsl(145 55% 62%)" />
      <path d="M32 22v30M32 36l-7-6M32 42l8-7" stroke="hsl(152 58% 18%)" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    </svg>
  )
}

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className={cn('text-[17px] font-semibold tracking-tight', light ? 'text-sidebar-fg' : 'text-fg')}>
        AgriTrack
      </span>
    </div>
  )
}
