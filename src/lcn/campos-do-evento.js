// O catálogo dos dados que um comando enxerga: tudo que se escreve entre
// {{chaves}} no texto ou como "evento <caminho>" numa condição.
//
// Fonte única: a ajuda ao passar o mouse e a aba Referência leem daqui. O
// contexto de verdade é montado em `engine/server/evaluator.js` (interpolação)
// e `engine/zapoAdapter.js` (forma do evento); o teste de deriva compara este
// catálogo com os dois, para uma chave nova no motor não ficar sem explicação.
//
// Regra do motor que vale para TODOS os campos: dado ausente não vira vazio —
// o marcador fica literal ({{x}}) no texto, e numa condição o campo ausente
// nunca satisfaz "contém"/"começa com". `vazio: true` diz que o campo pode
// faltar naquela mensagem.

const f = (caminho, tipo, ajuda, exemplo, vazio = false) => Object.freeze({ caminho, tipo, ajuda, exemplo, vazio })

export const CAMPOS_DO_EVENTO = Object.freeze([
  // --- a mensagem ---------------------------------------------------------
  f('message.text', 'texto', 'O texto da mensagem, inteiro. Em mídia com legenda, a legenda.', '/dow https://…', true),
  f('message.kind', 'texto', 'O tipo: text, audio, image, video, document, view_once, sticker ou group.', 'image'),
  f('message.args', 'texto', 'O que veio depois do comando. Em "/dow https://x" é "https://x".', 'https://x', true),
  f('message.link', 'texto', 'O primeiro link encontrado no texto da mensagem.', 'https://youtu.be/abc', true),
  f('message.mediaKind', 'texto', 'O tipo da mídia anexada, quando há.', 'video', true),
  f('message.mediaCaption', 'texto', 'A legenda da mídia anexada.', 'olha isso', true),
  f('message.buttonReply', 'objeto', 'A resposta a um botão ou lista (id, texto, forma). Só existe quando a pessoa tocou num botão.', '', true),
  f('message.mentions', 'lista', 'Quem foi mencionado com @ na mensagem.', '', true),
  f('argumentos.<nome>', 'texto', 'Um argumento nomeado do comando, como declarado em "argumento:".', '', true),

  // --- quem mandou --------------------------------------------------------
  f('sender.id', 'texto', 'O identificador de quem mandou (número@servidor).', '5522999999999@s.whatsapp.net'),
  f('sender.number', 'texto', 'O número de quem mandou, só dígitos.', '5522999999999', true),
  f('sender.name', 'texto', 'O nome que a pessoa usa no WhatsApp.', 'Maria', true),
  f('sender.isOwner', 'sim/não', 'Verdadeiro quando quem mandou é o dono do bot.', 'true'),
  f('sender.authoredBySelf', 'sim/não', 'Verdadeiro quando a mensagem foi escrita pela própria conta do bot.', 'false'),
  f('sender.lists.<nome>', 'sim/não', 'Se quem mandou está na lista nomeada. Use: se evento sender.lists.vip == true.', 'true', true),
  f('sender.isAdmin', 'sim/não', 'Verdadeiro quando quem mandou é admin do grupo. Fora de grupo, ou com a lista do grupo ainda não carregada, o campo falta.', 'true', true),

  // --- a conversa ---------------------------------------------------------
  f('chat.id', 'texto', 'O identificador da conversa (contato ou grupo).', '120363…@g.us'),
  f('chat.kind', 'texto', 'direct (privado), group, channel ou unknown.', 'group'),
  f('chat.name', 'texto', 'O nome do grupo, quando conhecido.', 'Família', true),
  f('chat.number', 'texto', 'O número da conversa privada, só dígitos.', '5522999999999', true),

  // --- a mensagem respondida ---------------------------------------------
  f('quoted.text', 'texto', 'O texto da mensagem que foi respondida.', 'bom dia', true),
  f('quoted.sender', 'texto', 'Quem escreveu a mensagem respondida.', '5522999999999@s.whatsapp.net', true),
  f('quoted.number', 'texto', 'O número de quem escreveu a mensagem respondida.', '5522999999999', true),
  f('quoted.link', 'texto', 'O primeiro link da mensagem respondida.', 'https://youtu.be/abc', true),
  f('quoted.channelId', 'texto', 'Quando a resposta é a uma postagem de canal, o identificador do canal. Em mensagem comum fica ausente.', '120363…@newsletter', true),
  f('quoted.channelName', 'texto', 'O nome do canal da postagem respondida.', 'Notícias', true),
  f('quoted.forms', 'texto', 'Como a mensagem respondida chegou (encaminhada, de canal…).', '', true),
  f('quoted.raw', 'texto', 'A mensagem respondida como o WhatsApp entregou, sem as chaves e endereços da mídia.', '', true),
  f('quoted.id', 'texto', 'O identificador da mensagem respondida.', '3EB0A1B2C3D4', true),
  f('quoted.buttons', 'texto', 'O que dá para tocar na mensagem respondida, uma linha por botão ou item de lista.', 'Abrir site → link https://exemplo.com', true),
  f('quoted.media', 'texto', 'A mídia respondida em poucas linhas: tipo, tamanho, duração e id.', 'tipo: image (image/jpeg)', true),
  f('quoted.mediaKind', 'texto', 'O tipo da mídia respondida (image, video, audio, sticker, document).', 'video', true),
  f('quoted.mimetype', 'texto', 'O mimetype da mídia respondida.', 'video/mp4', true),
  f('quoted.size', 'texto', 'O tamanho da mídia respondida.', '1.2 MB', true),
  f('target.id', 'texto', 'Quem o comando mira: o @mencionado ou, sem menção, o autor da mensagem respondida. Sem alvo, o campo falta.', '5522999999999@s.whatsapp.net', true),
  f('target.number', 'texto', 'O número do alvo, só dígitos.', '5522999999999', true),
  f('target.lists.<nome>', 'sim/não', 'Se o alvo está na lista nomeada.', 'true', true),

  // --- mídia --------------------------------------------------------------
  f('media.kind', 'texto', 'O tipo do arquivo que chegou (image, video, audio, document…).', 'video', true),
  f('media.caption', 'texto', 'A legenda do arquivo que chegou.', '', true),

  // --- o bot e o relógio --------------------------------------------------
  f('bot.id', 'texto', 'O identificador do bot que recebeu a mensagem.', ''),
  f('bot.isAdmin', 'sim/não', 'Verdadeiro quando o bot é admin do grupo.', 'true', true),
  f('now.date', 'texto', 'A data de hoje, dd/mm/aaaa.', '30/11/2026'),
  f('now.time', 'texto', 'A hora agora, hh:mm.', '14:05'),
  f('now.weekday', 'texto', 'O dia da semana, por extenso.', 'segunda-feira'),
  f('now.day', 'número', 'O dia do mês.', '30'),
  f('now.month', 'número', 'O mês, de 1 a 12.', '11'),
  f('now.year', 'número', 'O ano.', '2026'),
  f('now.hour', 'número', 'A hora, de 0 a 23.', '14'),
  f('now.minute', 'número', 'O minuto.', '5'),
  f('now.greeting', 'texto', 'Bom dia, boa tarde ou boa noite, conforme a hora.', 'boa tarde'),
  f('now.iso', 'texto', 'O instante em formato ISO 8601.', '2026-11-30T14:05:00.000Z'),

  // --- eventos de grupo (gatilho "quando alguém entra, sai, é promovido…") --
  // Só existem quando a automação foi disparada por uma mudança no grupo; numa
  // mensagem comum `group` é vazio e o marcador fica literal.
  f('group.action', 'texto', 'O que aconteceu no grupo: add (entrou), remove (saiu), promote (promovido), demote (rebaixado) ou subject (mudou o nome).', 'add', true),
  f('group.author', 'texto', 'Quem fez a mudança (o admin que adicionou, removeu, promoveu…). Quem entrou sozinho por link aparece aqui também.', '5522999999999@s.whatsapp.net', true),
  f('group.participants.<n>.id', 'texto', 'O número (identificador) de quem foi afetado. A lista começa em 0: group.participants.0.id é o primeiro. Quando várias pessoas entram juntas, cada uma é um item.', '5522999999999@s.whatsapp.net', true),
  f('group.subject', 'texto', 'O novo nome do grupo, quando a ação é mudar o nome.', 'Família', true),
  f('group.description', 'texto', 'A nova descrição do grupo, quando ela mudou.', '', true),

  // --- variáveis e respostas ---------------------------------------------
  f('var.<escopo>.<nome>', 'qualquer', 'Uma variável sua. O escopo (chat, sender, member, target, global…) diz de quem ela é.', '{{var.sender.pontos}}', true),
  f('local.<nome>', 'qualquer', 'Uma variável local desta execução. Não persiste para a próxima mensagem.', '', true),

  // --- a resposta de uma API / conexão -----------------------------------
  f('resultado.tipo', 'texto', 'O que a conexão devolveu: texto, json, imagem, video, audio ou arquivo.', 'json', true),
  f('resultado.mime', 'texto', 'O tipo do conteúdo devolvido (MIME).', 'application/json', true),
  f('resultado.texto', 'texto', 'A resposta em texto puro, quando é texto ou JSON.', '', true),
  f('resultado.dados.<campo>', 'qualquer', 'Um campo do JSON devolvido. Aninhado se escreve com ponto: resultado.dados.titulo, resultado.dados.itens.0.nome. Se a API não mandou o campo, ele fica ausente.', '{{resultado.dados.titulo}}', true)
])
