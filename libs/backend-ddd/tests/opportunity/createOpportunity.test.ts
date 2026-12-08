import { NAF1, Opportunity, OpportunityType } from '@tee/common'
import { Maybe, Result } from 'true-myth'
import EstablishmentFeatures from '../../src/establishment/domain/establishmentFeatures'
import {
  AdministrationClassifierType,
  CityToRegionMappingType,
  EstablishmentRepository,
  NafRepository
} from '../../src/establishment/domain/spi'
import { MailerManager } from '../../src/opportunity/domain/spi'
import OpportunityFeatures from '../../src/opportunity/domain/opportunityFeatures'
import OpportunityHubFeatures from '../../src/opportunityHub/domain/opportunityHubFeatures'
import ProgramFeatures from '../../src/program/domain/programFeatures'
import ProjectFeatures from '../../src/project/domain/projectFeatures'
import { ProjectEligibilityInterface, ProjectRepository, ProjectSorterInterface } from '../../src/project/domain/spi'
import {
  PlaceDesEntreprisesMock,
  PlaceDesEntreprisesMockWithReturnReceipt
} from '../opportunityHub/infrastructure/api/mock/placeDesEntreprises.mock'
import { expectToBeErr, expectToBeOk } from '../testing'
import { fakeOpportunity, fakeEstablishment } from './opportunity.fixtures'
import type { ContactRepository, OpportunityRepository } from '../../src/opportunity/domain/spi'
import { ProgramRepository } from '../../src/program/domain/spi'
import { ProgramType, ProjectType } from '@tee/data'
import { ContactId, OpportunityDetailsShort, OpportunityId, SearchResult } from '../../src/index'
import { OpportunityHubTransmissionStatus, OpportunityWithOperatorContactAndContactId } from '../../src/opportunity/domain/types'
import { OpportunityAssociatedData } from '../../src/opportunity/domain/opportunityAssociatedData'
import { convertDomainToBrevoDeal } from '../../src/opportunity/infrastructure/api/brevo/brevoDeal'
import Monitor from '../../src/common/domain/monitoring/monitor'
import OpportunityObjectNotFoundError from '../../src/opportunity/domain/opportunityObjectNotFoundError'

let addContactCalled: boolean
let addOpportunityCalled: boolean
let emailReceiptSent: boolean

beforeEach(() => {
  addContactCalled = false
  addOpportunityCalled = false
  emailReceiptSent = false
})

const dummyAddContact = (): Promise<Result<ContactId, Error>> => {
  addContactCalled = true
  return Promise.resolve(Result.ok({ id: 1 }))
}

const dummyMailRepository: MailerManager = {
  sendReturnReceipt: async () => {
    emailReceiptSent = true
    return Promise.resolve(void 0)
  }
}

const dummyContactRepository: ContactRepository = { createOrUpdate: dummyAddContact }

const dummyAddOpportunity = (): Promise<Result<OpportunityId, Error>> => {
  addOpportunityCalled = true
  return Promise.resolve(Result.ok({ id: '1' }))
}

const dummyUpdateOpportunity = (): Promise<Maybe<Error>> => {
  return Promise.resolve(Maybe.nothing<Error>())
}

const dummyOpportunitiesDates = (): Promise<Result<Date[], Error>> => {
  return Promise.resolve(Result.ok([new Date(2024, 0, 1)]))
}

const dummyDailyOpportunities = (): Promise<Result<OpportunityDetailsShort[], Error>> => {
  return Promise.resolve(Result.ok([]))
}

const dummyDailyOpportunitiesWithLimitReached = (): Promise<Result<OpportunityDetailsShort[], Error>> => {
  return Promise.resolve(Result.ok([{} as OpportunityDetailsShort, {} as OpportunityDetailsShort]))
}

const dummyOpportunityRepository: OpportunityRepository = {
  create: dummyAddOpportunity,
  update: dummyUpdateOpportunity,
  readDates: dummyOpportunitiesDates,
  getDailyOpportunitiesByContactId: dummyDailyOpportunities
}

