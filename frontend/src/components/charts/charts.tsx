import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  ComposedChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { date, num } from '@/lib/format'

export const CHART_COLORS = [1, 2, 3, 4, 5].map((i) => `hsl(var(--chart-${i}))`)

const axis = {
  stroke: 'hsl(var(--subtle))',
  fontSize: 11.5,
  tickLine: false,
  axisLine: false,
}

export interface Serie {
  key: string
  label: string
  color?: string
  unit?: string
  digits?: number
  type?: 'area' | 'bar' | 'line'
  axis?: 'left' | 'right'
}

function ChartTooltip({ active, payload, label, series, xFormat }: Partial<TooltipContentProps<number, string>> & { series: Serie[]; xFormat: (v: string) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-[160px] rounded-xl border border-border bg-surface px-3 py-2.5 text-xs shadow-pop">
      <p className="mb-1.5 font-semibold text-fg">{xFormat(String(label))}</p>
      {payload.map((p) => {
        const s = series.find((x) => x.key === p.dataKey)
        return (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4 py-0.5">
            <span className="flex items-center gap-1.5 text-muted">
              <span className="size-2 rounded-full" style={{ background: p.color }} />
              {s?.label ?? p.name}
            </span>
            <span className="font-semibold tabular text-fg">
              {num(p.value as number, s?.digits ?? 1)} {s?.unit}
            </span>
          </div>
        )
      })}
    </div>
  )
}

const tick = (v: number) => num(v, Math.abs(v) < 10 && v % 1 !== 0 ? 1 : 0)

const dayFormat = (v: string) => date(v, 'd MMM')

export function TrendChart({
  data,
  series,
  height = 260,
  x = 'date',
  xFormat = dayFormat,
  tooltipXFormat = (v: string) => date(v, 'EEEE d MMMM'),
}: {
  data: Record<string, unknown>[]
  series: Serie[]
  height?: number
  x?: string
  xFormat?: (v: string) => string
  tooltipXFormat?: (v: string) => string
}) {
  const hasRight = series.some((s) => s.axis === 'right')
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: hasRight ? 0 : 8, left: -12, bottom: 0 }}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? CHART_COLORS[i]} stopOpacity={0.22} />
              <stop offset="100%" stopColor={s.color ?? CHART_COLORS[i]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
        <XAxis dataKey={x} tickFormatter={xFormat} {...axis} minTickGap={24} dy={6} />
        <YAxis yAxisId="left" {...axis} width={48} tickFormatter={tick} allowDecimals={series.some((s) => (s.axis ?? 'left') === 'left' && (s.digits ?? 1) > 0)} />
        {hasRight && <YAxis yAxisId="right" orientation="right" {...axis} width={40} tickFormatter={tick} />}
        <Tooltip
          cursor={{ stroke: 'hsl(var(--border))', strokeWidth: 1, fill: 'hsl(var(--fg) / 0.03)' }}
          content={<ChartTooltip series={series} xFormat={tooltipXFormat} />}
        />
        {series.map((s, i) => {
          const color = s.color ?? CHART_COLORS[i]
          const yAxisId = s.axis ?? 'left'
          if (s.type === 'bar')
            return <Bar key={s.key} yAxisId={yAxisId} dataKey={s.key} fill={color} radius={[4, 4, 0, 0]} maxBarSize={18} />
          if (s.type === 'line')
            return <Line key={s.key} yAxisId={yAxisId} dataKey={s.key} stroke={color} strokeWidth={2} dot={false} connectNulls />
          return (
            <Area
              key={s.key}
              yAxisId={yAxisId}
              type="monotone"
              dataKey={s.key}
              stroke={color}
              strokeWidth={2}
              fill={`url(#grad-${s.key})`}
              activeDot={{ r: 4, strokeWidth: 0 }}
              connectNulls
            />
          )
        })}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function MonthlyBars({ data, currency }: { data: { month: string; income: number; expense: number }[]; currency: string }) {
  const series: Serie[] = [
    { key: 'income', label: 'Recettes', unit: currency, digits: 0, color: CHART_COLORS[0] },
    { key: 'expense', label: 'Dépenses', unit: currency, digits: 0, color: CHART_COLORS[1] },
  ]
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -4, bottom: 0 }} barGap={4}>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 3" />
        <XAxis dataKey="month" tickFormatter={(v) => date(`${v}-01`, 'MMM yy')} {...axis} dy={6} />
        <YAxis {...axis} width={56} tickFormatter={(v) => num(v / 1000, 0) + ' k'} />
        <Tooltip
          cursor={{ fill: 'hsl(var(--fg) / 0.04)' }}
          content={<ChartTooltip series={series} xFormat={(v) => date(`${v}-01`, 'MMMM yyyy')} />}
        />
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[5, 5, 0, 0]} maxBarSize={28} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

export function Donut({ data, height = 180 }: { data: { label: string; value: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="label" innerRadius="64%" outerRadius="100%" paddingAngle={2} stroke="none">
          {data.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip
          content={({ active, payload }) =>
            active && payload?.length ? (
              <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-pop">
                <span className="font-semibold">{payload[0].name}</span> · {num(payload[0].value as number)}
              </div>
            ) : null
          }
        />
      </PieChart>
    </ResponsiveContainer>
  )
}

export function Sparkline({ data, dataKey, color = CHART_COLORS[0], height = 40 }: { data: Record<string, unknown>[]; dataKey: string; color?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
        <defs>
          <linearGradient id={`spark-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.75} fill={`url(#spark-${dataKey})`} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
