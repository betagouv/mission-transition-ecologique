import { setStatusMarkers } from '../../src/program/programDto/statusDto'
import { ProgramDto } from '../../src/program/programDto/programDto'
import { Status } from '../../src/program/types/domain'
import { makeMockProgram } from '../mockData/mockProgram.factory'

const runWithStatuses = (statuses: Status[]): Record<string, unknown> => {
  const generator = { rawProgram: makeMockProgram({ Statuts: statuses }), programData: {} as Record<string, unknown> }
  setStatusMarkers(generator as unknown as ProgramDto)
  return generator.programData
}

describe('setStatusMarkers', () => {
  it('adds the archived marker for an archived program', () => {
    expect(runWithStatuses([Status.Archived])).toEqual({ 'aide archivée': 'oui' })
  })

  it('adds no marker for a program in production', () => {
    expect(runWithStatuses([Status.InProd])).toEqual({})
  })

  it('adds the temporarily unavailable marker for a temporarily unavailable program', () => {
    expect(runWithStatuses([Status.InProdNotAvailable])).toEqual({ 'aide temporairement indisponible': 'oui' })
  })
})