const dummyOpportunityRepositoryWithLimitReached: OpportunityRepository = {
  ...dummyOpportunityRepository,
  getDailyOpportunitiesByContactId: dummyDailyOpportunitiesWithLimitReached
}

const dummyProgramRepository: ProgramRepository = {
  getAll: () => [],
  getEditablePrograms: () => [],
  getById: () => ({}) as ProgramType
}

const dummyProjectRepository: ProjectRepository = {
  getOneBySlug: () => ({}) as ProjectType | undefined,
  getOneById: () => ({}) as ProjectType | undefined,
  get: () => []
}

const dummyProjectEligibility: ProjectEligibilityInterface = {
  isEligible: () => true
}

const dummyProjectSorter: ProjectSorterInterface = {
  byPriority: (projects: ProjectType[]) => projects
}

const dummyEstablishmentRepository: EstablishmentRepository = {
  get: () => Promise.resolve(Result.ok(fakeEstablishment)),
  search: () => Promise.resolve(Result.ok({ establishments: [fakeEstablishment], resultCount: 1 } as SearchResult))
}

const cityToRegionMappingMock: CityToRegionMappingType = {
  getRegion: (): Maybe<string> => {
    return Maybe.of('Île-de-France')
  }
}

const nafRepositoryMock: NafRepository = {
  getLabel: () => Maybe.of('Some Label'),
  getSectionCode: () => Maybe.of('J'),
  searchNAF: () => Result.ok([{ codeNAF: '62.01Z', secteur: 'Programmation informatique', codeNAF1: NAF1.J }])
}

const administrationClassifierMock: AdministrationClassifierType = {
  isAdministration: () => false
}

const programFeaturesMock: ProgramFeatures = new ProgramFeatures(dummyProgramRepository)
const projectFeaturesMock: ProjectFeatures = new ProjectFeatures(dummyProjectRepository, dummyProjectEligibility, dummyProjectSorter)
const opportunityHubFeaturesMock: OpportunityHubFeatures = new OpportunityHubFeatures([new PlaceDesEntreprisesMock()])
const establishmentFeaturesMock: EstablishmentFeatures = new EstablishmentFeatures(
  dummyEstablishmentRepository,
  cityToRegionMappingMock,
  nafRepositoryMock,
  administrationClassifierMock
)

const makeCreateOpportunity = (
  contactRepository: ContactRepository,
  opportunityRepository: OpportunityRepository,
  _opportunityHubFeaturesMock = opportunityHubFeaturesMock
) => {
  return new OpportunityFeatures(
    contactRepository,
    opportunityRepository,
    dummyMailRepository,
    _opportunityHubFeaturesMock,
    programFeaturesMock,
    projectFeaturesMock,
    establishmentFeaturesMock
  ).createOpportunity
}

describe(`
   WHEN creating a new opportunity
 EXPECT a contact to be created or updated, and an opportunity to be created and emailReceipt sent`, () => {
  const createOpportunity = makeCreateOpportunity(
    dummyContactRepository,
    dummyOpportunityRepositoryWithLimitReached,
    new OpportunityHubFeatures([new PlaceDesEntreprisesMockWithReturnReceipt()])
  )

  test('createOpportunity creates or updates a contact and creates an opportunity', async () => {
    const result = await createOpportunity(fakeOpportunity(), true)
    expect(addContactCalled).toBe(true)
    expect(addOpportunityCalled).toBe(true)

    // Wait for emailReceipt to be sent asynchronously
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(emailReceiptSent).toBe(true)
    expectToBeOk(result)
  })
})

