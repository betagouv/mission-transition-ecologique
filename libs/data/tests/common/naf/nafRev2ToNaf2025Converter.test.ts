import { describe, expect, test } from 'vitest'
import { NafRev2ToNaf2025Converter } from '../../../src/common/naf/nafRev2ToNaf2025Converter'

describe('NafRev2ToNaf2025Converter', () => {
  describe('convertSectors', () => {
    test('keeps sections A to I', () => {
      const sectors = [...'ABCDEFGHI']
      expect(NafRev2ToNaf2025Converter.convertSectors(sectors)).toEqual(sectors)
    })

    test('splits J into J and K', () => {
      expect(NafRev2ToNaf2025Converter.convertSectors(['J'])).toEqual(['J', 'K'])
    })

    test('shifts sections K to U by one letter', () => {
      expect(NafRev2ToNaf2025Converter.convertSectors([...'KLMNOPQRSTU'])).toEqual([...'LMNOPQRSTUV'])
    })

    test('converts the 21 NAF rév. 2 sections to the 22 NAF 2025 sections', () => {
      expect(NafRev2ToNaf2025Converter.convertSectors([...'ABCDEFGHIJKLMNOPQRSTU'])).toEqual([...'ABCDEFGHIJKLMNOPQRSTUV'])
    })

    test('removes duplicates and sorts the result', () => {
      expect(NafRev2ToNaf2025Converter.convertSectors(['U', 'J', 'A', 'J'])).toEqual(['A', 'J', 'K', 'V'])
    })

    test('returns an empty list without sectors', () => {
      expect(NafRev2ToNaf2025Converter.convertSectors([])).toEqual([])
    })

    test('does not modify its input', () => {
      const sectors = ['U', 'J']
      NafRev2ToNaf2025Converter.convertSectors(sectors)
      expect(sectors).toEqual(['U', 'J'])
    })
  })

  describe('convertPriority', () => {
    test('keeps a priority with only a default', () => {
      expect(NafRev2ToNaf2025Converter.convertPriority({ default: 40 })).toEqual({ priority: { default: 40 }, unconverted: [] })
    })

    test('shifts the section keys and keeps their values', () => {
      expect(NafRev2ToNaf2025Converter.convertPriority({ default: 191, I: 8, Q: 5, T: 1 }).priority).toEqual({
        default: 191,
        I: 8,
        R: 5,
        U: 1
      })
    })

    test('gives the priority of J to both J and K, without mixing it with the one of K', () => {
      expect(NafRev2ToNaf2025Converter.convertPriority({ default: 10, K: 4, J: 3 }).priority).toEqual({ default: 10, J: 3, K: 3, L: 4 })
    })

    // 55, 55.3, 56 and 86.1 are the codes used in projects.json
    test.each(['55', '55.3', '56', '86.1', '55.30'])('keeps the code %s, whose activities all stay under it in NAF 2025', (code) => {
      expect(NafRev2ToNaf2025Converter.convertPriority({ default: 10, [code]: 2 })).toEqual({
        priority: { default: 10, [code]: 2 },
        unconverted: []
      })
    })

    test.each(['45', '01.11Z', '55.30Z'])('leaves out and reports the code %s, whose activities change code in NAF 2025', (code) => {
      expect(NafRev2ToNaf2025Converter.convertPriority({ default: 10, [code]: 2 })).toEqual({
        priority: { default: 10 },
        unconverted: [code]
      })
    })

    test.each(['W', '6', '04', '55.', '553', '55.3Z', '55.30z', 'toString'])('leaves out and reports %s, not a NAF rév. 2 code', (code) => {
      expect(NafRev2ToNaf2025Converter.convertPriority({ default: 10, [code]: 2 })).toEqual({
        priority: { default: 10 },
        unconverted: [code]
      })
    })
  })
})
