import { Opportunity } from '@tee/common'
import { ProgramType, ProjectType } from '@tee/data'
import { Maybe, Result } from 'true-myth'
import EstablishmentFeatures from '../../src/establishment/domain/establishmentFeatures'
import { NafRepository } from '../../src/establishment/infrastructure/json/nafRepository'
import OpportunityFeatures from '../../src/opportunity/domain/opportunityFeatures'
import OpportunityHubFeatures from '../../src/opportunityHub/domain/opportunityHubFeatures'
import ProgramFeatures from '../../src/program/domain/programFeatures'
import ProjectFeatures from '../../src/project/domain/projectFeatures'
import { expectToBeOk } from '../testing'
import { fakeEstablishment, fakeOpportunity } from './opportunity.fixtures'

const createWithNafCode = async (nafCode: string, companySector?: string) => {
  const createOrUpdate = vi.fn().mockResolvedValue(Result.ok({ id: 1 }))
  const establishment = { ...fakeEstablishment, nafCode }
  const features = new OpportunityFeatures(
    { createOrUpdate },
    {
      create: () => Promise.resolve(Result.ok({ id: '1' })),
      update: () => Promise.resolve(Maybe.nothing<Error>()),
      readDates: () => Promise.resolve(Result.ok([])),
      getDailyOpportunitiesByContactId: () => Promise.resolve(Result.ok([]))
    },
    { sendReturnReceipt: () => Promise.resolve(undefined) },
    new OpportunityHubFeatures([]),
    new ProgramFeatures({ getAll: () => [], getEditablePrograms: () => [], getById: () => ({}) as ProgramType }),
    new ProjectFeatures(
      { getOneBySlug: () => ({}) as ProjectType, getOneById: () => ({}) as ProjectType, get: () => [] },
      { isEligible: () => true },
      { byPriority: (projects) => projects }
    ),
    new EstablishmentFeatures(
      {
        get: () => Promise.resolve(Result.ok(establishment)),
        search: () => Promise.resolve(Result.ok({ establishments: [establishment], resultCount: 1 }))
      },
      { getRegion: () => Maybe.of('Île-de-France') },
      new NafRepository(),
      { isAdministration: () => false }
    )
  )

  expectToBeOk(await features.createOpportunity({ ...fakeOpportunity(), companySector }, true))
  return (createOrUpdate.mock.calls[0] as unknown[]).find((arg) => (arg as Opportunity)?.companySiret) as Opportunity
}

describe(`
   WHEN creating a new opportunity
 EXPECT the sector sent to the contact repository to come from the NAF code of the establishment, or else from the caller`, () => {
  test('NAF rév. 2 code', async () => {
    expect((await createWithNafCode('62.01Z', 'Caller sector')).companySector).toBe('Programmation informatique')
  })

  test('NAF 2025 code', async () => {
    expect((await createWithNafCode('62.10Y', 'Caller sector')).companySector).toBe('Activités de programmation informatique')
  })

  test('unknown code, with a sector given by the caller', async () => {
    expect((await createWithNafCode('00.00X', 'Caller sector')).companySector).toBe('Caller sector')
  })

  test('unknown code, without a sector given by the caller', async () => {
    expect((await createWithNafCode('00.00X')).companySector).toBe('')
  })
})
