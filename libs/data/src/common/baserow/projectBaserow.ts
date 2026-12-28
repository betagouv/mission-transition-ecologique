import path from 'path'
import { AbstractBaserow } from './abstractBaserow'
import { DataProject, ProjectStatus } from '../../project/types/domain'
import { ReplacerBaserow } from './replacerBaserow'
import { LinkObject, BaserowProject, BaserowSectors, SectorKeys } from './types'
import { Theme } from '../../theme/types/domain'
import { ImageBaserow } from './imageBaserow'
import { Logger } from '../logger/logger'
import { LogLevel } from '../logger/types'
import { ProjectPriority } from '../../project/types/shared'
import { NafRev2ToNaf2025Converter } from '../naf/nafRev2ToNaf2025Converter'

export class ProjectBaserow extends AbstractBaserow {
  private readonly _imagePath = '/images/projet/'
  private readonly _logPath: string = path.join(this.__dirname, '../../../static/project_images_download_info.json')
  private _imageDownloader: ImageBaserow
  private readonly _defaultProjectImageName = 'plan-transition-bas-carbone.webp'

  constructor(
    imageDirectory: string,
    private _logger: Logger
  ) {
    super()
    this._imageDownloader = new ImageBaserow(imageDirectory, this._logPath)
  }

  async getProdProjects(reloadImages = true): Promise<DataProject[]> {
    const baserowProjects = await this._getTableData<BaserowProject>(this._projectTableId)
    const validBaserowProjects = baserowProjects.filter((project) => {
      return this._convertStatus(project?.Statut) == ProjectStatus.InProd
    })
    return await this._convertProjectList(validBaserowProjects, reloadImages)
  }

  async getProdAndArchivedProjects(reloadImages = true): Promise<DataProject[]> {
    const baserowProjects = await this._getTableData<BaserowProject>(this._projectTableId)
    const validBaserowProjects = this._getValidBaserowProjects(baserowProjects)

    return await this._convertProjectList(validBaserowProjects, reloadImages)
  }

  private _getValidBaserowProjects = (baserowProjects: BaserowProject[]) => {
    return baserowProjects.filter((project) => {
      return this._convertStatus(project?.Statut) == ProjectStatus.InProd || this._convertStatus(project?.Statut) == ProjectStatus.Archived
    })
  }

  private async _convertProjectList(projectList: BaserowProject[], reloadImages = true): Promise<DataProject[]> {
    const baserowThemes = await this._getTableData<Theme>(this._themeTableId)

    const projects: DataProject[] = []
    for (const project of projectList) {
      try {
        const result = await this._convertToDataProjectType(project, baserowThemes, reloadImages)
        projects.push(result)
        console.info(`successfully loaded project ${project.id}`)
        await this._delay(100)
      } catch (error) {
        console.error(`Error processing project ${project.id}:`, error)
      }
    }
    if (reloadImages) {
      this._imageDownloader.cleanup()
    }
    return projects
  }

  private async _convertToDataProjectType(
    baserowProject: BaserowProject,
    baserowThemes: Theme[],
    reloadImages = true
  ): Promise<DataProject> {
    let imageName = this._defaultProjectImageName
    if (reloadImages) {
      const maybeImageName = await this._imageDownloader.handleImageFromImageTable(baserowProject.Image)
      if (maybeImageName.isErr) {
        this._logger.log(
          LogLevel.Major,
          maybeImageName.error.message + '\n, defaulting to a default image',
          baserowProject.Titre,
          baserowProject.id
        )
      } else {
        imageName = maybeImageName.value
      }
    }

    const redirect = this._generateRedirect(baserowProject)
    const priority = this._generatePriority(baserowProject.Prio, baserowProject['Prios spécifiques'], baserowProject)
    const sectors = this._generateSectors(baserowProject as BaserowSectors)

    return {
      id: baserowProject.id,
      slug: baserowProject.Nom,
      title: baserowProject.Titre,
      nameTag: baserowProject.NameTag,
      shortDescription: baserowProject['Description courte'],
      image: this._imagePath + imageName,
      titleLongDescription: baserowProject['Titre - Pourquoi ?'] ? baserowProject['Titre - Pourquoi ?'] : undefined,
      longDescription: baserowProject['Qu’est-ce que c’est ?'],
      titleMoreDescription: baserowProject['Titre - Me documenter'] ? baserowProject['Titre - Me documenter'] : undefined,
      moreDescription: baserowProject['Pour aller plus loin'],
      themes: this._generateThemeList(baserowProject['Thématique principale'], baserowProject['Thématiques secondaires'], baserowThemes),
      mainTheme: this._generateMainTheme(baserowProject['Thématique principale'], baserowThemes),
      programs: ReplacerBaserow.linkObjectsByValues(baserowProject.Dispositifs),
      titleLinkedProjects: baserowProject['Titre - Projets complémentaires']
        ? baserowProject['Titre - Projets complémentaires']
        : undefined,
      descriptionLinkedProjects: baserowProject['Description - Projets complémentaires'] ?? undefined,
      linkedProjects: ReplacerBaserow.linkObjectsByIds(baserowProject['Projets complémentaires']),
      priority,
      priorityNaf2025: this._generatePriorityNaf2025(priority, baserowProject),
      highlightPriority: baserowProject['Mise En Avant'],
      sectors,
      sectorsNaf2025: NafRev2ToNaf2025Converter.convertSectors(sectors),
      titleFaq: baserowProject['Titre - FAQ'] ? baserowProject['Titre - FAQ'] : undefined,
      status: this._convertStatus(baserowProject?.Statut),
      ...(redirect !== undefined && { redirectTo: redirect }),
      metaTitle: baserowProject['Meta Titre'] ? baserowProject['Meta Titre'] : undefined,
      metaDescription: baserowProject['Meta Description'] ? baserowProject['Meta Description'] : undefined,
      faqs: []
    }
  }

