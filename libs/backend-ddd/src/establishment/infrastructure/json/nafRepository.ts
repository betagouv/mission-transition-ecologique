import { nafMapping, nafMapping2025 } from '@tee/data/static'
import { Maybe } from 'true-myth'
import { NafRepository as NafRepositoryType } from '../../domain/spi'
import { CompanyActivityType, NAF1, normalizeString } from '@tee/common'
import { Result } from 'true-myth'

export class NafRepository implements NafRepositoryType {
  private _lastNafCode = ''
  private _lastNafData: NafData | undefined

  /**
   * Label of a NAF rév. 2 or NAF 2025 code: no code exists in both nomenclatures (their last letters differ).
   *
   * The other getters only know NAF rév. 2, on purpose: their result is compared to NAF rév. 2 data (eligibility and
   * priority of the projects, eligibility of the programs), where a NAF 2025 section has another meaning (K, R...).
   */
  public getLabel(nafCode: string): Maybe<string> {
    const nafData = this._findNafData(nafCode) ?? nafMapping2025.find((data) => data.NIV5 === nafCode)
    return Maybe.of(nafData?.label_vf)
  }

  public getSectionCode(nafCode: string): Maybe<string> {
    const nafData = this._findNafData(nafCode)
    return Maybe.of(nafData?.NIV1)
  }

  public getNiv2(nafCode: string): Maybe<string> {
    const nafData = this._findNafData(nafCode)
    return Maybe.of(nafData?.NIV2)
  }

  public getNiv3(nafCode: string): Maybe<string> {
    const nafData = this._findNafData(nafCode)
    return Maybe.of(nafData?.NIV3)
  }

  public getNiv4(nafCode: string): Maybe<string> {
    const nafData = this._findNafData(nafCode)
    return Maybe.of(nafData?.NIV4)
  }

  public searchNAF(searchTerm: string): Result<CompanyActivityType[], Error> {
    let results = []
    const normalizedSearch = normalizeString(searchTerm)
    if (normalizedSearch === '') {
      results = nafMapping
    } else {
      const regex = /^\d{1,2}(\.?(\d{1,2}[A-Z]?)?)?$/
      const isSearchByNAfCode = regex.test(searchTerm)
      if (isSearchByNAfCode) {
        results = nafMapping.filter((pair: { NIV5: string }) => normalizeString(pair.NIV5).startsWith(normalizedSearch))
      } else if (searchTerm.length === 1) {
        results = nafMapping.filter((pair: { NIV1: string }) => normalizeString(pair.NIV1) === normalizedSearch)
      } else {
        results = nafMapping.filter((pair: { label_vf: string }) => normalizeString(pair.label_vf).includes(normalizedSearch))
      }
    }
    return Result.ok(
      results
        .sort((a: { label_vf: string }, b: { label_vf: string }) => a.label_vf.localeCompare(b.label_vf))
        .map((result) => ({ secteur: result.label_vf, codeNAF: result.NIV5, codeNAF1: result.NIV1 as NAF1 }))
    )
  }

  private _findNafData(nafCode: string): NafData | undefined {
    if (this._lastNafCode !== nafCode) {
      this._lastNafCode = nafCode
      this._lastNafData = nafMapping.find((data: data) => data.NIV5 === nafCode)
    }
    return this._lastNafData
  }
}

type data = {
  tags: string[]
  tagsFr: string[]
  NIV5: string
  NIV4: string
  NIV3: string
  NIV2: string
  NIV1: string
  label_vf: string
}

interface NafData {
  NIV5: string
  NIV4: string
  NIV3: string
  NIV2: string
  NIV1: string
  label_vf: string
}
