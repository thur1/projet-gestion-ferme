import type { Production, SpeciesCategory } from './types'

/** Libellés et champs de la saisie journalière adaptés à l'espèce élevée. */
export interface LogProfile {
  animals: string
  cullsLabel: string
  cullsHint: string
  water: boolean
  tempLabel: string
  weightLabel: string
  weightHint: string
  sampleHint: string
  feedHint: string
}

const DEFAULT: LogProfile = {
  animals: 'animaux',
  cullsLabel: 'Réformes / sorties',
  cullsHint: 'Animaux retirés vivants (réforme, transfert). Les ventes passent par « Vendre ».',
  water: true,
  tempLabel: 'Température du bâtiment',
  weightLabel: 'Poids moyen (kg)',
  weightHint: 'Poids moyen d’un animal, si une pesée a été faite',
  sampleHint: 'Pesez quelques animaux représentatifs, puis divisez le poids total par leur nombre.',
  feedHint: 'Quantité totale d’aliment distribuée au lot aujourd’hui',
}

export function logProfile(category: SpeciesCategory, production: Production): LogProfile {
  switch (category) {
    case 'fish':
      return {
        animals: 'poissons',
        cullsLabel: 'Retraits (hors vente)',
        cullsHint: 'Poissons retirés vivants : transfert, tri, échantillons. Les ventes passent par « Vendre ».',
        water: false,
        tempLabel: 'Température de l’eau',
        weightLabel: 'Poids moyen d’un poisson (kg)',
        weightHint: 'Biométrie : à faire toutes les 1 à 2 semaines',
        sampleHint: 'Pêchez 20 à 50 poissons, pesez-les ensemble, puis divisez par leur nombre.',
        feedHint: 'Total d’aliment (granulés) distribué au bassin aujourd’hui',
      }
    case 'poultry':
      return {
        ...DEFAULT,
        animals: 'volailles',
        cullsLabel: production === 'eggs' ? 'Réformes / retraits' : 'Retraits / tris',
        cullsHint: 'Volailles retirées vivantes (chétives, malades, réforme). Les ventes passent par « Vendre ».',
        weightHint: 'Pesée hebdomadaire conseillée',
        sampleHint: 'Pesez 50 à 100 sujets pris à différents endroits du bâtiment, puis divisez par leur nombre.',
      }
    case 'pig':
      return { ...DEFAULT, animals: 'porcs', weightHint: 'Pesée toutes les 2 semaines conseillée' }
    case 'cattle':
    case 'sheep':
    case 'goat':
      return { ...DEFAULT, tempLabel: 'Température ambiante', weightHint: 'Si une pesée (ou estimation au ruban) a été faite' }
    default:
      return DEFAULT
  }
}
