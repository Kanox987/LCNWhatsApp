// /ativar só liga (e avisa se já estava ligado); /desativar desliga o bot do grupo.
import { abrirBanco } from '../src/engine/server/db.js'
import { avaliarEvento } from '../src/engine/server/evaluator.js'
import { criarApi } from '../src/engine/server/api.js'
import { definirDono } from '../src/engine/server/owners.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }
const db = abrirBanco(':memory:')
const api = criarApi(db)
const ctx = (body = null) => ({ body, query: new URLSearchParams(''), req: { headers: {} } })
const agora = new Date().toISOString()
db.prepare('INSERT INTO pools (id, label, created_at, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'Pool', agora, agora)
for (const id of ['ativar-grupo', 'desativar-grupo']) {
  await api.resolver('POST', `/templates/${id}/install`, ctx({ scope: { include: [{ kind: 'everywhere' }] }, parameters: { [id]: { poolId: 'p1' } } }))
}
const GRUPO = '120000000000000012@g.us'
const DONO = '5511977770000@s.whatsapp.net'
const MEMBRO = '5511900000022@s.whatsapp.net'
definirDono(db, DONO, true)
let n = 0
const rodar = (quem, texto) => {
  n++
  return avaliarEvento(db, {
    provider: 'zapo', accountId: 'acc-1', eventId: `acc-1:${GRUPO}:${quem}:e${n}`, occurredAt: agora, replay: false,
    chat: { id: GRUPO, kind: 'group' }, sender: { id: quem, authoredBySelf: false },
    message: { kind: 'text', text: texto }, providerRef: { provider: 'zapo', remoteJid: GRUPO, id: `e${n}` }
  }).results
}
const resp = (res, id) => res.find((x) => x.automationId === id)?.commands?.[0]?.payload?.text
const marca = () => db.prepare("SELECT value_json FROM entity_attributes WHERE scope_kind='group' AND scope_id=? AND key='grupo_ativo'").get(GRUPO)?.value_json

check('desativar com o grupo já desligado avisa', /já está DESATIVADO/.test(resp(rodar(DONO, '/desativar'), 'desativar-grupo') || ''))
check('/ativar liga', /ATIVADO/.test(resp(rodar(DONO, '/ativar'), 'ativar-grupo') || '') && marca() === '"sim"')
const outra = resp(rodar(DONO, '/ativar'), 'ativar-grupo') || ''
check('/ativar de novo avisa que já está ativo e não desliga', /já está ATIVO/.test(outra) && marca() === '"sim"', outra)
check('membro não desativa', resp(rodar(MEMBRO, '/desativar'), 'desativar-grupo') === undefined && marca() === '"sim"')
check('/desativar desliga', /DESATIVADO/.test(resp(rodar(DONO, '/desativar'), 'desativar-grupo') || '') && marca() !== '"sim"')
check('/desativar de novo avisa que já está desativado', /já está DESATIVADO/.test(resp(rodar(DONO, '/desativar'), 'desativar-grupo') || ''))
check('/ativar volta a ligar', /ATIVADO/.test(resp(rodar(DONO, '/ativar'), 'ativar-grupo') || '') && marca() === '"sim"')
process.exit(falhas ? 1 : 0)
