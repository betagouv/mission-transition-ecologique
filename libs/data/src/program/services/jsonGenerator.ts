import path from 'path'
import * as fs from 'fs'
import { fileURLToPath } from 'url'
import { FileManager } from '../../common/fileManager'
import { ProgramStaticBaseType } from '../types/shared'

const OUTPUT_FOLDER_PATH = '../../../static'
const OUTPUT_FILENAME = 'programs.json'

export class JsonGenerator {
  private readonly _dirname = path.dirname(fileURLToPath(import.meta.url))
  private readonly _outputDir = path.join(this._dirname, OUTPUT_FOLDER_PATH)

  async export(programs: ProgramStaticBaseType[]): Promise<void> {
    await this.writeFile(this._removePublicodes(programs))
    console.log('🖊️  Program Json successfully written')
  }

  async writeFile(programs: unknown) {
    const dataAsJson = JSON.stringify(programs, null, 2)
    FileManager.createFolderIfNotExists(this._outputDir)
    const dataOutPath = path.join(this._outputDir, OUTPUT_FILENAME)
    fs.writeFileSync(dataOutPath, dataAsJson, 'utf8')
  }

  // Publicodes are only kept in the YAML files: the application evaluates eligibility from eligibilityData
  private _removePublicodes(programs: ProgramStaticBaseType[]): Omit<ProgramStaticBaseType, 'publicodes'>[] {
    // eslint-disable-next-line unused-imports/no-unused-vars
    return programs.map(({ publicodes, ...program }) => program)
  }
}
