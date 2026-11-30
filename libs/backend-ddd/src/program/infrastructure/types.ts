import { Operators } from '@tee/data'

export type ConditionalYaml = {
  'une de ces conditions'?: string[]
  'toutes ces conditions'?: string[]
  'opérateur de contact': Operators
  'autres opérateurs': Operators[]
  url: string
  'Montant du dispositif': string
  'Durée du dispositif': string
  'Eligibilité taille': string
  "autres critères d'éligibilité": string[]
}
