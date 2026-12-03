export type UUID = string
export type Role = 'owner' | 'manager' | 'worker' | 'viewer'

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface User {
  id: UUID
  email: string
  first_name: string
  last_name: string
  phone: string
  full_name: string
  date_joined: string
}

export interface Organization {
  id: UUID
  name: string
  currency: string
  legal_id: string
  address: string
  is_demo: boolean
  role: Role
  farms_count: number
  members_count: number
}

export interface Member {
  id: UUID
  user: UUID
  email: string
  full_name: string
  role: Role
  role_label: string
  farms: UUID[]
  batches: UUID[]
  scope: string
  can_view_finances: boolean
  expires_at: string | null
  is_expired: boolean
  last_login: string | null
  invited_by_name: string | null
  created_at: string
  temporary_password?: string | null
}

export interface FarmAccess {
  /** Accès à toute la ferme (sinon limité à certains lots). */
  full: boolean
  /** Lots autorisés (null = tous). */
  batches: UUID[] | null
  finance: boolean
}

export interface Farm {
  id: UUID
  organization: UUID
  organization_name: string
  currency: string
  is_demo: boolean
  name: string
  code: string
  location: string
  area_ha: string | null
  description: string
  is_active: boolean
  role: Role | null
  access: FarmAccess | null
  buildings_count: number
  active_batches: number
}

export type BuildingKind = 'poultry_house' | 'pigsty' | 'barn' | 'sheepfold' | 'hutch' | 'pond' | 'pasture' | 'other'

export interface Building {
  id: UUID
  farm: UUID
  name: string
  code: string
  kind: BuildingKind
  kind_label: string
  capacity: number
  area_m2: string | null
  is_active: boolean
  notes: string
  occupancy: number
  active_batches: number
}

export type SpeciesCategory = 'poultry' | 'pig' | 'cattle' | 'sheep' | 'goat' | 'rabbit' | 'fish' | 'other'
export type Production = 'meat' | 'eggs' | 'milk' | 'breeding' | 'mixed'

export interface Species {
  id: UUID
  code: string
  name: string
  category: SpeciesCategory
  category_label: string
  production: Production
  production_label: string
  gestation_days: number | null
  typical_cycle_days: number | null
}

export interface Batch {
  id: UUID
  farm: UUID
  building: UUID | null
  building_name: string | null
  species: UUID
  species_name: string
  species_category: SpeciesCategory
  species_production: Production
  code: string
  name: string
  breed: string
  start_date: string
  initial_count: number
  initial_age_days: number
  initial_avg_weight_kg: string | null
  purchase_unit_cost: string | null
  purchase_total: number | null
  target_end_date: string | null
  status: 'active' | 'closed'
  status_label: string
  end_date: string | null
  closing_reason: string
  notes: string
  current_count: number
  losses: number
  sold: number
  age_days: number
  last_log_date: string | null
}

export interface DailyLog {
  id: UUID
  batch: UUID
  batch_code: string
  date: string
  mortality: number
  culls: number
  feed_kg: string
  feed_item: UUID | null
  feed_item_name: string | null
  water_l: string | null
  eggs: number
  milk_l: string
  avg_weight_kg: string | null
  temperature_c: string | null
  notes: string
  recorded_by: string | null
}

export type HealthKind = 'vaccination' | 'treatment' | 'disease' | 'deworming' | 'vet_visit' | 'quarantine' | 'other'

export interface HealthEvent {
  id: UUID
  farm: UUID
  batch: UUID | null
  batch_code: string | null
  date: string
  kind: HealthKind
  kind_label: string
  status: 'planned' | 'done' | 'cancelled'
  status_label: string
  title: string
  product: string
  dose: string
  animals_count: number | null
  veterinarian: string
  withdrawal_days: number
  withdrawal_end: string | null
  next_due_date: string | null
  stock_item: UUID | null
  stock_item_name: string | null
  stock_quantity: string | null
  cost: string | null
  notes: string
  recorded_by: string | null
}

export type ReproKind = 'heat' | 'insemination' | 'mating' | 'pregnancy_check' | 'birth' | 'weaning' | 'abortion'

export interface ReproductionEvent {
  id: UUID
  farm: UUID
  batch: UUID
  batch_code: string
  date: string
  kind: ReproKind
  kind_label: string
  female_id: string
  male_id: string
  result: '' | 'positive' | 'negative' | 'unknown'
  result_label: string
  expected_date: string | null
  born_alive: number
  stillborn: number
  weaned: number
  notes: string
}

export type StockCategory = 'feed' | 'medicine' | 'vaccine' | 'supplement' | 'litter' | 'equipment' | 'hygiene' | 'other'

export interface StockItem {
  id: UUID
  farm: UUID
  name: string
  category: StockCategory
  category_label: string
  unit: string
  target_category: SpeciesCategory | ''
  quantity: string
  reorder_level: string
  avg_unit_cost: string
  stock_value: string
  is_low: boolean
  supplier: string
  notes: string
  is_active: boolean
  unpriced_outflows: number
}

