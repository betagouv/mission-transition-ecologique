import { Result } from 'true-myth'
import EstablishmentFeatures from '../../establishment/domain/establishmentFeatures'
import ProjectFeatures from '../../project/domain/projectFeatures'
import { OpportunityAssociatedData } from './opportunityAssociatedData'
import { PartnerMonitorTags } from './partnerMonitorTags'
import type { ContactRepository, MailerManager, OpportunityRepository } from './spi'
import {
  OpportunityHubTransmissionStatus,
  OpportunityId,
  OpportunityObjectDetails,
  OpportunityUpdateAttributes,
  OpportunityWithContactId,
  OpportunityWithOperatorContactAndContactId
} from './types'
import OpportunityHubFeatures from '../../opportunityHub/domain/opportunityHubFeatures'
import ProgramFeatures from '../../program/domain/programFeatures'
import { Operators, ProgramType } from '@tee/data'
import { ContactDetails, Opportunity, OpportunityType, SiretValidator } from '@tee/common'
import Monitor from '../../common/domain/monitoring/monitor'
import { ensureError } from '../../common/domain/error/errors'
import OpportunityObjectNotFoundError from './opportunityObjectNotFoundError'

export default class OpportunityFeatures {
  constructor(
    private readonly _contactRepository: ContactRepository,
    private readonly _opportunityRepository: OpportunityRepository,
    private readonly _mailRepository: MailerManager,
    private readonly _opportunityHubFeatures: OpportunityHubFeatures,
    private readonly _programFeatures: ProgramFeatures,
    private readonly _projectFeatures: ProjectFeatures,
    private readonly _establishmentFeatures: EstablishmentFeatures
  ) {}

  createOpportunity = async (opportunity: Opportunity, optIn: true, partner?: string): Promise<Result<OpportunityId, Error>> => {
    // Checked first: an unknown program or project must neither call external APIs nor create a contact in Brevo
    const opportunityAssociatedData = this._createOpportunityAssociatedData(opportunity, partner)
    if (opportunityAssociatedData.isErr) {
      Monitor.error(
        'Error during the creation of the Opportunity Associated Object',
        { error: opportunityAssociatedData.error },
        PartnerMonitorTags.of(partner)
      )
      return Result.err(opportunityAssociatedData.error)
    }

    const maybeFullOpportunity = await this._verifyAndAddEstablishmentData(opportunity)
    if (maybeFullOpportunity.isErr) {
      return Result.err(maybeFullOpportunity.error)
    }
    opportunity = maybeFullOpportunity.value
    const contactIdResult = await this._contactRepository.createOrUpdate(
      opportunity as ContactDetails,
      optIn,
      opportunityAssociatedData.value.monitorTags()
    )
    if (contactIdResult.isErr) {
      Monitor.error('Error during contact creation', { error: contactIdResult.error }, opportunityAssociatedData.value.monitorTags())
      return Result.err(contactIdResult.error)
    }

    const opportunityWithContactId = this._addContactIdToOpportunity(opportunity, contactIdResult.value.id)
    const opportunityWithOperatorAndContact = this._addContactOperatorToOpportunity(opportunityWithContactId)

    const opportunityResult = await this._opportunityRepository.create(opportunityWithOperatorAndContact, opportunityAssociatedData.value)
    if (opportunityResult.isErr) {
      Monitor.error('Error during Opportunity Creation', { error: opportunityResult.error }, opportunityAssociatedData.value.monitorTags())
      return opportunityResult
    }

    void (async () => {
      if (!(await this._hasReachedTransmissionLimit(opportunityWithContactId, opportunityAssociatedData.value))) {
        await this._transmitOpportunityToHubs(opportunityResult.value, opportunityWithOperatorAndContact, opportunityAssociatedData.value)
      } else {
        await this._updateTransmissionStatus(
          opportunityResult.value,
          { transmissionStatus: OpportunityHubTransmissionStatus.Limited },
          opportunityAssociatedData.value
        )
        await this._sendReturnReceipt(opportunityWithContactId, opportunityAssociatedData.value)
      }
    })().catch((error: unknown) => {
      Monitor.exception(ensureError(error), this._transmissionMonitoringData(opportunityResult.value, opportunityWithOperatorAndContact), {
        opportunity_transmission: 'failed',
        ...opportunityAssociatedData.value.monitorTags()
      })
    })

    return opportunityResult
  }

