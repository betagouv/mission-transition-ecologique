import { nafMapping, nafMapping2025 } from '@tee/data/static'
import { NafRepository } from '../../src/establishment/infrastructure/json/nafRepository'

describe('NafRepository', () => {
  test('finds the label and the section of a NAF rév. 2 code', () => {
    const repository = new NafRepository()
    expect(repository.getLabel('62.01Z').unwrapOr('')).toBe('Programmation informatique')
    expect(repository.getSectionCode('62.01Z').unwrapOr('')).toBe('J')
  })

  test('finds the label of a NAF 2025 code', () => {
    expect(new NafRepository().getLabel('62.10Y').unwrapOr('')).toBe('Activités de programmation informatique')
  })

  test('gives no section for a NAF 2025 code, since sections are compared to NAF rév. 2 data', () => {
    expect(new NafRepository().getSectionCode('62.10Y').isNothing).toBe(true)
  })

  test('finds nothing for an unknown code', () => {
    const repository = new NafRepository()
    expect(repository.getLabel('00.00X').isNothing).toBe(true)
    expect(repository.getSectionCode('00.00X').isNothing).toBe(true)
  })

  test('no code exists in both nomenclatures', () => {
    const codes = new Set(nafMapping.map((data) => data.NIV5))
    expect(nafMapping2025.filter((data) => codes.has(data.NIV5))).toEqual([])
  })
})
