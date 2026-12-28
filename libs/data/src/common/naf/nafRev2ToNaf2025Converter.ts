import { ProjectPriority } from '../../project/types/shared'

/**
 * Converts NAF rév. 2 codes to NAF 2025 at a coarse grain, with the same rules as the TEE back-office
 * (NafRev2ToNaf2025Converter in mission-transition-ecologique-back).
 *
 * Must be applied only once: a code already in NAF 2025 must never go through it again (`K` would become `L`).
 */
export class NafRev2ToNaf2025Converter {
  /**
   * Each NAF 2025 section comes from the NAF rév. 2 section that gives it the most subclasses:
   * section J is cut in two, the following letters shift by one.
   */
  private static readonly _sectionMap: Readonly<Record<string, readonly string[]>> = {
    A: ['A'],
    B: ['B'],
    C: ['C'],
    D: ['D'],
    E: ['E'],
    F: ['F'],
    G: ['G'],
    H: ['H'],
    I: ['I'],
    J: ['J', 'K'],
    K: ['L'],
    L: ['M'],
    M: ['N'],
    N: ['O'],
    O: ['P'],
    P: ['Q'],
    Q: ['R'],
    R: ['S'],
    S: ['T'],
    T: ['U'],
    U: ['V']
  }

  /**
   * Finer codes used in Baserow whose activities all stay under the same code in NAF 2025,
   * checked against the INSEE correspondence table (Correspondances_NAFrev2-NAF2025.xlsx).
   * Check that table before adding a code here.
   */
  private static readonly _unchangedCodes: readonly string[] = ['55', '55.3', '56', '86.1']

  /**
   * The NAF 2025 codes of a NAF rév. 2 section or code, empty when it has no known equivalent.
   */
  static convertCode(code: string): string[] {
    if (Object.hasOwn(this._sectionMap, code)) {
      return [...this._sectionMap[code]]
    }
    return this._unchangedCodes.includes(code) ? [code] : []
  }

  /**
   * NAF 2025 sections, without duplicates and in the nomenclature order (alphabetical).
   */
  static convertSectors(sectors: readonly string[]): string[] {
    return [...new Set(sectors.flatMap((sector) => this.convertCode(sector)))].sort()
  }

  /**
   * Codes without a known equivalent are left out and returned in `unconverted`, so that the caller can report them.
   */
  static convertPriority(priority: ProjectPriority): { priority: ProjectPriority; unconverted: string[] } {
    const { default: defaultPriority, ...specificPriorities } = priority
    const result: ProjectPriority = { default: defaultPriority }
    const unconverted: string[] = []

    Object.entries(specificPriorities).forEach(([code, value]) => {
      const convertedCodes = this.convertCode(code)
      if (!convertedCodes.length) {
        unconverted.push(code)
      }
      convertedCodes.forEach((convertedCode) => {
        result[convertedCode] = value
      })
    })

    return { priority: result, unconverted }
  }
}