  private _createOpportunityAssociatedData(
    opportunity: Opportunity,
    partner: string | undefined
  ): Result<OpportunityAssociatedData, Error> {
    // Single construction: the partner is carried whatever the opportunity type
    return this._getOpportunityObjectDetails(opportunity).map(
      (details) => new OpportunityAssociatedData(opportunity.type, details, partner)
    )
  }

  private _getOpportunityObjectDetails(opportunity: Opportunity): Result<OpportunityObjectDetails, Error> {
    switch (opportunity.type) {
      case OpportunityType.Program: {
        const associatedProgram = this._getProgramById(opportunity.id)
        if (!associatedProgram) {
          return Result.err(new OpportunityObjectNotFoundError('Program with id ' + opportunity.id + ' not found'))
        }
        return Result.ok(associatedProgram)
      }
      case OpportunityType.Project: {
        const associatedProject = this._projectFeatures.getById(+opportunity.id)
        if (!associatedProject) {
          return Result.err(new OpportunityObjectNotFoundError('Project with id ' + opportunity.id + ' not found'))
        }
        return Result.ok(associatedProject)
      }
      case OpportunityType.CustomProject:
        opportunity.id = opportunity.titleMessage || 'Projet sans Titre'
        return Result.ok({
          title: opportunity.titleMessage || 'Untitled',
          theme: opportunity.theme
        })
      default:
        return Result.err(new Error('Opportunity type not handled in _getOpportunityObjectDetails'))
    }
  }

  private async _transmitOpportunityToHubs(
    opportunityId: OpportunityId,
    opportunity: OpportunityWithContactId,
    opportunityData: OpportunityAssociatedData
  ) {
    let opportunityHubResult
    try {
      opportunityHubResult = await this._opportunityHubFeatures.transmitOpportunity(opportunity, opportunityData)
    } catch (error: unknown) {
      // The exception is reported by the caller, the opportunity must not stay without a transmission status
      await this._updateTransmissionStatus(opportunityId, { transmissionStatus: OpportunityHubTransmissionStatus.Failed }, opportunityData)
      throw error
    }

    if (opportunityHubResult !== false && opportunityHubResult.isErr) {
      Monitor.error(
        'Opportunity transmission to hub failed',
        { ...this._transmissionMonitoringData(opportunityId, opportunity), error: opportunityHubResult.error.message },
        { opportunity_transmission: 'failed', ...opportunityData.monitorTags() }
      )
      await this._updateTransmissionStatus(opportunityId, { transmissionStatus: OpportunityHubTransmissionStatus.Failed }, opportunityData)
      return
    }

    if (opportunityHubResult !== false && opportunityHubResult.isOk) {
      await this._updateTransmissionStatus(
        opportunityId,
        { transmissionStatus: OpportunityHubTransmissionStatus.Sent, idCe: opportunityHubResult.value },
        opportunityData
      )
    }
  }

  // Keeps the whole opportunity (personal data included) as a backup to transmit it again manually
  private _transmissionMonitoringData(opportunityId: OpportunityId, opportunity: OpportunityWithContactId): { [key: string]: unknown } {
    return {
      brevoDealId: opportunityId.id,
      opportunity
    }
  }

  private async _updateTransmissionStatus(
    opportunityId: OpportunityId,
    attributes: OpportunityUpdateAttributes,
    opportunityData: OpportunityAssociatedData
  ): Promise<void> {
    const opportunityUpdateErr = await this._opportunityRepository.update(opportunityId, attributes, opportunityData.monitorTags())
    if (opportunityUpdateErr.isJust) {
      Monitor.warning(
        'Opportunity transmission status not updated',
        {
          error: opportunityUpdateErr.value,
          brevoDealId: opportunityId.id,
          ...attributes
        },
        opportunityData.monitorTags()
      )
    }
  }