export interface StockMovement {
  id: UUID
  item: UUID
  item_name: string
  item_unit: string
  kind: 'in' | 'out' | 'loss' | 'adjustment'
  kind_label: string
  date: string
  quantity: string
  delta: string
  unit_cost: string | null
  total_cost: string | null
  batch: UUID | null
  batch_code: string | null
  reference: string
  reason: string
  source: 'manual' | 'daily_log' | 'health_event'
  recorded_by: string | null
}

export interface Transaction {
  id: UUID
  farm: UUID
  batch: UUID | null
  batch_code: string | null
  date: string
  kind: 'expense' | 'income'
  kind_label: string
  category: string
  category_label: string
  label: string
  amount: string
  quantity: string | null
  animals_out: number | null
  employee: UUID | null
  employee_name: string | null
  origin: 'manual' | 'stock_purchase' | 'batch_purchase' | 'health' | 'payroll' | 'sale'
  origin_label: string
  counterparty: string
  reference: string
  notes: string
  is_automatic: boolean
}

export interface FinanceSummary {
  income: number
  expense: number
  margin: number
  monthly: { month: string; income: number; expense: number }[]
  by_category: { kind: 'income' | 'expense'; category: string; label: string; total: number }[]
}

export interface Alert {
  level: 'critical' | 'warning' | 'info'
  kind: string
  title: string
  detail: string
  link: string | null
  date: string | null
}

export interface BatchPerformance {
  batch: UUID
  code: string
  production: Production
  duration_days: number
  age_days: number
  initial_count: number
  current_count: number
  mortality: number
  culls: number
  sold: number
  mortality_rate: number | null
  survival_rate: number | null
  occupancy_rate: number | null
  feed_total_kg: number
  feed_per_head_day_g: number | null
  eggs_total: number
  laying_rate: number | null
  milk_total_l: number
  milk_per_head_day_l: number | null
  last_weight_kg: number | null
  adg_g: number | null
  weight_gain_kg: number | null
  fcr: number | null
  income: number
  expense: number
  consumption_cost: number
  costs: { key: 'animals' | 'feed' | 'health' | 'labor' | 'other'; label: string; amount: number }[]
  unpriced: { item: string; quantity: number; unit: string }[]
  margin: number
  margin_per_head: number
  unit_cost: { label: string; value: number } | null
  last_log_date: string | null
  logs_count: number
  series: {
    date: string
    present: number
    mortality: number
    feed_kg: number
    eggs: number
    milk_l: number
    avg_weight_kg: number | null
    laying_rate: number | null
  }[] | null
  species_name?: string
  species_category?: SpeciesCategory
  building_name?: string | null
}

export interface PeriodTotals {
  mortality: number
  culls: number
  feed_kg: number
  eggs: number
  milk_l: number
  income: number
  expense: number
  margin: number
}

export interface Dashboard {
  farm: UUID
  period_days: number
  period_start: string
  headcount: number
  capacity: number
  occupancy_rate: number | null
  active_batches: number
  by_category: { category: SpeciesCategory; label: string; headcount: number; batches: number }[]
  current: PeriodTotals & { mortality_rate: number | null; laying_rate: number | null }
  previous: PeriodTotals
  stock_value: number
  series: { date: string; mortality: number; feed_kg: number; eggs: number; milk_l: number }[]
  batches: BatchPerformance[]
  alerts: Alert[]
}

export interface AgendaItem {
  date: string
  type: 'health' | 'reminder' | 'birth' | 'batch_end'
  title: string
  subtitle: string
  batch: string | null
  overdue: boolean
}

export interface AuditEntry {
  id: number
  timestamp: string
  user_name: string | null
  action: 'create' | 'update' | 'delete'
  action_label: string
  model: string
  object_id: string
  object_repr: string
  farm: UUID | null
  farm_name: string | null
  changes: Record<string, unknown>
}

export interface Employee {
  id: UUID
  farm: UUID
  first_name: string
  last_name: string
  full_name: string
  position: string
  phone: string
  pay_basis: 'monthly' | 'daily'
  pay_basis_label: string
  pay_rate: string
  start_date: string | null
  end_date: string | null
  is_active: boolean
  batches: UUID[]
  batch_codes: string[]
  notes: string
  total_paid: string | null
  last_paid: string | null
}

export type Profitability = BatchPerformance & {
  species_name: string
  species_category: SpeciesCategory
  status: 'active' | 'closed'
  name: string
  start_date: string
}

export interface LedgerLine {
  date: string
  kind: 'income' | 'expense'
  family: 'animals' | 'feed' | 'health' | 'labor' | 'other'
  label: string
  source: string
  origin: string
  amount: number
  transaction?: UUID
  editable: boolean
  unpriced?: boolean
  period?: string
}
