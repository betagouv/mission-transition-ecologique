import { UUID } from 'crypto'
import { DataProgramType } from '../program/types/domain'

export interface schemaProgram {
  id: UUID
  titre: string
  promesse: string
  description: string
  eligibilite: string
  types_aides: SchemaAideType[]
  porteurs: Porteur[]
  programmes_parents?: string
  url_source?: string
  cibles: Cible[]
  eligibilite_geographique: string[]
  eligibilite_geographique_exclusions?: string[]
  date_ouverture?: string
  date_cloture?: string
  date_mise_a_jour: string
  // Extension "professionnels" (schéma dispositif-aide-professionnels v0.2.0)
  base_juridique?: string
  eligibilite_effectif_minimal?: number
  eligibilite_effectif_maximal?: number
  eligibilite_categorie_taille_entreprise?: string[]
  eligibilite_annees_existence_minimal?: number
  eligibilite_forme_juridique?: string[]
  eligibilite_forme_juridique_exclusions?: string[]
  ciblage_secteur_activite: string[]
  ciblage_naf?: string[]
  ciblage_naf_exclusions?: string[]
  chainage_paiement?: string
}

type ListFields =
  | 'types_aides'
  | 'porteurs'
  | 'cibles'
  | 'eligibilite_geographique'
  | 'eligibilite_geographique_exclusions'
  | 'eligibilite_categorie_taille_entreprise'
  | 'eligibilite_forme_juridique'
  | 'eligibilite_forme_juridique_exclusions'
  | 'ciblage_secteur_activite'
  | 'ciblage_naf'
  | 'ciblage_naf_exclusions'

type NumberFields = 'eligibilite_effectif_minimal' | 'eligibilite_effectif_maximal' | 'eligibilite_annees_existence_minimal'

export type SchemaProgramCsv = Record<Exclude<keyof schemaProgram, ListFields | NumberFields>, string> &
  Record<ListFields | NumberFields, string>

// Ordre des colonnes du schéma dispositif-aide-professionnels v0.2.0
// https://github.com/etalab/schema-dispositif-aide/blob/v0.2.0/build/dispositif-aide-professionnels/schema.json
export const SCHEMA_FIELD_ORDER: (keyof SchemaProgramCsv)[] = [
  'id',
  'titre',
  'promesse',
  'description',
  'eligibilite',
  'types_aides',
  'porteurs',
  'programmes_parents',
  'url_source',
  'cibles',
  'eligibilite_geographique',
  'eligibilite_geographique_exclusions',
  'date_ouverture',
  'date_cloture',
  'date_mise_a_jour',
  'base_juridique',
  'eligibilite_effectif_minimal',
  'eligibilite_effectif_maximal',
  'eligibilite_categorie_taille_entreprise',
  'eligibilite_annees_existence_minimal',
  'eligibilite_forme_juridique',
  'eligibilite_forme_juridique_exclusions',
  'ciblage_secteur_activite',
  'ciblage_naf',
  'ciblage_naf_exclusions',
  'chainage_paiement'
]

export const DESCRIPTION_MAX_LENGTH = 5000
export const ALL_SECTORS_LABEL = "tous secteurs d'activité"
export const MICRO_ENTREPRENEUR_LEGAL_FORM = 'Microentrepreneur'
// Baserow utilise 31/12/2050 pour signifier "pas de date de fin"
export const NO_END_DATE_MIN_YEAR = 2050
// Sections NAF qui peuvent manquer sans exclure "tous secteurs d'activité" :
// O administration publique (portée par "cibles"), T ménages employeurs, U organisations extraterritoriales
export const OPTIONAL_SECTIONS_FOR_ALL_SECTORS: string[] = ['O', 'T', 'U']

export enum SchemaAideType {
  Assistance = 'assistance',
  AvantageFiscal = 'avantage fiscal',
  Conseil = 'conseil',
  Etude = 'étude',
  Financement = 'financement',
  Formation = 'formation',
  Information = 'information',
  Pret = 'prêt'
}

export interface Porteur {
  nom: string
  siren?: string
  roles: PorteurRole[]
}

export const DataProgramTypeToTypeAide: Record<DataProgramType, SchemaAideType[]> = {
  [DataProgramType.Study]: [SchemaAideType.Etude],
  [DataProgramType.TaxAdvantage]: [SchemaAideType.AvantageFiscal],
  [DataProgramType.Financing]: [SchemaAideType.Financement],
  [DataProgramType.FinancingStudy]: [SchemaAideType.Financement, SchemaAideType.Etude],
  [DataProgramType.Loan]: [SchemaAideType.Pret],
  [DataProgramType.Training]: [SchemaAideType.Formation],
  [DataProgramType.ActionTraining]: [SchemaAideType.Formation, SchemaAideType.Assistance],
  [DataProgramType.Awareness]: [SchemaAideType.Information],
  [DataProgramType.Undefined]: []
}

export enum Cible {
  Professionnels = 'professionnels',
  Particuliers = 'particuliers',
  Associations = 'associations',
  SecteurPublic = 'secteur public'
}

export enum PorteurRole {
  Diffuseur = 'diffuseur',
  Financeur = 'financeur',
  Instructeur = 'instructeur'
}

export const COG_MAPPING: Record<string, string> = {
  // 🇫🇷 Country
  France: 'PAYS-99100',

  // 🌍 Regions
  Guadeloupe: 'REG-01',
  Martinique: 'REG-02',
  Guyane: 'REG-03',
  'La Réunion': 'REG-04',
  Mayotte: 'REG-06',
  'Île-de-France': 'REG-11',
  'Centre-Val de Loire': 'REG-24',
  'Bourgogne-Franche-Comté': 'REG-27',
  Normandie: 'REG-28',
  'Hauts-de-France': 'REG-32',
  'Grand Est': 'REG-44',
  'Pays de la Loire': 'REG-52',
  Bretagne: 'REG-53',
  'Nouvelle-Aquitaine': 'REG-75',
  Occitanie: 'REG-76',
  'Auvergne-Rhône-Alpes': 'REG-84',
  "Provence-Alpes-Côte d'Azur": 'REG-93',
  Corse: 'REG-94',

  // 🏞️ Departments / Collectivité d'outre-mer
  'Alpes-de-Haute-Provence': 'DEP-04',
  'Hautes-Alpes': 'DEP-05',
  'Alpes-Maritimes': 'DEP-06',
  'Bouches-du-Rhône': 'DEP-13',
  Var: 'DEP-83',
  Vaucluse: 'DEP-84',
  'Eure-et-Loir': 'DEP-28',
  Loiret: 'DEP-45',
  Landes: 'DEP-40',
  'Seine-et-Marne': 'DEP-77',
  Jura: 'DEP-39',
  'Saint-Martin': 'COM-978',
  'Terres australes et antarctiques françaises': 'COM-984',
  'Wallis et Futuna': 'COM-986',
  'Nouvelle-Calédonie': 'COM-988',
  'Polynésie française': 'COM-987',
  'Saint-Barthélemy': 'COM-977',
  'Saint-Pierre-Et-Miquelon': 'COM-975'
}
