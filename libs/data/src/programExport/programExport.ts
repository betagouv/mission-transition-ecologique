import path from 'path'
import fs from 'fs'
import { parse } from 'csv-parse/sync'
import { stringify } from 'csv-stringify/sync'
import { fileURLToPath } from 'url'
import { ProgramUtils } from '../program/utils/programUtils'
import {
  ALL_SECTORS_LABEL,
  Cible,
  COG_MAPPING,
  DataProgramTypeToTypeAide,
  DESCRIPTION_MAX_LENGTH,
  MICRO_ENTREPRENEUR_LEGAL_FORM,
  NO_END_DATE_MIN_YEAR,
  OPTIONAL_SECTIONS_FOR_ALL_SECTORS,
  Porteur,
  PorteurRole,
  SCHEMA_FIELD_ORDER,
  schemaProgram,
  SchemaProgramCsv
} from './type'
import { DataProgram, GeographicAreas, GeographicCoverage } from '../program/types/domain'
import { ProgramBaserow } from '../common/baserow/programBaserow'
import { randomUUID, UUID } from 'crypto'
import { BaserowSectors, SectorKeys } from '../common/baserow/types'
import { Logger } from '../common/logger/logger'
import { LoggerType } from '../common/logger/types'
import { ProjectBaserow } from '../common/baserow/projectBaserow'
import { DataProject } from '../project/types/domain'
import { Operator } from '../operators/types/domain'

export class ProgramExport {
  private readonly _dirname = path.dirname(fileURLToPath(import.meta.url))
  private readonly _outputFilePath: string = path.join(this._dirname, '../../static/data_gouv_export.csv')
  private readonly _teeBaseUrl = 'https://mission-transition-ecologique.beta.gouv.fr'
  private readonly _dataGouvUtm = '?utm_campaign=openData'

  async exportAsCsv(): Promise<void> {
    const programs = await new ProgramBaserow().getPrograms(false)
    const projects = await new ProjectBaserow('', new Logger(LoggerType.Project)).getProdProjects(false)

    const previousExportedPrograms = this._readPreviousCSV()

    const prodPrograms = programs.filter((program) => ProgramUtils.isInProd(program))
    const previousIds = this._matchPreviousIds(prodPrograms, previousExportedPrograms)
    const schemaPrograms: schemaProgram[] = prodPrograms.map((program) =>
      this._convertFromDataTypeToSchemaType(program, projects, previousIds.get(program['Id fiche dispositif']))
    )

    const csvString = this._flattenProgramsAndCreateCsv(schemaPrograms)
    fs.writeFileSync(this._outputFilePath, csvString, 'utf-8')
  }

  // Conserve l'id d'un export à l'autre (clé : "Id fiche dispositif"), en deux passes pour ne pas dépendre de l'ordre :
  // 1. par url_source (construite à partir de l'"Id fiche dispositif", unique) ;
  // 2. en secours, par titre (cas d'un changement d'"Id fiche dispositif"), uniquement parmi les lignes précédentes
  //    dont l'url n'est plus exportée, et seulement si le titre désigne une seule ligne et un seul dispositif.
  private _matchPreviousIds(programs: DataProgram[], previousPrograms: SchemaProgramCsv[]): Map<string, UUID> {
    const ids = new Map<string, UUID>()
    const usedIds = new Set<string>()
    const currentUrls = new Set(programs.map((program) => this._getProgramUrl(program)))

    for (const program of programs) {
      const previous = previousPrograms.find((p) => p.url_source === this._getProgramUrl(program))
      if (previous && !usedIds.has(previous.id)) {
        ids.set(program['Id fiche dispositif'], previous.id as UUID)
        usedIds.add(previous.id)
      }
    }

    for (const program of programs.filter((p) => !ids.has(p['Id fiche dispositif']))) {
      const sameTitlePrograms = programs.filter((p) => p.Titre === program.Titre)
      const candidates = previousPrograms.filter((p) => p.titre === program.Titre && !currentUrls.has(p.url_source) && !usedIds.has(p.id))
      if (sameTitlePrograms.length === 1 && candidates.length === 1) {
        console.log(`INFO, id repris par titre (url changée) : ${program.Titre}`)
        ids.set(program['Id fiche dispositif'], candidates[0].id as UUID)
        usedIds.add(candidates[0].id)
      }
    }

    return ids
  }

