import { archive } from './archive.mjs'
import { join } from 'node:path'

process.umask(0o077)
const store = archive(process.env.DATA_DIR || join(import.meta.dirname, '../data'))
try {
  console.log('Добавлено записей —', await store.importSeed())
} finally {
  store.close()
}
