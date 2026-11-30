import { Status } from '../types/domain'
import { ProgramDto } from './programDto'

export const setStatusMarkers = (generator: ProgramDto) => {
  const statuses = generator.rawProgram.Statuts
  if (statuses.includes(Status.InProdNotAvailable)) {
    generator.programData['aide temporairement indisponible'] = 'oui'
  }
  if (statuses.includes(Status.Archived)) {
    generator.programData['aide archivée'] = 'oui'
  }
}
