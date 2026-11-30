// Resumo da instalação sem código à mostra, e a mensagem do painel quando o
// servidor está acordando (resposta que não é JSON).
import { textoLegivelDoResumo } from '../src/web/public/logic/resumo.js'

let falhas = 0
const check = (nome, ok, extra) => {
  if (!ok) falhas++
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`)
}

const t1 = textoLegivelDoResumo('Canal: {{quoted.channelName}}\nID: {{quoted.channelId}}')
check('variável conhecida vira descrição', t1 === 'Canal: ‹nome do canal› ⏎ ID: ‹id do canal›', t1)
check('nenhuma chave sobra', !/[{}]/.test(textoLegivelDoResumo('a {{params.confirmText}} b {{ x_y }}')))
check('variável desconhecida vira palavras', textoLegivelDoResumo('{{params.confirmText}}') === '‹confirm text›')
check('texto sem variável não muda', textoLegivelDoResumo('Menu atualizado.') === 'Menu atualizado.')
const longo = textoLegivelDoResumo('x'.repeat(300))
check('texto longo é cortado', longo.length === 90 && longo.endsWith('…'), String(longo.length))
check('vazio continua vazio', textoLegivelDoResumo('') === '' && textoLegivelDoResumo(null) === '')

// api.js: servidor acordando devolve HTML
const { api, ApiError } = await import('../src/web/public/api.js')
const real = globalThis.fetch
const resposta = (status, corpo) => async () => new Response(corpo, { status })
globalThis.fetch = resposta(503, '<html><body>Aguarde</body></html>')
let erro
try { await api.health() } catch (e) { erro = e }
check('503 em HTML explica que o painel está acordando', erro instanceof ApiError && /iniciando|reiniciado|acordando/i.test(erro.message) && !/inválida/i.test(erro.message), erro?.message)
globalThis.fetch = resposta(200, '<html>x</html>')
erro = null
try { await api.health() } catch (e) { erro = e }
check('200 que não é JSON continua sendo resposta inválida', /inválida/i.test(erro?.message || ''), erro?.message)
globalThis.fetch = resposta(409, JSON.stringify({ error: 'Já existe.' }))
erro = null
try { await api.health() } catch (e) { erro = e }
check('erro em JSON segue igual', erro?.message === 'Já existe.' && erro.status === 409, erro?.message)
globalThis.fetch = real

if (falhas) { console.error(`\n${falhas} FALHA(S)`); process.exit(1) }
console.log('\nTODOS OS CASOS PASSARAM')