  private _getProgramUrl(program: DataProgram): string {
    return `${this._teeBaseUrl}/aides-entreprise/${program['Id fiche dispositif']}${this._dataGouvUtm}`
  }

  private _readPreviousCSV(): SchemaProgramCsv[] {
    if (!fs.existsSync(this._outputFilePath)) {
      return []
    }

    const content = fs.readFileSync(this._outputFilePath, 'utf-8')
    const records: SchemaProgramCsv[] = parse(content, {
      columns: true,
      skip_empty_lines: true
    })
    return records
  }

  private _convertFromDataTypeToSchemaType(original: DataProgram, projects: DataProject[], previousId?: UUID): schemaProgram {
    const selectedNafSections = this._getSelectedNafSections(original)
    const coversAllSectors = this._coversAllSectors(selectedNafSections)

    const schema: schemaProgram = {
      id: previousId || randomUUID(),
      titre: original.Titre,
      promesse: original.Promesse,
      description: this._buildDescription(original, projects),
      eligibilite: this._createEligibility(original),
      types_aides: DataProgramTypeToTypeAide[original["Nature de l'aide"]],
      porteurs: this._formatOperators(original['Opérateur de contact'], original['Autres opérateurs']),
      url_source: this._getProgramUrl(original),
      cibles: this._getCibles(original),
      eligibilite_geographique: this._getGeographicCoverage(original['Couverture géographique'], original['Zones géographiques']),
      date_ouverture: this._formatDate(original.DISPOSITIF_DATE_DEBUT),
      date_cloture: this._formatEndDate(original.DISPOSITIF_DATE_FIN),
      date_mise_a_jour: this._getLastUpdateDate(original),
      // Extension "professionnels"
      eligibilite_effectif_minimal: this._getMinEmployees(original),
      eligibilite_effectif_maximal: this._getMaxEmployees(original),
      eligibilite_annees_existence_minimal: this._parseMinimalYearsOfExistence(original['Eligibilité Existence']),
      eligibilite_forme_juridique_exclusions: this._excludesMicroEntrepreneur(original) ? [MICRO_ENTREPRENEUR_LEGAL_FORM] : [],
      ciblage_secteur_activite: coversAllSectors ? [ALL_SECTORS_LABEL] : this._getSectorLabels(selectedNafSections, original),
      ciblage_naf: coversAllSectors ? [] : selectedNafSections
    }

    return schema
  }

  private _flattenProgramsAndCreateCsv(schemaPrograms: schemaProgram[]): string {
    const csvPrograms: Partial<SchemaProgramCsv>[] = schemaPrograms.map((program) => ({
      id: program.id,
      titre: program.titre,
      promesse: program.promesse,
      description: program.description,
      eligibilite: program.eligibilite,
      types_aides: this._joinOrEmpty(program.types_aides),
      porteurs: JSON.stringify(program.porteurs),
      url_source: program.url_source,
      cibles: this._joinOrEmpty(program.cibles),
      eligibilite_geographique: this._joinOrEmpty(program.eligibilite_geographique),
      eligibilite_geographique_exclusions: this._joinOrEmpty(program.eligibilite_geographique_exclusions),
      date_ouverture: program.date_ouverture,
      date_cloture: program.date_cloture,
      date_mise_a_jour: program.date_mise_a_jour,
      eligibilite_effectif_minimal: program.eligibilite_effectif_minimal?.toString(),
      eligibilite_effectif_maximal: program.eligibilite_effectif_maximal?.toString(),
      eligibilite_categorie_taille_entreprise: this._joinOrEmpty(program.eligibilite_categorie_taille_entreprise),
      eligibilite_annees_existence_minimal: program.eligibilite_annees_existence_minimal?.toString(),
      eligibilite_forme_juridique: this._joinOrEmpty(program.eligibilite_forme_juridique),
      eligibilite_forme_juridique_exclusions: this._joinOrEmpty(program.eligibilite_forme_juridique_exclusions),
      ciblage_secteur_activite: this._joinOrEmpty(program.ciblage_secteur_activite),
      ciblage_naf: this._joinOrEmpty(program.ciblage_naf),
      ciblage_naf_exclusions: this._joinOrEmpty(program.ciblage_naf_exclusions)
      // programmes_parents, base_juridique, chainage_paiement : pas de source dans Baserow, laissés vides
    }))

    const reorderedPrograms = csvPrograms.map((row) => SCHEMA_FIELD_ORDER.map((fieldName) => row[fieldName] ?? ''))
    reorderedPrograms.unshift(SCHEMA_FIELD_ORDER)
    return stringify(reorderedPrograms, { quoted: true, quoted_empty: true })
  }

