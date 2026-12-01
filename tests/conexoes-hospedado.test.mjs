// Instância hospedada não nasce com conexão de endereço local, e tira as que já nasceram.
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import { registrarRotasConnections } from '../src/engine/server/routes/connections.js'
import { CONEXOES_PRONTAS } from '../src/engine/server/conexoes/prontas.js'

const rotas = { get () {}, post () {}, put () {}, patch () {}, delete () {} }

async function comAmbiente (valor, fn) {
  const antes = process.env.LCN_HOSTED_MODE
  if (valor == null) delete process.env.LCN_HOSTED_MODE; else process.env.LCN_HOSTED_MODE = valor
  try { return await fn() } finally { if (antes == null) delete process.env.LCN_HOSTED_MODE; else process.env.LCN_HOSTED_MODE = antes }
}

const criar = () => {
  const db = new Database(':memory:')
  db.exec(`CREATE TABLE connections (id TEXT PRIMARY KEY, kind TEXT, config_json TEXT, secret_json TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE entity_attributes (scope_kind TEXT, scope_id TEXT, key TEXT, value_json TEXT, updated_at TEXT, PRIMARY KEY(scope_kind, scope_id, key));`)
  return db
}
const ids = (db) => db.prepare('SELECT id FROM connections ORDER BY id').all().map((r) => r.id)

await comAmbiente(null, () => {
  const db = criar(); registrarRotasConnections(rotas, db)
  assert.deepEqual(ids(db), CONEXOES_PRONTAS.map((c) => c.id).sort(), 'fora do hospedado as prontas nascem')
  console.log('✅ máquina própria: prontas locais nascem')
})
await comAmbiente('1', () => {
  const db = criar(); registrarRotasConnections(rotas, db)
  assert.deepEqual(ids(db), [], 'hospedado não semeia endereço local')
  console.log('✅ hospedado: nenhuma conexão local nasce')
})
await comAmbiente(null, () => {
  const db = criar(); registrarRotasConnections(rotas, db)
  db.prepare("UPDATE connections SET config_json = json_set(config_json,'$.endereco','https://api.exemplo.dev') WHERE id='midia'").run()
  process.env.LCN_HOSTED_MODE = '1'
  registrarRotasConnections(rotas, db)
  assert.deepEqual(ids(db), ['midia'], 'tira a local, mantém a que a pessoa já trocou')
  console.log('✅ hospedado: tira as locais antigas e mantém a que já aponta para fora')
})

await comAmbiente('1', () => {
  const db = criar(); const gets = {}
  registrarRotasConnections({ ...rotas, get (caminho, fn) { gets[caminho] = fn } }, db)
  assert.deepEqual(gets['/connections-prontas'](), [], 'hospedado não oferece modelo com endereço local')
  console.log('✅ hospedado: o catálogo de prontas não oferece endereço local')
})
