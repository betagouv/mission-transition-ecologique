import { FiltersKeys, ProgramTypeForFront, ProgramTypeWithEligibility } from '@tee/data'

export default class FrontConverter {
  public convertDomainToFront(program: ProgramTypeWithEligibility): ProgramTypeForFront {
    const { eligibilityData, ...frontProgram } = program

    return {
      ...frontProgram,
      filters: {
        [FiltersKeys.Theme]: eligibilityData?.priorityObjectives || undefined
      }
    } as ProgramTypeForFront
  }
}