  private _getCibles(program: DataProgram): Cible[] {
    return program['Est ouvert aux administrations publiques'] ? [Cible.Professionnels, Cible.SecteurPublic] : [Cible.Professionnels]
  }

  private _getSelectedNafSections(program: DataProgram): string[] {
    return (Object.keys(SectorKeys) as (keyof typeof SectorKeys)[])
      .filter((key) => program[key as keyof BaserowSectors])
      .map((key) => SectorKeys[key])
  }

  // "Tous secteurs" = toutes les sections NAF A à U cochées, à l'exception possible de O (administration publique,
  // portée par la colonne "cibles"), T (ménages employeurs) et U (organisations extraterritoriales).
  private _coversAllSectors(selectedSections: string[]): boolean {
    return Object.values(SectorKeys)
      .filter((section) => !OPTIONAL_SECTIONS_FOR_ALL_SECTORS.includes(section))
      .every((section) => selectedSections.includes(section))
  }

  private _getSectorLabels(selectedSections: string[], program: DataProgram): string[] {
    if (selectedSections.length === 0) {
      console.warn(`WARNING, aucun secteur NAF coché : ${program['Id fiche dispositif']}`)
      return [ALL_SECTORS_LABEL]
    }
    return (Object.keys(SectorKeys) as (keyof typeof SectorKeys)[])
      .filter((key) => selectedSections.includes(SectorKeys[key]))
      .map((key) => key.substring(1).replace(/\|/g, '/'))
  }

  // Baserow renvoie minEff / maxEff sous forme de chaînes ("249") malgré le typage number
  private _parseInteger(value?: number | string | null): number | undefined {
    if (value === undefined || value === null || String(value).trim() === '') {
      return undefined
    }
    const parsed = Number(String(value).trim())
    if (!Number.isInteger(parsed)) {
      console.warn(`WARNING, entier non reconnu : "${value}"`)
      return undefined
    }
    return parsed
  }

  // Un minimum de 0 salarié équivaut à l'absence de minimum
  private _getMinEmployees(program: DataProgram): number | undefined {
    const min = this._parseInteger(program.minEff)
    return min !== undefined && min > 0 ? min : undefined
  }

  private _getMaxEmployees(program: DataProgram): number | undefined {
    return this._parseInteger(program.maxEff)
  }

  // Même règle que l'éligibilité du site (eligibilityDto) : exclus sauf si "oui"
  private _excludesMicroEntrepreneur(program: DataProgram): boolean {
    return (program.microEntrepreneur ?? '').trim().toLowerCase() !== 'oui'
  }

  // "Au moins 3 ans d'activité" -> 3 ; ignoré si la condition contient une alternative ("... ou ...")
  private _parseMinimalYearsOfExistence(text?: string | null): number | undefined {
    if (!text || / ou /i.test(text)) {
      return undefined
    }
    const match = text.match(/au moins\s+(\d+|un|une)\s+an/i)
    if (!match) {
      return undefined
    }
    return /^\d+$/.test(match[1]) ? parseInt(match[1], 10) : 1
  }

