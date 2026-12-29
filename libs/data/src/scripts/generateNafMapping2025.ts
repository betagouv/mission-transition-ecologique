import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { FileManager } from '../common/fileManager'

/**
 * Generates static/nafMapping2025.json, same format as nafMapping.json (NAF rév. 2), from the NAF 2025 structure of Recap,
 * the TEE back-office (libs/format-adapters/src/naf/data/naf2025.ts in betagouv/mission-transition-ecologique-back),
 * generated there from the INSEE workbook by `pnpm data:naf`.
 *
 * `tags` and `tagsFr` are left empty: no TypeScript code reads them.
 *
 * Usage, from libs/data: npx tsx src/scripts/generateNafMapping2025.ts [path to naf2025.ts]
 * Then report the logged source in the comment of `nafMapping2025` in static/index.ts.
 */
interface Naf2025Entry {
  code: string
  label: string
}

interface Naf2025Data {
  source: { file: string; url: string; sha256: string; modifiedAt: string }
  divisions: (Naf2025Entry & { section: string })[]
  subclasses: Naf2025Entry[]
}

const dirname = path.dirname(fileURLToPath(import.meta.url))
const defaultInputPath = path.join(dirname, '../../../../../TEE-POC-Backoffice/libs/format-adapters/src/naf/data/naf2025.ts')
const outputPath = path.join(dirname, '../../static/nafMapping2025.json')

async function generateNafMapping2025(inputPath: string) {
  const { NAF_2025: data } = (await import(pathToFileURL(inputPath).href)) as { NAF_2025: Naf2025Data }
  const sectionByDivision = new Map(data.divisions.map((division) => [division.code, division.section]))

  const mapping = data.subclasses.map(({ code, label }) => {
    const division = code.slice(0, 2)
    const section = sectionByDivision.get(division)
    if (!section) {
      throw new Error(`No section found for the NAF 2025 code ${code}`)
    }
    return {
      tags: [],
      tagsFr: [],
      NIV5: code,
      NIV4: code.slice(0, 5),
      NIV3: code.slice(0, 4),
      NIV2: division,
      NIV1: section,
      label_vf: label
    }
  })

  FileManager.writeJson(outputPath, mapping, `nafMapping2025.json updated: ${mapping.length} codes`)
  console.log('Source:', data.source)
}

generateNafMapping2025(path.resolve(process.argv[2] ?? defaultInputPath)).catch((error) => {
  console.error('Error during the NAF 2025 mapping generation:', error)
  process.exitCode = 1
})
