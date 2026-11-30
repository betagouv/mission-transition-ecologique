import { initData } from '@tee/data/static'

export default defineNitroPlugin(() => {
  const config = useRuntimeConfig()
  initData(Boolean(config.isTestData))
})