  // Limite du schéma : 5000 caractères. Si la description est trop longue, on retire d'abord les liens des étapes
  // d'activation, puis en dernier recours on coupe à une fin de ligne (jamais au milieu d'un lien).
  private _buildDescription(program: DataProgram, projects: DataProject[]): string {
    const full = this._createDescription(program, projects, true)
    if (full.length <= DESCRIPTION_MAX_LENGTH) {
      return full
    }
    const withoutStepLinks = this._createDescription(program, projects, false)
    if (withoutStepLinks.length <= DESCRIPTION_MAX_LENGTH) {
      console.warn(`WARNING, description trop longue (${full.length}), liens des étapes retirés : ${program.Titre}`)
      return withoutStepLinks
    }
    console.warn(`WARNING, description trop longue (${withoutStepLinks.length}), coupée à une fin de ligne : ${program.Titre}`)
    const cutIndex = withoutStepLinks.lastIndexOf('\n', DESCRIPTION_MAX_LENGTH - 2)
    return withoutStepLinks.substring(0, cutIndex > 0 ? cutIndex : DESCRIPTION_MAX_LENGTH - 2) + '\n…'
  }

  private _getLastUpdateDate(program: DataProgram): string {
    const lastModification = (program as DataProgram & { 'Dernière modification'?: string })['Dernière modification']
    return this._formatDate(lastModification) ?? this._toIsoDateTime(new Date())
  }

  private _joinOrEmpty(value?: string[] | string): string {
    if (!value) {
      return ''
    }
    return Array.isArray(value) ? value.join('|') : value
  }

  private _formatOperators(contactOperators: Operator[], otherOperators: Operator[]): Porteur[] {
    const operatorMap = new Map<number, Porteur>()

    for (const operator of contactOperators) {
      if (operator.tag === 'CCI ou CMA') {
        operatorMap.set(24, {
          nom: 'CCI FRANCE',
          siren: '187500020',
          roles: [PorteurRole.Instructeur, PorteurRole.Diffuseur]
        })
        operatorMap.set(40, {
          nom: 'CMA FRANCE (APCM)',
          siren: '187500046',
          roles: [PorteurRole.Instructeur, PorteurRole.Diffuseur]
        })
        continue
      }
      this._warnOnMissing(operator)
      operatorMap.set(operator.id, this._toPorteur(operator, [PorteurRole.Instructeur, PorteurRole.Diffuseur]))
    }

    for (const operator of otherOperators) {
      this._warnOnMissing(operator)
      const existing = operatorMap.get(operator.id)
      if (!existing) {
        operatorMap.set(operator.id, this._toPorteur(operator, [PorteurRole.Diffuseur]))
      }
    }

    return Array.from(operatorMap.values())
  }

  // nom normalisé (nom de l'API recherche entreprises) à défaut le nom Baserow ; siren omis s'il est inconnu
  private _toPorteur(operator: Operator, roles: PorteurRole[]): Porteur {
    return {
      nom: operator.normalizedName || operator.name,
      ...(operator.siren ? { siren: operator.siren } : {}),
      roles
    }
  }

  private _warnOnMissing(operator: Operator): void {
    !operator.siren && console.log(`WARNING, Missing siren: ${operator.name}, ${operator.id}`)
    !operator.normalizedName && console.log(`WARNING, Missing Nom normalisé: ${operator.name}, ${operator.id}`)
  }

  private _getGeographicCoverage(coverage: GeographicCoverage, geographicAreas: GeographicAreas[] = []): string[] {
    if (coverage.Name === 'National') {
      return ['PAYS-99100']
    }
    return geographicAreas
      .map((area) => {
        const code = COG_MAPPING[area.Name]
        if (!code) {
          console.warn(`COG not found for geographic area: "${area.Name}"`)
        }
        return code
      })
      .filter((code): code is string => !!code)
  }