  private _addContactOperatorToOpportunity(opportunity: OpportunityWithContactId): OpportunityWithOperatorContactAndContactId {
    switch (opportunity.type) {
      case OpportunityType.Program:
        return {
          ...opportunity,
          programContactOperator: this._getProgramById(opportunity.id)?.['opérateur de contact']
        }
      case OpportunityType.Project:
      case OpportunityType.CustomProject:
        return {
          ...opportunity,
          programContactOperator: 'TEE' as Operators
        }
    }
  }

  private _addContactIdToOpportunity(opportunity: Opportunity, id: number): OpportunityWithContactId {
    return {
      ...opportunity,
      contactId: id
    }
  }

  private _getProgramById(id: string): ProgramType | undefined {
    return this._programFeatures.getOneById(id)
  }

  private async _sendReturnReceipt(opportunity: OpportunityWithContactId, opportunityData: OpportunityAssociatedData) {
    const hasError = await this._mailRepository.sendReturnReceipt(opportunity, opportunityData)
    if (hasError) {
      Monitor.warning('Error while sending a return receipt', { error: hasError }, opportunityData.monitorTags())
    }
  }

  private async _hasReachedTransmissionLimit(
    opportunity: OpportunityWithContactId,
    opportunityData: OpportunityAssociatedData
  ): Promise<boolean> {
    if (!this._opportunityHubFeatures.hasTransmissionLimit(opportunityData)) {
      return false
    }

    const previousDailyOpportunities = await this._opportunityRepository.getDailyOpportunitiesByContactId(
      opportunity.contactId,
      opportunityData.monitorTags()
    )
    if (previousDailyOpportunities.isErr) {
      return false
    }

    // The current opportunity being already created in BREVO when we check the hub transmission, we count the current program.
    // The question is do we have MORE than one transmissible opportunity, which indicates older transmissions.
    // We count all opportunities types (programs, projects, custom projects) as transmissible here.
    return previousDailyOpportunities.value.length > 1
  }

  private async _verifyAndAddEstablishmentData(opportunity: Opportunity): Promise<Result<Opportunity, Error>> {
    if (!SiretValidator.validate(opportunity.companySiret)) {
      return Result.err(new Error('invalid SIRET')) //since there is a validator in the front end,
      // it means this is a direct query which we can ignore if poorly formatted
    }
    const establishmentInfos = await this._establishmentFeatures.getBySiret(opportunity.companySiret)
    if (establishmentInfos.isErr) {
      return Result.ok(opportunity) // if we don't suceed in enhancing the data, we still want to create an opportunity
    }
    opportunity.companyName = establishmentInfos.value.denomination
    opportunity.companySector = establishmentInfos.value.nafLabel || opportunity.companySector || ''

    const dictionaries = JSON.parse(opportunity.otherData || '[]') as Dictionary[]
    const newDictionary = {} as Dictionary
    if (!this._updateValueInDictionaries(dictionaries, 'codeNAF', establishmentInfos.value.nafCode)) {
      newDictionary['codeNAF'] = establishmentInfos.value.nafCode
    }
    if (!this._updateValueInDictionaries(dictionaries, 'codePostal', establishmentInfos.value.address.zipCode)) {
      newDictionary['codePostal'] = establishmentInfos.value.address.zipCode
    }
    if (!this._updateValueInDictionaries(dictionaries, 'region', establishmentInfos.value.region || '')) {
      newDictionary['region'] = establishmentInfos.value.region || ''
    }
    if (Object.values(newDictionary).length > 0) {
      dictionaries.push(newDictionary)
    }
    opportunity.otherData = JSON.stringify(dictionaries)

    return Result.ok(opportunity)
  }

  private _updateValueInDictionaries(dictionaries: Dictionary[], key: string, val: string): boolean {
    for (const dictionary of dictionaries) {
      if (dictionary && key in dictionary) {
        dictionary[key] = val
        return true
      }
    }
    return false
  }
}

type Dictionary = Record<string, unknown>