describe(`
  WHEN creating a new opportunity
   AND contact creation/update or opportunity creation goes wrong
EXPECT createOpportunity to return an error (wrapped in Result) and emailReceipt not sent`, () => {
  // define test repositories that throw errors
  class ContactError extends Error {}
  class OpportunityError extends Error {}
  const addContactWithError = (): Promise<Result<ContactId, Error>> => {
    return Promise.resolve(Result.err(new ContactError('contact error')))
  }

  const errorContactRepository = { createOrUpdate: addContactWithError }

  const addOpportunityWithError = (): Promise<Result<OpportunityId, Error>> => {
    return Promise.resolve(Result.err(new OpportunityError('opportunity error')))
  }

  const errorOpportunityRepository = {
    create: addOpportunityWithError,
    update: dummyUpdateOpportunity,
    readDates: dummyOpportunitiesDates,
    getDailyOpportunitiesByContactId: dummyDailyOpportunities
  }

  test('createOpportunity escalates contact creation/update error', async () => {
    const createOpportunity = makeCreateOpportunity(errorContactRepository, dummyOpportunityRepository)

    const result = await createOpportunity(fakeOpportunity(), true)

    expectToBeErr(result)
    expect(result.error).toBeInstanceOf(ContactError)
    expect(emailReceiptSent).toBe(false)
  })

  test('createOpportunity escalates opportunity creation error', async () => {
    const createOpportunity = makeCreateOpportunity(dummyContactRepository, errorOpportunityRepository)

    const result = await createOpportunity(fakeOpportunity(), true)

    expectToBeErr(result)
    expect(result.error).toBeInstanceOf(OpportunityError)
    expect(emailReceiptSent).toBe(false)
  })
})

describe(`
  WHEN creating a new opportunity
   AND the requested program or project does not exist
EXPECT createOpportunity to return an error without creating a contact nor an opportunity`, () => {
  const unknownProgramRepository: ProgramRepository = { ...dummyProgramRepository, getById: () => undefined }
  const unknownProjectRepository: ProjectRepository = { ...dummyProjectRepository, getOneById: () => undefined }
  const makeCreateOpportunityWithUnknownObject = () =>
    new OpportunityFeatures(
      dummyContactRepository,
      dummyOpportunityRepository,
      dummyMailRepository,
      opportunityHubFeaturesMock,
      new ProgramFeatures(unknownProgramRepository),
      new ProjectFeatures(unknownProjectRepository, dummyProjectEligibility, dummyProjectSorter),
      establishmentFeaturesMock
    ).createOpportunity

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('an unknown program creates no contact in Brevo', async () => {
    const monitorError = vi.spyOn(Monitor, 'error').mockReturnValue(Monitor)

    const result = await makeCreateOpportunityWithUnknownObject()({ ...fakeOpportunity(), id: 'unknown-program' }, true, 'agir')

    expectToBeErr(result)
    expect(result.error).toBeInstanceOf(OpportunityObjectNotFoundError)
    expect(result.error.message).toBe('Program with id unknown-program not found')
    expect(addContactCalled).toBe(false)
    expect(addOpportunityCalled).toBe(false)
    expect(monitorError).toHaveBeenCalledWith('Error during the creation of the Opportunity Associated Object', expect.anything(), {
      partner: 'agir'
    })
  })

  test('an unknown project creates no contact in Brevo', async () => {
    vi.spyOn(Monitor, 'error').mockReturnValue(Monitor)

    const result = await makeCreateOpportunityWithUnknownObject()({ ...fakeOpportunity(), type: OpportunityType.Project, id: '42' }, true)

    expectToBeErr(result)
    expect(result.error).toBeInstanceOf(OpportunityObjectNotFoundError)
    expect(result.error.message).toBe('Project with id 42 not found')
    expect(addContactCalled).toBe(false)
    expect(addOpportunityCalled).toBe(false)
  })
})

