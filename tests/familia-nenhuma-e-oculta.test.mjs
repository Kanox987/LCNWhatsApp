// "família: nenhuma" e a família reservada "oculta".
//
// O pedido do dono: um jeito de o comando ficar invisível no /menu — uma
// família que é ignorada, ou poder deixá-lo sem família. Sem família o comando
// já não entrava no /menu, mas na INSTALAÇÃO o template devolvia a categoria
// dele como família, e não havia como recusar. Agora "nenhuma" é uma escolha
// guardada (null) que a instalação respeita.
import { compilar } from '../src/lcn/compilar.js'
import { descompilar } from '../src/lcn/descompilar.js'
import { renderizarTemplate } from '../src/engine/templates/render.js'
import { familiaDoDocumento } from '../src/engine/server/familias.js'

let falhas = 0
const check = (nome, ok, extra) => { if (!ok) falhas++; console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` (${extra})` : ''}`) }

const fonte = (linhaFamilia) => `template teste v1
  nome: Teste
  descrição: Teste de família.
  categoria: modulos-especializados

automação
  tipo: comando
  dispara com: /teste
  nome: Teste
  pool: p
  acessa: texto
  casa: exato
  quem: só externos
${linhaFamilia ? `  ${linhaFamilia}\n` : ''}
  responde "oi"

# nós: gatilho-comando, responder
`

const nenhuma = compilar(fonte('família: nenhuma'))
check('"família: nenhuma" guarda null', nenhuma.documentTemplate.display?.family === null)
check('null é sem família', familiaDoDocumento(nenhuma.documentTemplate) === null)
const doc = renderizarTemplate({ ...nenhuma.template, documentTemplate: nenhuma.documentTemplate }, {})
check('a instalação não repõe a categoria', familiaDoDocumento(doc) === null, JSON.stringify(doc?.display))
check('volta como "família: nenhuma"', /família: nenhuma/.test(descompilar(nenhuma.documentTemplate, nenhuma.template)))

const omitida = compilar(fonte(''))
const instOmitida = renderizarTemplate({ ...omitida.template, documentTemplate: omitida.documentTemplate }, {})
check('sem a linha, a categoria continua virando família', familiaDoDocumento(instOmitida) === omitida.template.category, String(familiaDoDocumento(instOmitida)))

console.log(falhas === 0 ? '\nfamília nenhuma/oculta: tudo certo' : `\n${falhas} falha(s)`)
process.exit(falhas === 0 ? 0 : 1)
