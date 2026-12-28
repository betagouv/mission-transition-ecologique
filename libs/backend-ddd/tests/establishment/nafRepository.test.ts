import { naf2025ToRev2, nafMapping } from '@tee/data/static'
import { Maybe } from 'true-myth'
import { NafRepository } from '../../src/establishment/infrastructure/json/nafRepository'

describe('NafRepository', () => {
  test.each([
    ['62.01Z', 'J', '62'],
    ['62.10Y', 'J', '62'],
    ['56.11G', 'I', '56'],
    ['47.92H', 'G', '47'],
    ['64.19Y', 'K', '64']
  ])('finds the NAF rév. 2 section and division of %s', (nafCode, section, division) => {
    const repository = new NafRepository()

    expect(repository.getSectionCode(nafCode)).toEqual(Maybe.of(section))
    expect(repository.getNiv2(nafCode)).toEqual(Maybe.of(division))
    expect(repository.getLabel(nafCode).isJust).toBe(true)
  })

  test('returns nothing for an unknown code', () => {
    expect(new NafRepository().getSectionCode('00.00X').isNothing).toBe(true)
  })

  test('every NAF 2025 code leads to an existing NAF rév. 2 code', () => {
    const nafRev2Codes = new Set(nafMapping.map((naf) => naf.NIV5))

    expect(Object.values(naf2025ToRev2).filter((code) => !nafRev2Codes.has(code))).toEqual([])
  })
})