  private _generateMainTheme(mainTheme: LinkObject[], baserowThemes: Theme[]): string {
    if (mainTheme.length != 1) {
      console.warn('Missing mainTheme Or mainTheme not unique in a field')
    }
    const themeId = mainTheme[0].id
    const matchingTheme = baserowThemes.find((theme) => theme.id === themeId)
    if (matchingTheme === undefined) {
      console.warn('theme not found in baserow data (should not happen!)')
      return ''
    }
    return matchingTheme['Nom (Tech)']
  }

  private _generateThemeList(mainTheme: LinkObject[], secondaryThemes: LinkObject[], baserowThemes: Theme[]): string[] {
    const themeList = [this._generateMainTheme(mainTheme, baserowThemes)]
    secondaryThemes.forEach((secondaryTheme) => {
      const themeId = secondaryTheme.id
      const matchingTheme = baserowThemes.find((theme) => theme.id === themeId)
      if (matchingTheme) {
        themeList.push(matchingTheme['Nom (Tech)'])
      } else {
        console.warn('theme not found in baserow data (should not happen!)')
      }
    })
    return themeList
  }

  private _generateProgramList(programs: LinkObject[]): string[] {
    return programs.map((program) => {
      return program.value
    })
  }

  private _generateLinkedProjectList(projects: LinkObject[]): number[] {
    return projects.map((project) => {
      return project.id
    })
  }

  private _generateSectors(sectors: BaserowSectors): string[] {
    const result: string[] = []
    Object.keys(sectors).forEach((key) => {
      const sectorKey = key as keyof BaserowSectors
      if (sectors[sectorKey]) {
        const sectorValue = SectorKeys[sectorKey as keyof typeof SectorKeys]
        if (sectorValue) {
          result.push(sectorValue)
        }
      }
    })

    return result
  }

  private _generateRedirect(project: BaserowProject): number | undefined {
    if (project['redirection-vers'].length > 1) {
      this._logger.log(LogLevel.Major, 'Redirection invalide: multiples redirections en conflit', project.Titre, project.id)
      return undefined
    }
    if (!project['redirection-vers'].length) {
      return undefined
    }
    return project['redirection-vers'][0].id
  }

  private _convertStatus(status: LinkObject | undefined): ProjectStatus {
    if (!status) {
      return ProjectStatus.Others
    }
    return Object.values(ProjectStatus).includes(status.value as ProjectStatus) ? (status.value as ProjectStatus) : ProjectStatus.Others
  }

  private _generatePriority(defaultPriority: number, otherPrios: string, project: BaserowProject): ProjectPriority {
    // This field workings are detailed in the baserow column description.
    const result: ProjectPriority = { default: Number(defaultPriority) }

    if (!otherPrios) {
      return result
    }

    otherPrios
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .forEach((line) => {
        if (!/^[A-Za-z0-9.]+[A-Za-z]?:\d+$/.test(line)) {
          this._logger.log(
            LogLevel.Major,
            `Format de prio spécifique invalide "${line}" - doit être, pour chaque ligne, uniquement 'NAF:n' avec NAF un code naf valide et n un nombre`,
            project.Titre,
            project.id
          )
          return
        }

        const [sector, priority] = line.split(':')
        if (sector && priority !== undefined) {
          const trimmedPriority = priority.trim()
          result[sector.trim()] = trimmedPriority === 'default' ? Number(defaultPriority) : Number(trimmedPriority)
        }
      })

    return result
  }

  private _generatePriorityNaf2025(priority: ProjectPriority, project: BaserowProject): ProjectPriority {
    const { priority: priorityNaf2025, unconverted } = NafRev2ToNaf2025Converter.convertPriority(priority)
    if (unconverted.length) {
      this._logger.log(
        LogLevel.Major,
        'Prio spécifique sans équivalent NAF 2025 connu, absente de priorityNaf2025',
        project.Titre,
        project.id,
        unconverted
      )
    }
    return priorityNaf2025
  }
}
