import {
  Beef,
  Bird,
  Cloud,
  Fish,
  Mountain,
  PawPrint,
  PiggyBank,
  Rabbit,
  type LucideIcon,
} from 'lucide-react'
import type { BuildingKind, HealthKind, Production, ReproKind, Role, SpeciesCategory, StockCategory } from './types'

export const SPECIES_META: Record<SpeciesCategory, { label: string; icon: LucideIcon; tone: string }> = {
  poultry: { label: 'Volaille', icon: Bird, tone: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' },
  pig: { label: 'Porcin', icon: PiggyBank, tone: 'bg-pink-100 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300' },
  cattle: { label: 'Bovin', icon: Beef, tone: 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300' },
  sheep: { label: 'Ovin', icon: Cloud, tone: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300' },
  goat: { label: 'Caprin', icon: Mountain, tone: 'bg-stone-100 text-stone-700 dark:bg-stone-500/15 dark:text-stone-300' },
  rabbit: { label: 'Lapin', icon: Rabbit, tone: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' },
  fish: { label: 'Poisson', icon: Fish, tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' },
  other: { label: 'Autre', icon: PawPrint, tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
}

export const PRODUCTION_LABEL: Record<Production, string> = {
  meat: 'Viande',
  eggs: 'Œufs',
  milk: 'Lait',
  breeding: 'Reproduction',
  mixed: 'Mixte',
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Propriétaire',
  manager: 'Gestionnaire',
  worker: 'Opérateur',
  viewer: 'Lecteur',
}

export const ROLE_HELP: Record<Role, string> = {
  owner: 'Tous les droits, y compris la gestion de l’organisation.',
  manager: 'Gère lots, bâtiments, stocks, finances et membres.',
  worker: 'Saisies terrain : journal, santé, reproduction, mouvements de stock.',
  viewer: 'Consultation uniquement.',
}

export const BUILDING_KINDS: { value: BuildingKind; label: string }[] = [
  { value: 'poultry_house', label: 'Poulailler' },
  { value: 'pigsty', label: 'Porcherie' },
  { value: 'barn', label: 'Étable / stabulation' },
  { value: 'sheepfold', label: 'Bergerie / chèvrerie' },
  { value: 'hutch', label: 'Clapier' },
  { value: 'pond', label: 'Bassin' },
  { value: 'pasture', label: 'Pâturage / parc' },
  { value: 'other', label: 'Autre' },
]

export const HEALTH_KINDS: { value: HealthKind; label: string }[] = [
  { value: 'vaccination', label: 'Vaccination' },
  { value: 'treatment', label: 'Traitement' },
  { value: 'disease', label: 'Maladie / symptôme' },
  { value: 'deworming', label: 'Déparasitage' },
  { value: 'vet_visit', label: 'Visite vétérinaire' },
  { value: 'quarantine', label: 'Quarantaine' },
  { value: 'other', label: 'Autre' },
]

export const REPRO_KINDS: { value: ReproKind; label: string }[] = [
  { value: 'heat', label: 'Chaleurs' },
  { value: 'insemination', label: 'Insémination' },
  { value: 'mating', label: 'Saillie' },
  { value: 'pregnancy_check', label: 'Diagnostic de gestation' },
  { value: 'birth', label: 'Mise bas / éclosion' },
  { value: 'weaning', label: 'Sevrage' },
  { value: 'abortion', label: 'Avortement' },
]

export const STOCK_CATEGORIES: { value: StockCategory; label: string }[] = [
  { value: 'feed', label: 'Aliment' },
  { value: 'supplement', label: 'Complément / minéraux' },
  { value: 'medicine', label: 'Médicament' },
  { value: 'vaccine', label: 'Vaccin' },
  { value: 'litter', label: 'Litière' },
  { value: 'hygiene', label: 'Hygiène / désinfection' },
  { value: 'equipment', label: 'Matériel' },
  { value: 'other', label: 'Autre' },
]

export const EXPENSE_CATEGORIES = [
  { value: 'feed', label: 'Alimentation' },
  { value: 'health', label: 'Santé / vétérinaire' },
  { value: 'animals', label: 'Achat d’animaux' },
  { value: 'labor', label: 'Main-d’œuvre' },
  { value: 'energy', label: 'Énergie / eau' },
  { value: 'equipment', label: 'Matériel / entretien' },
  { value: 'transport', label: 'Transport' },
  { value: 'supplies', label: 'Fournitures' },
  { value: 'other', label: 'Divers' },
]

export const INCOME_CATEGORIES = [
  { value: 'sale_animals', label: 'Vente d’animaux' },
  { value: 'sale_eggs', label: 'Vente d’œufs' },
  { value: 'sale_milk', label: 'Vente de lait' },
  { value: 'sale_other', label: 'Autres ventes' },
  { value: 'subsidy', label: 'Subvention / aide' },
  { value: 'other', label: 'Divers' },
]

export const CLOSING_REASONS = [
  { value: 'sold', label: 'Vente' },
  { value: 'slaughtered', label: 'Abattage' },
  { value: 'culled', label: 'Réforme' },
  { value: 'transferred', label: 'Transfert' },
  { value: 'other', label: 'Autre' },
]

export const CURRENCIES = ['EUR', 'XOF', 'XAF', 'MAD', 'TND', 'DZD', 'CHF', 'CAD', 'USD', 'GBP']

/** Types de bâtiments adaptés à chaque catégorie d'espèce (les parcs et « autre » conviennent à tous). */
export const BUILDING_FIT: Record<SpeciesCategory, BuildingKind[]> = {
  poultry: ['poultry_house'],
  pig: ['pigsty'],
  cattle: ['barn', 'pasture'],
  sheep: ['sheepfold', 'pasture'],
  goat: ['sheepfold', 'pasture'],
  rabbit: ['hutch'],
  fish: ['pond'],
  other: [],
}

export function buildingFits(kind: BuildingKind, category?: SpeciesCategory) {
  if (!category) return true
  return kind === 'other' || kind === 'pasture' || BUILDING_FIT[category].includes(kind)
}

export const STOCK_UNITS = ['kg', 'L', 'sac', 'dose', 'flacon', 'unité', 'balle', 'botte', 'boîte']
