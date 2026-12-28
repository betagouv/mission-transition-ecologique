import { ThemeId } from '@tee/common'
import { projects } from '../../../static'
import { FaqQuestionItem } from '../../faq/types/shared'

export interface ProjectType {
  id: number
  title: string
  slug: string
  nameTag: string
  countEligiblePrograms: number
  shortDescription: string
  image: string
  titleLongDescription?: string
  longDescription: string
  titleMoreDescription?: string
  moreDescription: string
  themes: ThemeId[]
  mainTheme: ThemeId
  programs: string[]
  titleLinkedProjects?: string
  descriptionLinkedProjects?: string
  linkedProjects: ProjectId[]
  titleFaq?: string
  /** Keys are NAF rév. 2 codes, like the SIRENE ones */
  priority: ProjectPriority
  /** `priority` converted to NAF 2025, for external consumers of projects.json */
  priorityNaf2025: ProjectPriority
  highlightPriority: number | null
  /** NAF rév. 2 sections, compared to the SIRENE ones for the eligibility */
  sectors: string[]
  /** `sectors` converted to NAF 2025, for external consumers of projects.json */
  sectorsNaf2025: string[]
  metaTitle?: string
  metaDescription?: string
  faqs: FaqQuestionItem[]
}

export type ProjectId = (typeof projects)[number]['id']

export interface ProjectPriority {
  default: number
  [key: string]: number
}