  // Baserow renvoie les dates au format JJ/MM/AAAA (champs texte) ou AAAA-MM-JJ (champs date).
  // `new Date('JJ/MM/AAAA')` les lit en MM/JJ/AAAA : on parse donc explicitement.
  private _parseDate(input?: string | null): { year: number; month: number; day: number } | undefined {
    if (!input) {
      return undefined
    }
    const trimmed = input.trim()
    const frenchDate = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    const isoDate = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/)
    const [year, month, day] = frenchDate
      ? [Number(frenchDate[3]), Number(frenchDate[2]), Number(frenchDate[1])]
      : isoDate
        ? [Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3])]
        : [NaN, NaN, NaN]

    const date = new Date(Date.UTC(year, month - 1, day))
    if (isNaN(date.getTime()) || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      console.warn(`WARNING, date non reconnue : "${input}"`)
      return undefined
    }
    return { year, month, day }
  }

  // Début de journée, heure de Paris : AAAA-MM-JJT00:00:00+01:00
  private _formatDate(input?: string | null): string | undefined {
    const date = this._parseDate(input)
    return date && this._toParisDateTime(date, '00:00:00')
  }

  // Fin de journée, heure de Paris (l'aide est ouverte toute la journée de clôture).
  // Une année >= 2050 (31/12/2050 dans Baserow) signifie "pas de date de fin" : champ laissé vide.
  private _formatEndDate(input?: string | null): string | undefined {
    const date = this._parseDate(input)
    if (!date || date.year >= NO_END_DATE_MIN_YEAR) {
      return undefined
    }
    return this._toParisDateTime(date, '23:59:59')
  }

  private _toParisDateTime(date: { year: number; month: number; day: number }, time: string): string {
    const [hours, minutes, seconds] = time.split(':').map(Number)
    const localAsUtc = Date.UTC(date.year, date.month - 1, date.day, hours, minutes, seconds)
    // décalage calculé à l'instant visé (gère heure d'été / heure d'hiver)
    const offset = this._parisOffset(localAsUtc - this._parisOffsetMinutes(localAsUtc) * 60000)
    const pad = (n: number) => n.toString().padStart(2, '0')
    return `${date.year}-${pad(date.month)}-${pad(date.day)}T${time}${offset}`
  }

  private _parisOffset(timestamp: number): string {
    const minutes = this._parisOffsetMinutes(timestamp)
    const pad = (n: number) => Math.abs(n).toString().padStart(2, '0')
    return `${minutes < 0 ? '-' : '+'}${pad(Math.trunc(minutes / 60))}:${pad(minutes % 60)}`
  }

  private _parisOffsetMinutes(timestamp: number): number {
    const label =
      new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', timeZoneName: 'longOffset' })
        .formatToParts(new Date(timestamp))
        .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT'
    const match = label.match(/GMT([+-])(\d{2}):(\d{2})/)
    return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0
  }

  private _toIsoDateTime(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
  }

  private _createDescription(program: DataProgram, projects: DataProject[], withStepLinks: boolean): string {
    const lines: string[] = []

    lines.push(program['Description courte'])

    lines.push(`Projets liés au dispositif d'aide :\n` + this._getProjectList(program['Id fiche dispositif'], projects))

    lines.push(`Montant de l'aide ou cout: ${program["Montant de l'aide ou coût"]}`)
    if (program["Durée de l'aide"]) {
      lines.push(`Durée de l'aide: ${program["Durée de l'aide"]}`)
    }
    const conditionalText = this._getConditionalEligibilityText(program)
    if (conditionalText) {
      lines.push(conditionalText)
    }
    if (program['Dispositif activable en autonomie']) {
      lines.push('Ce dispositif est activable en autonomie')
    }
    lines.push(`Contact public pour les questions sur le dispositif: ` + this._getContact(program))
    lines.push(this._generateActivationStepText(program, withStepLinks))

    lines.push(`Lien externe de présentation de l'aide ${program['URL externe']}`)
    // commented because the field is too long if used
    // if (program['Description longue']) {
    //   lines.push(`Description plus détaillée:\n ${program['Description longue']}`)
    // }
    return lines.join('\n\n')
  }

  private _getProjectList(programSlug: string, projects: DataProject[]): string {
    return projects
      .filter((project) => project.programs.includes(programSlug))
      .map((project) => `${project.title}`)
      .join('\n')
  }

  private _getContact(program: DataProgram) {
    if (program['Contact Question'].includes('formulaire')) {
      return `${this._teeBaseUrl}/aides-entreprise/${program['Id fiche dispositif']}${this._dataGouvUtm}`
    } else {
      return program['Contact Question']
    }
  }

  private _getConditionalEligibilityText(program: DataProgram): string | undefined {
    const data = program.conditionalData
    if (!data || data.length === 0) {
      return undefined
    }

    const hasRegion = data.some((c) => c['Type de condition'] === 'géographique')
    const hasCompanySize = data.some((c) => c['Type de condition'] === 'nombre de salariés')

    if (hasRegion && hasCompanySize) {
      return "Le montant, le coût ou la durée de l'aide peuvent varier en fonction de la région et de la taille de l'entreprise"
    } else if (hasRegion) {
      return "Le montant, le coût ou la durée de l'aide peuvent varier en fonction de la région de l'entreprise"
    } else if (hasCompanySize) {
      return "Le montant, le coût ou la durée de l'aide peuvent varier en fonction de la taille de l'entreprise"
    }

    return undefined
  }

  private _generateActivationStepText(program: DataProgram, withLinks: boolean): string {
    const fieldNames = ['étape1', 'étape2', 'étape3', 'étape4', 'étape5', 'étape6'] as const
    let resultString = 'Etapes pour activer le dispositif :\n'

    for (const fieldName of fieldNames) {
      const stepValue = program[fieldName as keyof DataProgram] as string | undefined
      if (stepValue) {
        resultString += this._getStepString(stepValue) + '\n'

        const textLink =
          withLinks &&
          this._generateStepLinks(stepValue, `${this._teeBaseUrl}/aides-entreprise/${program['Id fiche dispositif']}${this._dataGouvUtm}`)

        if (textLink) {
          resultString += `Liens liés à l'étape : ${textLink}\n`
        }
      }
    }

    return resultString
  }

  private _getStepString(data: string) {
    if (!data) {
      return ''
    }

    const lines = data.split('\n')
    return lines[0]?.substring(2) ?? ''
  }

  private _generateStepLinks(data: string, teeUrl: string): string | undefined {
    if (!data) {
      return ''
    }
    const lines = data.split('\n')
    const links = lines
      .slice(1)
      .map((line) => {
        if (line.toLowerCase().includes('#formulaire#')) {
          return `[mission transition écologique](${teeUrl})`
        }
        return line.substring(2) ?? ''
      })
      .filter((l): l is string => l !== null)

    return links.length > 0 ? links.join(' | ') : undefined
  }

  private _createEligibility(program: DataProgram): string {
    const lines: string[] = []

    lines.push(`Eligibilité Sectorielle : ${program['Eligibilité Sectorielle']}`)
    lines.push(`Secteurs principalement concernés par le dispositif : ${this._getNafCodesFromSectors(program)}`)
    if (program['Eligibilité Naf']) {
      lines.push(`Précisions sur l'éligibilité sectorielle : ${program['Eligibilité Naf']}`)
    }

    lines.push(
      `Eligibilité en fonction du nombre de salariés: ${this._getEligibiliteEffectif(this._getMinEmployees(program), this._getMaxEmployees(program))}`
    )
    if (program['Eligibilité Existence']) {
      lines.push(`Eligibilité lié à la durée d'existence de l'entreprise : ${program['Eligibilité Existence']}`)
    }
    if (this._excludesMicroEntrepreneur(program)) {
      lines.push('Non éligible aux micro entreprises')
    }
    if (program['Couverture géographique'].Name !== 'National') {
      lines.push(`Aires géographiques éligibles : ${program['Zones géographiques'].map((area) => area.Name).join(', ')}`)
    }
    if (program['Eligibilité Spécifique']) {
      lines.push(`\n Autres conditions d'éligibilité :\n${program['Eligibilité Spécifique']}`)
    }

    return lines.join('\n')
  }

  private _getEligibiliteEffectif(min?: number, max?: number): string {
    const hasMin = min !== undefined
    const hasMax = max !== undefined

    if (!hasMin && !hasMax) {
      return 'Toutes tailles'
    }

    const minStr = hasMin ? min.toString() : '0'
    const maxStr = hasMax ? max.toString() : 'Pas de taille maximale'

    return `${minStr} - ${maxStr}`
  }

  private _getNafCodesFromSectors(baserowSectors: BaserowSectors): string {
    const selectedSectors = Object.keys(baserowSectors)
      .filter((key) => baserowSectors[key as keyof BaserowSectors])
      .map((key) => SectorKeys[key as keyof typeof SectorKeys])
      .filter((value) => value !== undefined)

    return selectedSectors.join('|')
  }
}
