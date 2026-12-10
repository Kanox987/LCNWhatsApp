// VALOR DE CONFIGURAÇÃO DAQUELE LUGAR, lido de arquivo do acervo.
//
// Um arquivo `config/<nome>.txt` vira `{{config.<nome>}}` em qualquer comando,
// e quem quer mudar o valor edita o arquivo (pelo painel ou por um comando com
// `sobrescreve no acervo` + `cria se faltar`). Do mais específico para o mais
// geral, vale o primeiro que existir:
//   config/<nome>/<número da conversa>.txt   só aquela conversa
//   config/<nome>-grupos.txt                 todos os grupos
//   config/<nome>-privado.txt                todos os privados
//   config/<nome>.txt                        o bot inteiro
import { textoDeConfig } from '../../mediaLibrary.js'

const NOME_VALIDO = /^[A-Za-z0-9_-]{1,64}$/

export function numeroDaConversa (chat) {
  const id = typeof chat?.id === 'string' ? chat.id : ''
  return id.split('@')[0].split(':')[0].replace(/\D/g, '')
}

// `aceita` deixa quem chama recusar um valor sem esconder o mais geral: um
// prefixo inválido na conversa não apaga o prefixo do bot.
export function valorDeConfig (nome, chat, aceita = Boolean) {
  if (!NOME_VALIDO.test(String(nome ?? ''))) return null
  const numero = numeroDaConversa(chat)
  const doTipo = chat?.kind === 'group' ? 'grupos' : chat?.kind === 'direct' ? 'privado' : null
  const candidatos = [
    numero && `config/${nome}/${numero}`,
    doTipo && `config/${nome}-${doTipo}`,
    `config/${nome}`
  ]
  for (const caminho of candidatos) {
    if (!caminho) continue
    const valor = (textoDeConfig(`${caminho}.txt`) ?? textoDeConfig(caminho) ?? '').trim()
    if (valor && aceita(valor)) return valor
  }
  return null
}
