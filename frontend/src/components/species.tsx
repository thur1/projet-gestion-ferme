import { SPECIES_META } from '@/lib/labels'
import { cn } from '@/lib/cn'
import type { SpeciesCategory } from '@/lib/types'

export function SpeciesIcon({ category, size = 'md', className }: { category: SpeciesCategory; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const meta = SPECIES_META[category] ?? SPECIES_META.other
  const Icon = meta.icon
  const dims = { sm: 'size-7 rounded-lg [&_svg]:size-3.5', md: 'size-9 rounded-xl [&_svg]:size-[18px]', lg: 'size-12 rounded-2xl [&_svg]:size-6' }[size]
  return (
    <span className={cn('grid shrink-0 place-items-center', meta.tone, dims, className)} title={meta.label}>
      <Icon />
    </span>
  )
}
