// O PREFIXO DOS COMANDOS, por conversa.
//
// Um comando é escrito com "/" (`dispara com: /menu`), e essa barra quer dizer
// "o prefixo deste lugar". Quem troca o prefixo não reescreve comando nenhum:
// grava o arquivo `prefixo` da pasta config/ (ordem de busca em configLocal.js).
// Sem arquivo, ou com ele vazio, o prefixo é "/", que é o comportamento de
// sempre. Palavra que não começa com "/" (ex.: "!ping") nunca muda.
import { valorDeConfig } from './configLocal.js'

export const PREFIXO_PADRAO = '/'
const TAMANHO_MAXIMO = 16

// Prefixo com espaço partiria o comando em dois, então é ignorado como se o
// arquivo estivesse vazio.
const serve = (valor) => valor.length <= TAMANHO_MAXIMO && !/\s/.test(valor)

export function prefixoDe (chat) {
  return valorDeConfig('prefixo', chat, serve) || PREFIXO_PADRAO
}

export function comPrefixo (palavra, prefixo = PREFIXO_PADRAO) {
  if (typeof palavra !== 'string' || prefixo === PREFIXO_PADRAO) return palavra
  return /^\/[^\s/]/.test(palavra) ? `${prefixo}${palavra.slice(1)}` : palavra
}

// As palavras que acordam o gatilho naquela conversa. `prefix: 'both'` aceita
// também a forma escrita: é o que garante que o comando que troca o prefixo
// continue respondendo a "/..." mesmo depois de um valor errado.
export function palavrasDoGatilho (config, prefixo = PREFIXO_PADRAO) {
  const escritas = [config?.command, ...(Array.isArray(config?.aliases) ? config.aliases : [])]
    .filter((palavra) => typeof palavra === 'string' && palavra)
  const locais = escritas.map((palavra) => comPrefixo(palavra, prefixo))
  return config?.prefix === 'both' ? [...new Set([...locais, ...escritas])] : locais
}