describe(`
  WHEN creating a new opportunity
   AND the transmission to the opportunity hub fails
EXPECT the failure to be reported to monitoring with the Brevo deal id and the opportunity as a backup`, () => {
  class PlaceDesEntreprisesMockWithError extends PlaceDesEntreprisesMock {
    public override transmitOpportunity = async (): Promise<Result<number, Error>> => {
      return Result.err(new Error('PDE API error 422: {"errors":"invalid"}'))
    }
  }

  class PlaceDesEntreprisesMockThrowing extends PlaceDesEntreprisesMock {
    public override transmitOpportunity = async (): Promise<Result<number, Error>> => {
      throw new Error('unexpected failure')
    }
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('a transmission error is reported with the opportunity_transmission tag', async () => {
    const monitorError = vi.spyOn(Monitor, 'error').mockReturnValue(Monitor)
    const createOpportunity = makeCreateOpportunity(
      dummyContactRepository,
      dummyOpportunityRepository,
      new OpportunityHubFeatures([new PlaceDesEntreprisesMockWithError()])
    )

    const result = await createOpportunity(fakeOpportunity(), true)
    expectToBeOk(result)

    await vi.waitFor(() => expect(monitorError).toHaveBeenCalled())
    const [message, data, tags] = monitorError.mock.calls[0]
    expect(message).toBe('Opportunity transmission to hub failed')
    expect(data).toMatchObject({ brevoDealId: '1', error: 'PDE API error 422: {"errors":"invalid"}' })
    expect(data).toMatchObject({ opportunity: { email: fakeOpportunity().email } })
    expect(tags).toEqual({ opportunity_transmission: 'failed' })
  })

  test('a transmission error of a partner opportunity is tagged with the partner', async () => {
    const monitorError = vi.spyOn(Monitor, 'error').mockReturnValue(Monitor)
    const createOpportunity = makeCreateOpportunity(
      dummyContactRepository,
      dummyOpportunityRepository,
      new OpportunityHubFeatures([new PlaceDesEntreprisesMockWithError()])
    )

    expectToBeOk(await createOpportunity(fakeOpportunity(), true, 'agir'))

    await vi.waitFor(() => expect(monitorError).toHaveBeenCalled())
    expect(monitorError.mock.calls[0][2]).toEqual({ opportunity_transmission: 'failed', partner: 'agir' })
  })

  test('an opportunity creation error of a partner opportunity is tagged with the partner', async () => {
    const monitorError = vi.spyOn(Monitor, 'error').mockReturnValue(Monitor)
    const create = () => Promise.resolve(Result.err(new Error('brevo error')))
    const createOpportunity = makeCreateOpportunity(dummyContactRepository, { ...dummyOpportunityRepository, create })

    expectToBeErr(await createOpportunity(fakeOpportunity(), true, 'agir'))

    expect(monitorError).toHaveBeenCalledWith('Error during Opportunity Creation', expect.anything(), { partner: 'agir' })
  })

  test('an unexpected exception during the transmission is reported and the opportunity marked as failed', async () => {
    const monitorException = vi.spyOn(Monitor, 'exception').mockReturnValue(Monitor)
    const update = vi.fn(dummyUpdateOpportunity)
    const createOpportunity = makeCreateOpportunity(
      dummyContactRepository,
      { ...dummyOpportunityRepository, update },
      new OpportunityHubFeatures([new PlaceDesEntreprisesMockThrowing()])
    )

    const result = await createOpportunity(fakeOpportunity(), true)
    expectToBeOk(result)

    await vi.waitFor(() => expect(monitorException).toHaveBeenCalled())
    const [error, data, tags] = monitorException.mock.calls[0]
    expect(error.message).toBe('unexpected failure')
    expect(data).toMatchObject({ brevoDealId: '1' })
    expect(tags).toEqual({ opportunity_transmission: 'failed' })
    expect(update).toHaveBeenCalledWith({ id: '1' }, { transmissionStatus: OpportunityHubTransmissionStatus.Failed }, {})
  })
})

describe(`
  WHEN creating a new opportunity
EXPECT the hub transmission status to be stored on the opportunity`, () => {
  class PlaceDesEntreprisesMockWithError extends PlaceDesEntreprisesMock {
    public override transmitOpportunity = async (): Promise<Result<number, Error>> => {
      return Result.err(new Error('PDE API error 422'))
    }
  }

  const spyOnUpdate = (repository: OpportunityRepository) => {
    const update = vi.fn(dummyUpdateOpportunity)
    return { update, repository: { ...repository, update } }
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('a transmitted opportunity is marked as sent with the PDE id', async () => {
    const { update, repository } = spyOnUpdate(dummyOpportunityRepository)
    const result = await makeCreateOpportunity(dummyContactRepository, repository)(fakeOpportunity(), true)
    expectToBeOk(result)

    await vi.waitFor(() => expect(update).toHaveBeenCalled())
    expect(update).toHaveBeenCalledWith({ id: '1' }, { transmissionStatus: OpportunityHubTransmissionStatus.Sent, idCe: -1 }, {})
  })

  test('an opportunity blocked by the daily transmission limit is marked as limited', async () => {
    const { update, repository } = spyOnUpdate(dummyOpportunityRepositoryWithLimitReached)
    const result = await makeCreateOpportunity(dummyContactRepository, repository)(fakeOpportunity(), true)
    expectToBeOk(result)

    await vi.waitFor(() => expect(update).toHaveBeenCalled())
    expect(update).toHaveBeenCalledWith({ id: '1' }, { transmissionStatus: OpportunityHubTransmissionStatus.Limited }, {})
    await vi.waitFor(() => expect(emailReceiptSent).toBe(true))
  })

  test('an opportunity rejected by the hub is marked as failed', async () => {
    vi.spyOn(Monitor, 'error').mockReturnValue(Monitor)
    const { update, repository } = spyOnUpdate(dummyOpportunityRepository)
    const createOpportunity = makeCreateOpportunity(
      dummyContactRepository,
      repository,
      new OpportunityHubFeatures([new PlaceDesEntreprisesMockWithError()])
    )
    const result = await createOpportunity(fakeOpportunity(), true)
    expectToBeOk(result)

    await vi.waitFor(() => expect(update).toHaveBeenCalled())
    expect(update).toHaveBeenCalledWith({ id: '1' }, { transmissionStatus: OpportunityHubTransmissionStatus.Failed }, {})
  })
})

describe(`
   WHEN creating a new opportunity with the partner of an API key
EXPECT the partner to be carried by the associated data down to the Brevo deal, and only there`, () => {
  const opportunityOfType = (type: OpportunityType): Opportunity => ({ ...fakeOpportunity(), type, titleMessage: 'Mon projet' })

  test.each([
    [OpportunityType.Program, 'agir'],
    [OpportunityType.Project, 'agir'],
    [OpportunityType.CustomProject, 'agir'],
    [OpportunityType.Program, undefined],
    [OpportunityType.Project, undefined],
    [OpportunityType.CustomProject, undefined]
  ])('type %s, partner %s', async (type, partner) => {
    const create = vi.fn(dummyAddOpportunity)
    const createOpportunity = makeCreateOpportunity(dummyContactRepository, { ...dummyOpportunityRepository, create })

    expectToBeOk(await createOpportunity(opportunityOfType(type), true, partner))

    const [createdOpportunity, associatedData] = create.mock.calls[0] as unknown as [
      OpportunityWithOperatorContactAndContactId,
      OpportunityAssociatedData
    ]
    expect(associatedData.partner).toBe(partner)
    expect(createdOpportunity).not.toHaveProperty('partner')
    expect(convertDomainToBrevoDeal(createdOpportunity, associatedData).partenaire).toBe(partner)
  })
})

describe(`
   WHEN creating an opportunity of a partner
 EXPECT the partner tags to be given to the repositories, which add them to the errors they report`, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test.each([
    ['agir', { partner: 'agir' }],
    [undefined, {}]
  ])('partner %s', async (partner, monitorTags) => {
    const createOrUpdate = vi.fn(dummyAddContact)
    const update = vi.fn(dummyUpdateOpportunity)
    const getDailyOpportunitiesByContactId = vi.fn(dummyDailyOpportunitiesWithLimitReached)
    const createOpportunity = makeCreateOpportunity(
      { createOrUpdate },
      { ...dummyOpportunityRepository, update, getDailyOpportunitiesByContactId }
    )

    expectToBeOk(await createOpportunity(fakeOpportunity(), true, partner))

    expect(createOrUpdate).toHaveBeenCalledWith(expect.anything(), true, monitorTags)
    await vi.waitFor(() => expect(update).toHaveBeenCalled())
    expect(getDailyOpportunitiesByContactId).toHaveBeenCalledWith(1, monitorTags)
    expect(update).toHaveBeenCalledWith({ id: '1' }, { transmissionStatus: OpportunityHubTransmissionStatus.Limited }, monitorTags)
  })
})
