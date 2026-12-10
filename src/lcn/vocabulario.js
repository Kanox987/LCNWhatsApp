// O vocabulário da linguagem `.lcn`, em português.
//
// UMA tabela serve às duas direções — escrever texto a partir do documento e
// ler documento a partir do texto. Duas tabelas separadas sairiam de sincronia,
// que é exatamente como a lista de variáveis do interpolador divergiu da lista
// da condição nesta base.
//
// A linguagem não é interpretada em lugar nenhum: ela COMPILA para o mesmo
// grafo de nós que o motor já executa, e o resultado passa pelo mesmo schema e
// pelo mesmo publish de sempre. Um `.lcn` malicioso no máximo gera JSON que a
// validação rejeita.

// --- ações: palavra -> tipo de nó, e como os campos aparecem no texto ------
//
// `campos` lista os campos do config na ORDEM em que saem no texto. O primeiro
// com `inline: true` vai na mesma linha da palavra-chave; o resto vira linha
// indentada `nome: valor`. Campo ausente no documento não aparece no texto, e
// texto sem o campo não inventa valor — ausente continua ausente.
export const ACOES = Object.freeze([
  {
    palavra: 'responde',
    tipo: 'action.whatsapp.reply',
    campos: [
      { chave: 'text', inline: true, tipo: 'texto' },
      // Numerar é apresentar a lista já montada, não mudar seus dados nem
      // ensinar o interpolador a executar um laço escondido dentro do texto.
      { chave: 'numbered', rotulo: 'numeração', tipo: 'booleano' },
      // METADADOS DA MENSAGEM QUE SAI.
      //
      // `marca` é a menção: o @ que faz o WhatsApp notificar alguém e pintar o
      // nome. Sem ela, escrever "@5511999999999" no texto manda um número
      // cru — parece uma menção e não é, não notifica ninguém, e quem recebe
      // só vê dígitos. A menção de verdade mora no contexto da mensagem, não
      // no texto, e é por isso que ela precisa ser um campo.
      //
      // Aceita vários, separados por vírgula, e aceita marcador: o caso comum
      // é "marca: {{sender.id}}" para responder avisando a pessoa.
      { chave: 'mentions', rotulo: 'marca', tipo: 'texto' },
      // Faz a mensagem sair com o selo de encaminhada. É decoração de
      // contexto, e o WhatsApp a trata como tal.
      { chave: 'forward', rotulo: 'encaminhada', tipo: 'booleano' }
    ]
  },
  {
    palavra: 'responde rico',
    tipo: 'action.whatsapp.rich',
    campos: [
      { chave: 'text', inline: true, tipo: 'texto' },
      { chave: 'richKind', rotulo: 'formato', tipo: 'palavra', palavras: { code: 'código', latex: 'fórmula', text: 'texto' } },
      { chave: 'language', rotulo: 'linguagem', tipo: 'palavra' },
      { chave: 'fallbackText', rotulo: 'senão', tipo: 'texto' }
    ]
  },
  {
    palavra: 'baixa',
    tipo: 'action.media.download',
    campos: [
      { chave: 'url', inline: true, tipo: 'texto' },
      { chave: 'modo', rotulo: 'modo', tipo: 'palavra', palavras: { auto: 'automático', video: 'vídeo', audio: 'áudio', thumbnail: 'capa' } },
      // Como entregar quando o post tem VÁRIAS mídias. `palavras` traduz o
      // código do documento para a palavra escrita no .lcn, nos dois sentidos —
      // a linguagem é em português, e "album"/"separate" no meio do texto
      // seriam as únicas palavras estrangeiras do arquivo.
      { chave: 'delivery', rotulo: 'entrega', tipo: 'palavra', palavras: { carrossel: 'carrossel', album: 'álbum', separate: 'separado' } },
      { chave: 'ackText', rotulo: 'avisa', tipo: 'texto' },
      { chave: 'caption', rotulo: 'legenda', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem mídia', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  // Chamar uma função declarada numa conexão.
  //
  // A única ação com campos ABERTOS: as entradas são o que a conexão declarou,
  // e o compilador não pode conhecê-las de antemão — se conhecesse, a gente
  // teria voltado ao problema que isto resolve, com o serviço fixo no meu
  // código. Elas vão num bloco `com`, e o resto são campos normais.
  //
  // `mapa: 'inputs'` é o que diz ao compilador para tratar esse bloco assim.
  {
    palavra: 'chama',
    tipo: 'action.connection.call',
    // `midia.baixar` na mesma linha: a conexão e a função, separadas por ponto.
    alvo: { conexao: 'connectionRef', funcao: 'function' },
    mapa: { bloco: 'com', chave: 'inputs' },
    // AS ENTRADAS QUE RECEBEM ARQUIVO. Escritas dentro do mesmo bloco `com`,
    // porque são entradas da função como as outras — mas guardadas fora de
    // `inputs`, porque ali tudo passa pelo interpolador e token de mídia no
    // interpolador é o que o invariante 4 proíbe.
    //
    // São DUAS porque existe função que precisa de duas fotos: trocar o fundo
    // recebe a foto da pessoa e a foto que vira o fundo. Uma mensagem de
    // comando pode carregar as duas — a que ela responde e a que vem anexada —
    // e é a palavra escrita aqui que diz qual é qual.
    //
    // A PRIMEIRA linha de arquivo do bloco preenche `mediaInput`, a segunda
    // `mediaInput2`. A ordem é a da escrita, que é a mesma em que a função
    // declara: primeiro o assunto, depois o acessório.
    arquivos: [
      // Sem dizer de onde: a mídia da mensagem e, se não houver, a da citada.
      // É o comportamento de sempre, e o que quase todo comando quer.
      { palavra: 'a mídia', chave: 'mediaInput', origem: 'mediaFrom' },
      // A CITADA, e só ela. Existe para desempatar quando são duas: a foto
      // respondida é o assunto, a anexada é o fundo.
      { palavra: 'a mídia citada', chave: 'mediaInput', origem: 'mediaFrom', valor: 'citada' },
      // A ANEXADA, e só ela. O outro lado do mesmo desempate.
      { palavra: 'a mídia anexada', chave: 'mediaInput', origem: 'mediaFrom', valor: 'mensagem' },
      // O que a chamada ANTERIOR devolveu — é o que faz duas chamadas em
      // sequência virarem um cano, em vez de duas chamadas soltas sobre a
      // mesma mídia.
      { palavra: 'o resultado', chave: 'mediaInput', origem: 'mediaFrom', valor: 'resultado' }
    ],
    campos: [
      { chave: 'delivery', rotulo: 'entrega', tipo: 'palavra', palavras: { carrossel: 'carrossel', album: 'álbum', separate: 'separado' } },
      { chave: 'ackText', rotulo: 'avisa', tipo: 'texto' },
      { chave: 'caption', rotulo: 'legenda', tipo: 'texto' },
      // QUAL mensagem a resposta marca. O padrão é a citada, que é o certo
      // para o download de link; "quem pediu" é o certo quando o pedido se
      // basta — o nome da música digitado, ou o toque no botão do carrossel.
      { chave: 'quoteFrom', rotulo: 'cita', tipo: 'palavra', palavras: { citada: 'a citada', mensagem: 'quem pediu' } },
      { chave: 'notFoundText', rotulo: 'sem dados', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  {
    palavra: 'envia arquivo',
    tipo: 'action.whatsapp.sendFile',
    campos: [
      // O valor na mesma linha é o CAMINHO, que é o que uma pessoa escreve
      // ("produtos/fotos/capa.jpg"). O id continua aceito como campo, para
      // quem quer a referência estável que não muda se o arquivo for renomeado.
      { chave: 'path', inline: true, tipo: 'texto' },
      { chave: 'fileId', rotulo: 'id', tipo: 'texto' },
      // Uma pasta inteira em vez de um arquivo: é assim que um comando monta
      // o próprio carrossel.
      { chave: 'folder', rotulo: 'pasta', tipo: 'texto' },
      { chave: 'delivery', rotulo: 'entrega', tipo: 'palavra', palavras: { carrossel: 'carrossel', album: 'álbum', separate: 'separado' } },
      { chave: 'caption', rotulo: 'legenda', tipo: 'texto' },
      // MÍDIA DE VISUALIZAÇÃO ÚNICA (imagem, vídeo ou áudio).
      //
      // Não confundir com o embrulho `viewOnceMessageV2` de `carrossel.js`:
      // lá ele é truque de transporte para o WhatsApp renderizar botões
      // interativos; aqui é o pedido real de mídia efêmera que expira após
      // visualizada.
      //
      // LIMITE HONESTO: é um pedido ao aplicativo de quem recebe, não uma
      // garantia absoluta. Aplicativos modificados salvam a mídia de qualquer
      // jeito.
      { chave: 'viewOnce', rotulo: 'visualização única', tipo: 'booleano' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' }
    ]
  },
  {
    palavra: 'guarda no acervo',
    tipo: 'action.acervo.save',
    campos: [
      { chave: 'folder', rotulo: 'pasta', tipo: 'texto' },
      { chave: 'name', rotulo: 'nome', tipo: 'texto' },
      { chave: 'description', rotulo: 'descrição', tipo: 'texto' },
      { chave: 'okText', rotulo: 'confirma', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  // APAGAR UM ARQUIVO DO ACERVO.
  //
  // Fecha o ciclo de vida junto de "guarda no acervo": antes, um arquivo só
  // podia ser apagado manualmente pelo painel web. Aceita caminho ou id —
  // caminho é o natural que uma pessoa escreve, e id é a referência estável.
  //
  // Não há remoção silenciosa: se o arquivo não existir, o comando avisa via
  // `notFoundText` (se configurado) e encerra com erro, pois silêncio num
  // arquivo que não foi apagado é o pior modo de falha.
  {
    palavra: 'apaga do acervo',
    tipo: 'action.acervo.delete',
    campos: [
      { chave: 'path', inline: true, tipo: 'texto' },
      { chave: 'fileId', rotulo: 'id', tipo: 'texto' },
      { chave: 'okText', rotulo: 'confirma', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  // CRIAR UM ARQUIVO DE TEXTO NO ACERVO A PARTIR DE VALORES CONHECIDOS.
  //
  // Permite montar listas, recibos ou relatórios a partir de variáveis de
  // conversa e gravá-los no acervo. Arquivos de texto têm tratamento especial:
  // no acervo têm `kind: 'text'` e, ao serem enviados com `envia arquivo`, são
  // entregues como MENSAGEM de texto normal no WhatsApp, não como anexo.
  {
    palavra: 'cria texto no acervo',
    tipo: 'action.acervo.createText',
    campos: [
      { chave: 'path', inline: true, tipo: 'texto' },
      { chave: 'text', rotulo: 'conteúdo', tipo: 'texto' },
      { chave: 'name', rotulo: 'nome', tipo: 'texto' },
      { chave: 'folder', rotulo: 'pasta', tipo: 'texto' },
      { chave: 'description', rotulo: 'descrição', tipo: 'texto' },
      { chave: 'okText', rotulo: 'confirma', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  // SOBRESCREVER UM ARQUIVO EXISTENTE MANTENDO O ID.
  //
  // O id é o ponto central: outros comandos referenciam o arquivo por ele, e
  // recriar geraria um id novo, quebrando essas referências em silêncio.
  // Aceita texto novo (para notas/arquivos de texto) ou nova mídia recebida
  // na mensagem (para atualizar fotos ou PDFs de catálogo).
  {
    palavra: 'sobrescreve no acervo',
    tipo: 'action.acervo.rewrite',
    campos: [
      { chave: 'path', inline: true, tipo: 'texto' },
      { chave: 'fileId', rotulo: 'id', tipo: 'texto' },
      { chave: 'text', rotulo: 'conteúdo', tipo: 'texto' },
      { chave: 'createIfMissing', rotulo: 'cria se faltar', tipo: 'booleano' },
      { chave: 'okText', rotulo: 'confirma', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  {
    palavra: 'edita no acervo',
    tipo: 'action.acervo.edit',
    campos: [
      { chave: 'path', inline: true, tipo: 'texto' },
      { chave: 'mode', rotulo: 'modo', tipo: 'palavra', palavras: { jsonAdd: 'adicionando item', jsonRemove: 'tirando item', appendLine: 'acrescentando linha' } },
      { chave: 'value', rotulo: 'valor', tipo: 'texto' },
      { chave: 'asNumber', rotulo: 'como número', tipo: 'booleano' },
      { chave: 'okText', rotulo: 'confirma', tipo: 'texto' },
      { chave: 'unchangedText', rotulo: 'sem mudança', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' },
      { chave: 'errorText', rotulo: 'erro', tipo: 'texto' }
    ]
  },
  // Mostrar o que de fato chegou na mensagem: id, quem mandou, o que ela
  // responde, e o toque no botão por inteiro. Não tem campo nenhum — o que ele
  // mostra é o evento, e o evento não se configura.
  {
    palavra: 'mostra metadados',
    tipo: 'action.whatsapp.metadata',
    campos: []
  },
  // Mandar uma PÁGINA: uma mensagem com um botão que abre um endereço.
  //
  // Não existe HTML rodando dentro de uma mensagem do WhatsApp — o que existe
  // é um botão com uma URL, e o aplicativo abre aquela página numa janela
  // dele. Esta ação é isso, e nada além disso: o site continua sendo um site,
  // hospedado onde você quiser.
  //
  // O botão NÃO VOLTA para o bot. Quem toca abre a página e pronto; se o
  // comando precisa saber que a pessoa escolheu algo, isso tem de vir da
  // própria página falando com o serviço dela.
  {
    palavra: 'abre página',
    tipo: 'action.whatsapp.webview',
    campos: [
      { chave: 'text', inline: true, tipo: 'texto' },
      { chave: 'url', rotulo: 'endereço', tipo: 'texto' },
      { chave: 'buttonLabel', rotulo: 'botão', tipo: 'texto' },
      { chave: 'footer', rotulo: 'rodapé', tipo: 'texto' },
      // Dentro do WhatsApp é o padrão, porque é o que se espera de um botão
      // numa conversa. Desligado, vai para o navegador do aparelho.
      { chave: 'inApp', rotulo: 'dentro do WhatsApp', tipo: 'booleano' },
      // DUAS FORMAS, nenhuma documentada e nenhuma "a certa". Quando um
      // aparelho não desenha uma, troca-se a palavra e testa de novo — o
      // mesmo motivo das formas de carrossel.
      { chave: 'forma', rotulo: 'forma', tipo: 'palavra', palavras: { link: 'link', janela: 'janela', 'diagnóstico': 'diagnóstico' } }
    ]
  },
  {
    palavra: 'responde com botões',
    tipo: 'action.whatsapp.buttons',
    campos: [
      { chave: 'text', inline: true, tipo: 'texto' },
      { chave: 'footer', rotulo: 'rodapé', tipo: 'texto' },
      { chave: 'fallbackText', rotulo: 'senão', tipo: 'texto' }
    ]
  },
  {
    palavra: 'mostra carrossel',
    tipo: 'action.whatsapp.carousel',
    campos: [
      { chave: 'text', inline: true, tipo: 'texto' },
      { chave: 'folder', rotulo: 'pasta', tipo: 'texto' },
      { chave: 'buttonText', rotulo: 'botão', tipo: 'texto' },
      { chave: 'buttonCommand', rotulo: 'comando', tipo: 'texto' },
      { chave: 'footer', rotulo: 'rodapé', tipo: 'texto' },
      { chave: 'estilo', rotulo: 'estilo', tipo: 'palavra', palavras: { completo: 'completo', simples: 'simples', semEmbrulho: 'semEmbrulho', bizNoStanza: 'bizNoStanza', fluxoNoTopo: 'fluxoNoTopo', diagnóstico: 'diagnóstico', botoes: 'botoes', menu: 'menu' } },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' },
      { chave: 'fallbackText', rotulo: 'senão', tipo: 'texto' }
    ]
  },
  {
    palavra: 'envia pacote',
    tipo: 'action.whatsapp.stickerPack',
    campos: [
      { chave: 'name', inline: true, tipo: 'texto' },
      { chave: 'folder', rotulo: 'pasta', tipo: 'texto' },
      { chave: 'author', rotulo: 'autor', tipo: 'texto' },
      { chave: 'forma', rotulo: 'forma', tipo: 'palavra', palavras: { pacote: 'pacote', arquivo: 'arquivo', 'diagnóstico': 'diagnóstico' } },
      { chave: 'caption', rotulo: 'legenda', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' },
      { chave: 'fallbackText', rotulo: 'senão', tipo: 'texto' }
    ]
  },
  {
    palavra: 'apaga mensagem',
    tipo: 'action.whatsapp.delete',
    campos: []
  },
  {
    palavra: 'reage',
    tipo: 'action.whatsapp.react',
    campos: [
      { chave: 'emoji', inline: true, rotulo: 'emoji', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' }
    ]
  },
  {
    palavra: 'pega a foto de perfil',
    tipo: 'action.whatsapp.profilePicture',
    campos: [
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } },
      { chave: 'caption', rotulo: 'legenda', tipo: 'texto' },
      { chave: 'noPhotoText', rotulo: 'sem foto', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' }
    ]
  },
  {
    palavra: 'remove do grupo',
    tipo: 'action.group.remove',
    campos: [
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } },
      { chave: 'neverRemoveOwner', rotulo: 'nunca o dono', tipo: 'booleano' },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' },
      { chave: 'ownerText', rotulo: 'dono protegido', tipo: 'texto' }
    ]
  },
  // AS AÇÕES DE ADMINISTRAÇÃO DO GRUPO.
  //
  // Elas nascem juntas por uma razão que o porteiro já mostrava: `ACOES_DE_GRUPO`
  // deixa uma automação OBSERVAR `promoveu` e `rebaixou` desde que o porteiro
  // existe, e não havia como executar nenhum dos dois. O motor sabia ler o
  // evento e não sabia escrevê-lo.
  //
  // Todas dependem de o bot ser ADMIN do grupo, e isso NÃO é conferido aqui: o
  // compilador não sabe quem é admin de onde, e fingir que sabe seria recusar
  // automação correta. Quem recusa é o WhatsApp, e o executor traduz a recusa
  // em mensagem legível.
  // Listas nomeadas de pessoas (listas.js). Edição no motor, sem comando de
  // gateway; a pergunta "está na lista?" é a condição comum
  // `se evento sender.lists.<nome> == true`.
  {
    palavra: 'põe na lista',
    tipo: 'action.list.add',
    campos: [
      { chave: 'list', rotulo: 'qual', tipo: 'palavra' },
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' },
      { chave: 'confirmText', rotulo: 'confirma', tipo: 'texto' }
    ]
  },
  {
    palavra: 'tira da lista',
    tipo: 'action.list.remove',
    campos: [
      { chave: 'list', rotulo: 'qual', tipo: 'palavra' },
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' },
      { chave: 'confirmText', rotulo: 'confirma', tipo: 'texto' }
    ]
  },
  {
    palavra: 'mostra a lista',
    tipo: 'action.list.show',
    campos: [
      { chave: 'list', rotulo: 'qual', tipo: 'palavra' },
      { chave: 'title', rotulo: 'título', tipo: 'texto' },
      { chave: 'emptyText', rotulo: 'vazia', tipo: 'texto' },
      { chave: 'limit', rotulo: 'até', tipo: 'numero' }
    ]
  },
  // Registro de usos (registroDeUsos.js), para limite de uso: `conta usos` põe
  // o número numa variável local, o `se evento local.<nome> >= 3` comum decide,
  // e `anota uso` grava o uso de agora.
  {
    palavra: 'anota uso',
    tipo: 'action.usage.record',
    campos: [
      { chave: 'rule', rotulo: 'regra', tipo: 'palavra' },
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } }
    ]
  },
  {
    palavra: 'conta usos',
    tipo: 'action.usage.count',
    campos: [
      { chave: 'rule', rotulo: 'regra', tipo: 'palavra' },
      { chave: 'window', rotulo: 'janela', tipo: 'palavra' },
      { chave: 'key', rotulo: 'em', tipo: 'palavra' },
      { chave: 'who', rotulo: 'de quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado', everyone: 'todos' } },
      { chave: 'where', rotulo: 'onde', tipo: 'palavra', palavras: { chat: 'nesta conversa', anywhere: 'em qualquer conversa' } }
    ]
  },
  {
    palavra: 'limpa usos',
    tipo: 'action.usage.clear',
    campos: [
      { chave: 'rule', rotulo: 'regra', tipo: 'palavra' },
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { target: 'quem foi marcado', sender: 'quem enviou', everyone: 'todos' } },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' },
      { chave: 'confirmText', rotulo: 'confirma', tipo: 'texto' }
    ]
  },
  {
    palavra: 'promove no grupo',
    tipo: 'action.group.promote',
    campos: [
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' }
    ]
  },
  {
    palavra: 'rebaixa no grupo',
    tipo: 'action.group.demote',
    campos: [
      { chave: 'who', rotulo: 'quem', tipo: 'palavra', palavras: { sender: 'quem enviou', target: 'quem foi marcado' } },
      { chave: 'neverRemoveOwner', rotulo: 'nunca o dono', tipo: 'booleano' },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' },
      { chave: 'ownerText', rotulo: 'dono protegido', tipo: 'texto' }
    ]
  },
  {
    palavra: 'sorteia',
    tipo: 'action.variable.random',
    forma: 'variavel',
    campos: [
      { chave: 'scope', tipo: 'palavra' },
      { chave: 'categoryKey', tipo: 'palavra' },
      { chave: 'key', tipo: 'palavra' },
      { chave: 'minimo', rotulo: 'de', tipo: 'numero' },
      { chave: 'maximo', rotulo: 'até', tipo: 'numero' },
      { chave: 'entre', rotulo: 'entre', tipo: 'texto' }
    ]
  },
  {
    palavra: 'monta o ranking',
    tipo: 'action.variable.rank',
    campos: [
      { chave: 'scope', rotulo: 'de quem', tipo: 'palavra', palavras: { group_member: 'dos membros deste grupo', contact: 'das pessoas' } },
      { chave: 'key', rotulo: 'contando', tipo: 'palavra' },
      { chave: 'limit', rotulo: 'quantos mostrar', tipo: 'numero' },
      { chave: 'headerText', rotulo: 'título', tipo: 'texto' },
      { chave: 'lineFormat', rotulo: 'cada linha', tipo: 'texto' },
      { chave: 'emptyText', rotulo: 'sem ninguém', tipo: 'texto' }
    ]
  },
  {
    palavra: 'monta a lista de comandos',
    tipo: 'action.variable.commandList',
    campos: [
      { chave: 'into', rotulo: 'guarda em', tipo: 'palavra' },
      { chave: 'order', rotulo: 'ordem das famílias', tipo: 'texto' },
      { chave: 'onlyListed', rotulo: 'só as da ordem', tipo: 'booleano' },
      { chave: 'exclude', rotulo: 'sem as famílias', tipo: 'texto' },
      { chave: 'titleFormat', rotulo: 'título', tipo: 'texto' },
      { chave: 'lineFormat', rotulo: 'cada linha', tipo: 'texto' },
      { chave: 'separator', rotulo: 'entre as famílias', tipo: 'texto' },
      { chave: 'onlyAvailable', rotulo: 'só o que a pessoa pode usar', tipo: 'booleano' },
      { chave: 'emptyText', rotulo: 'sem comandos', tipo: 'texto' }
    ]
  },
  {
    palavra: 'fixa a mensagem',
    tipo: 'action.whatsapp.pin',
    campos: [
      { chave: 'action', rotulo: 'o que fazer', tipo: 'palavra', palavras: { pin: 'fixar', unpin: 'soltar' } },
      { chave: 'durationSecs', rotulo: 'por quanto tempo', tipo: 'numero' },
      { chave: 'notFoundText', rotulo: 'sem mensagem', tipo: 'texto' }
    ]
  },
  {
    palavra: 'mostra o resultado da enquete',
    tipo: 'action.whatsapp.pollResults',
    campos: [
      { chave: 'headerText', rotulo: 'título', tipo: 'texto' },
      { chave: 'lineFormat', rotulo: 'cada linha', tipo: 'texto' },
      { chave: 'emptyText', rotulo: 'sem votos', tipo: 'texto' }
    ]
  },
  {
    palavra: 'abre uma enquete',
    tipo: 'action.whatsapp.poll',
    campos: [
      { chave: 'question', rotulo: 'pergunta', tipo: 'texto' },
      { chave: 'options', rotulo: 'opções', tipo: 'texto' },
      { chave: 'selectableCount', rotulo: 'quantas dá para marcar', tipo: 'numero' }
    ]
  },
  {
    palavra: 'lê do acervo',
    tipo: 'action.acervo.read',
    campos: [
      { chave: 'path', rotulo: 'arquivo', tipo: 'texto' },
      { chave: 'content', rotulo: 'com o conteúdo', tipo: 'booleano' },
      { chave: 'notFoundText', rotulo: 'sem arquivo', tipo: 'texto' }
    ]
  },
  {
    palavra: 'fala com os membros',
    tipo: 'action.group.members',
    campos: [
      { chave: 'mode', rotulo: 'modo', tipo: 'palavra', palavras: { mention: 'marcando todos', list: 'listando todos', pick: 'sorteando um' } },
      { chave: 'text', rotulo: 'texto', tipo: 'texto' },
      { chave: 'onlyAdmins', rotulo: 'só os administradores', tipo: 'booleano' },
      { chave: 'notFoundText', rotulo: 'sem membros', tipo: 'texto' }
    ]
  },
  {
    palavra: 'adiciona no grupo',
    tipo: 'action.group.add',
    campos: [
      { chave: 'phone', rotulo: 'número', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem alvo', tipo: 'texto' }
    ]
  },
  {
    palavra: 'muda o nome do grupo',
    tipo: 'action.group.setSubject',
    campos: [
      { chave: 'subject', rotulo: 'nome', tipo: 'texto' },
      { chave: 'notFoundText', rotulo: 'sem nome', tipo: 'texto' }
    ]
  },
  {
    palavra: 'muda a descrição do grupo',
    tipo: 'action.group.setDescription',
    campos: [
      { chave: 'description', rotulo: 'descrição', tipo: 'texto' }
    ]
  },
  {
    palavra: 'fecha o grupo',
    tipo: 'action.group.setAnnounce',
    campos: [
      { chave: 'close', rotulo: 'fechar', tipo: 'booleano' }
    ]
  },
  {
    palavra: 'mostra o link do grupo',
    tipo: 'action.group.inviteCode',
    campos: [
      { chave: 'text', rotulo: 'mensagem', tipo: 'texto' },
      { chave: 'renova', rotulo: 'renova', tipo: 'booleano' }
    ]
  },
  {
    palavra: 'mostra menu',
    tipo: 'action.menu.render',
    campos: [
      { chave: 'numbered', rotulo: 'numeração', tipo: 'booleano' },
      { chave: 'format', rotulo: 'formato', tipo: 'palavra', palavras: { text: 'texto', interactive: 'com botões' } },
      { chave: 'header', rotulo: 'cabeçalho', tipo: 'texto' },
      { chave: 'footer', rotulo: 'rodapé', tipo: 'texto' },
      { chave: 'emptyText', rotulo: 'vazio', tipo: 'texto' },
      { chave: 'buttonTitle', rotulo: 'botão', tipo: 'texto' }
    ]
  },
  {
    palavra: 'configura menu',
    tipo: 'action.menu.config',
    campos: [
      { chave: 'field', rotulo: 'campo', tipo: 'palavra', palavras: { header: 'cabeçalho', footer: 'rodapé', emptyText: 'texto de vazio', buttonTitle: 'título do botão', format: 'formato', numbered: 'numeração', families: 'famílias', onlyAvailable: 'só o disponível', mode: 'modo', staticText: 'texto fixo', channel: 'canal', photo: 'foto', reset: 'volta ao padrão' } },
      // Sem esta linha vale a conversa onde o comando foi usado — o que todo
      // documento guardado antes dela já fazia.
      // `outra conversa`: o número ou id vem logo depois do comando, antes do
      // valor — é o "um grupo / um contato específico" da antiga aba Menu.
      { chave: 'target', rotulo: 'onde vale', tipo: 'palavra', palavras: { chat: 'nesta conversa', group_default: 'todos os grupos', direct_default: 'todo o privado', other: 'outra conversa' } },
      { chave: 'usageText', rotulo: 'como usar', tipo: 'texto' },
      { chave: 'confirmText', rotulo: 'confirma', tipo: 'texto' }
    ]
  },
  // `define` e `soma` têm forma própria no texto (`define chat chave = valor`),
  // porque escrever `define` com quatro linhas indentadas seria pior de ler que
  // a linha única que essas duas pedem.
  {
    palavra: 'calcula',
    tipo: 'action.variable.calculate',
    forma: 'variavel',
    campos: [
      { chave: 'scope', tipo: 'palavra', ajuda: 'Onde guardar o resultado. local vale só durante a execução e não grava atributo: não persiste para a próxima mensagem.' },
      { chave: 'categoryKey', tipo: 'palavra' },
      { chave: 'key', tipo: 'palavra' },
      { chave: 'left', tipo: 'operando' },
      { chave: 'operator', tipo: 'palavra' },
      { chave: 'right', tipo: 'operando' }
    ]
  },
  {
    palavra: 'define',
    tipo: 'action.variable.set',
    forma: 'variavel',
    campos: [
      { chave: 'scope', tipo: 'palavra' },
      { chave: 'categoryKey', tipo: 'palavra' },
      { chave: 'key', tipo: 'palavra' },
      { chave: 'value', tipo: 'texto' }
    ]
  },
  {
    palavra: 'soma',
    tipo: 'action.variable.increment',
    forma: 'variavel',
    campos: [
      { chave: 'scope', tipo: 'palavra' },
      { chave: 'categoryKey', tipo: 'palavra' },
      { chave: 'key', tipo: 'palavra' },
      { chave: 'by', tipo: 'numero' }
    ]
  }
])

// Uma operação por ação: a ordem fica no fluxo, sem precedência escondida
// numa string. Os símbolos são sintaxe do compilador, nunca do interpolador.
export const OPERACOES_ARITMETICAS = Object.freeze({ add: '+', subtract: '-', multiply: '*', divide: '/' })

// São formas de organizar o mesmo grafo, não ações novas para o motor.
export const BLOCOS_DE_CONDICAO = Object.freeze({ se: 'se', senao: 'senão', senaoSe: 'senão se' })
export const PROFUNDIDADE_CONDICOES_PADRAO = 32

// --- operadores da condição ----------------------------------------------
// Os códigos aqui são os do DOCUMENTO, e o nome tem que bater exatamente com
// o que o schema aceita e o motor executa. `ne` não batia: o schema e o
// runtime falam `neq`, então `!=` compilava para um operador que não existe e
// a automação era RECUSADA na publicação. Ninguém tinha esbarrado porque
// nenhum template do catálogo usava "diferente de".
export const OPERADORES = Object.freeze({
  eq: '==',
  neq: '!=',
  lt: '<',
  lte: '<=',
  gt: '>',
  gte: '>=',
  contains: 'contém',
  not_contains: 'não contém',
  // COMEÇA COM, e por que ele é OPERADOR e não ação.
  //
  // A sugestão que chegou do painel foi uma ação `texto.começa_com` gravando
  // o resultado numa variável. Uma segunda cabeça discordou, e tem razão:
  // comparar texto não deveria produzir efeito colateral só para caber no
  // modelo de ações. Aqui é o que é — uma comparação a mais, ao lado de
  // `contém`.
  //
  // O que ele conserta: o porteiro anti-fake conferia o código do país com
  // `contém`, que acha "55" em QUALQUER posição — um número estrangeiro com
  // 55 no meio passava como brasileiro. Prefixo é a pergunta certa, e agora
  // ela existe.
  starts_with: 'começa com',
  not_starts_with: 'não começa com'
})

// --- destinos -------------------------------------------------------------
export const DESTINOS = Object.freeze({
  everywhere: 'em qualquer lugar',
  all_contacts: 'todos os contatos',
  all_groups: 'todos os grupos',
  contact: 'contato',
  group: 'grupo',
  tagged: 'marcadas com',
  listed: 'da lista'
})

// --- a URGÊNCIA da automação ---------------------------------------------
//
// NÃO é o peso. Isto é a pergunta "se este trabalho esperar, o que se perde?",
// e ela tem três respostas possíveis que não se misturam:
//
//   - PERECIBILIDADE decide a urgência, e é só ela que mora aqui. Apagar uma
//     visualização única ou um link proibido é o caso-guia: se esperar, o grupo
//     inteiro já viu, e nenhuma repetição depois desfaz isso.
//   - CUSTO decide admissão e reserva, e mora no orçamento de bytes. Um vídeo
//     de 60 MB ocupa mais orçamento que uma foto de 100 KB — e isso não o faz
//     mais urgente.
//   - ESPERA decide justiça, e mora no envelhecimento da fila: o de baixa
//     prioridade sai depois, mas sai.
//
// Multiplicar peso por perecibilidade, que foi a primeira ideia, se inverte: o
// caro subiria de prioridade POR ser caro, e arquivo grande furaria a fila só
// por ser grande. Baixar um vídeo é caro e REPETÍVEL — pode esperar a noite
// inteira. São dimensões diferentes, e separadas elas se comportam.
//
// Padrão sensato sim, teto no código não: quem escreve a automação declara, e
// quem não declara fica em "normal".
export const PRIORIDADES = Object.freeze({
  low: 'baixa',
  normal: 'normal',
  high: 'alta',
  very_high: 'muito alta'
})

// O que fazer quando NÃO HÁ VAGA — a fila cheia recusando antes de começar.
//
// Só duas formas existem hoje, e a terceira foi recusada de propósito. Ver o
// comentário do campo `sem vaga` em CAMPOS_DO_CABECALHO para o motivo.
// A MESMA URGÊNCIA EM NÚMERO, para quem prefere escrever `prioridade: 3`.
// São os níveis da fila (src/engine/fila.js); um teste confere que batem.
export const PRIORIDADE_EM_NUMERO = Object.freeze({ low: 0, normal: 1, high: 2, very_high: 3 })

// QUANTO TEMPO O ENVIO SEGURA A VAGA, que é outra pergunta: um `/ping` e um
// `/dow` podem ser igualmente "normal", mas o upload do `/dow` ocupa o socket
// por minutos. Rápido pode usar a vaga preferencial; lento só a usa quando
// nenhum rápido espera. Sem a linha, o gateway deduz pelo tipo do comando.
export const RAPIDEZES = Object.freeze({ fast: 'rápido', slow: 'lento' })
export const RAPIDEZ_EM_NUMERO = Object.freeze({ fast: 1, slow: 0 })

export const RECUSAS_SEM_VAGA = Object.freeze({
  discard: 'descarta'
})

// --- modos de casamento do comando ---------------------------------------
export const CASAMENTOS = Object.freeze({
  exact: 'exato',
  exact_or_args: 'exato ou com argumentos',
  prefix: 'começa com',
  keyword: 'palavra solta'
})

// Quem pode acionar. Renomeado de `de:` para `quem:` — a pergunta que a pessoa
// faz é "quem pode usar isso?", não "de onde vem".
export const ORIGENS = Object.freeze({ external: 'só externos', any: 'qualquer um' })

// `prefixo:` de um comando. O padrão não vira campo no documento.
export const PREFIXOS = Object.freeze({ padrao: 'o da conversa', both: 'o da conversa ou como escrito' })

// O QUE a automação precisa receber, e ONDE procurar.
//
// Isto substitui escrever `"{{quoted.link}} {{message.link}}"` numa entrada de
// ação. Aquela string esconde um algoritmo — interpola os dois marcadores,
// APAGA o que não resolveu, e pega o primeiro link que sobrou — e o dono leu
// exatamente como ela é: "isso é muito abstrato... ele vai procurar um link na
// mensagem, como?".
//
// Declarado, o motor resolve antes de rodar o fluxo, responde quando falta, e a
// ação só escreve `url: o link`.
export const EXIGENCIAS = Object.freeze({
  link: 'um link',
  media: 'uma mídia'
})

// Onde procurar, e a ordem importa: "na citada ou na mensagem" procura primeiro
// na mensagem marcada. É o que faz um comando aceitar as duas formas — responder
// um arquivo OU mandar junto com o comando.
export const ONDE_PROCURAR = Object.freeze({
  message: 'na mensagem',
  quoted: 'na citada'
})

// As quatro CLASSES de automação, e a diferença não é detalhe de gatilho.
//
// Um comando é acordado por alguém digitar. Um vigia fica ligado o tempo todo,
// olhando a conversa — é o download automático, e é o "responder bom dia" que o
// dono descreveu. Um porteiro vigia a porta do grupo — entradas, saídas,
// promoções e rebaixamentos. Ele não tem mensagem para olhar. Um agendado é
// acordado pelo RELÓGIO — "daqui 30 min", "23/08/2030 às 14:30", "todo dia às
// 8h" — e também não tem mensagem, nem remetente: só o destino que o cabeçalho
// declarou.
//
// A primeira coisa que se lê agora é o que a automação É.
export const CLASSES = Object.freeze({
  'trigger.command': 'comando',
  'trigger.message': 'vigia',
  'trigger.group': 'porteiro',
  'trigger.schedule': 'agendado'
})

// As classes que um relógio NÃO acorda: tudo menos o agendado. Campos que falam de
// quem recebeu ou digitou algo (exceção do "onde", "só dono") valem só nelas.
const SEM_RELOGIO = Object.freeze(['comando', 'vigia', 'porteiro'])

// As 5 ações de grupo que o porteiro compreende.
//
// A biblioteca Zapo tipa 38 ações de grupo, mas apenas cinco são espécies de
// evento com utilidade prática para automação da porta. Mapeamos apenas estas
// cinco em português e descartamos as demais.
export const ACOES_DE_GRUPO = Object.freeze({
  add: 'entrou',
  remove: 'saiu',
  promote: 'promoveu',
  demote: 'rebaixou',
  subject: 'mudou o nome'
})

export const TIPOS_DE_MENSAGEM = Object.freeze({
  text: 'texto',
  audio: 'áudio',
  image: 'foto',
  video: 'vídeo',
  document: 'documento',
  view_once: 'visualização única',
  sticker: 'figurinha'
})

// Inverte um mapa palavra->código para ler o texto de volta.
export function inverter (mapa) {
  return Object.fromEntries(Object.entries(mapa).map(([k, v]) => [v, k]))
}

export function acaoPorTipo (tipo) {
  return ACOES.find((a) => a.tipo === tipo) || null
}

// A palavra mais longa primeiro: "responde rico" tem que ganhar de "responde",
// senão o texto vira a ação errada sem erro nenhum.
export function acaoPorPalavra (linha) {
  const candidatas = [...ACOES].sort((a, b) => b.palavra.length - a.palavra.length)
  return candidatas.find((a) => linha === a.palavra || linha.startsWith(`${a.palavra} `)) || null
}

// --- tipos de configuração ------------------------------------------------
//
// O que quem ESCREVE o comando declara para quem vai USÁ-LO configurar pelo
// painel, sem abrir arquivo nenhum. Os quatro tipos são o pedido do dono:
// digitar livremente, escolher da lista, número, e liga/desliga.
//
// `string` e `number` são os nomes que os templates já usam no JSON — a
// linguagem só dá a eles nome em português. `enum` e `booleano` são novos.
export const TIPOS_DE_CONFIG = Object.freeze({
  string: 'texto',
  number: 'número',
  enum: 'opção',
  boolean: 'liga/desliga'
})

// --- níveis de aviso ------------------------------------------------------
export const NIVEIS_DE_AVISO = Object.freeze({
  info: 'nota',
  requirement: 'exige',
  compatibility: 'compatibilidade',
  unofficial: 'não oficial'
})

// --- tipos de valor de variável declarada --------------------------------
export const TIPOS_DE_VALOR = Object.freeze({
  text: 'texto',
  number: 'número',
  boolean: 'sim/não'
})

// --- o CABEÇALHO da automação --------------------------------------------
//
// Por que esta tabela existe: as ações sempre tiveram tabela (ACOES, acima),
// mas o cabeçalho era um `switch (chave)` escrito à mão em compilar.js, e os
// blocos de template outro laço de `if`. Ou seja: a abertura e o fechamento do
// arquivo — justo as duas partes fixas, as que uma pessoa escreve PRIMEIRO e
// POR ÚLTIMO — eram as únicas sem tabela. Sem elas não há como listar os
// campos num painel, colorir a palavra no editor, nem gerar referência: cada
// uma dessas três coisas viraria uma cópia do vocabulário, e cópia do
// vocabulário é exatamente o que o cabeçalho deste arquivo conta que já deu
// errado uma vez.
//
// ESTA TABELA SÓ DECLARA. O `switch` continua sendo quem lê, porque cada caso
// tem conferência própria e mensagem de erro escrita para aquele caso — trocar
// isso por despacho genérico pioraria o erro e arriscaria a ida e volta sobre
// os 42 templates do catálogo. Um teste cruza as duas listas nos dois sentidos,
// então elas não têm como divergir em silêncio.
//
// `doc` é a chave do DOCUMENTO, e serve para juntar com a prosa que já existe
// no glossário do painel. Onde há `doc` não se escreve `ajuda` aqui: a
// explicação mora num lugar só. `ajuda` aparece apenas nos campos que nunca
// tiveram descrição em lugar nenhum.
export const CAMPOS_DO_CABECALHO = Object.freeze([
  {
    chave: 'tipo',
    vale: 'ambos',
    obrigatorio: true,
    palavras: CLASSES,
    ajuda: 'O que a automação É, e é a primeira coisa a escrever: um comando acorda quando alguém digita; um vigia fica ligado olhando a conversa; um porteiro monitora a porta do grupo (entradas, saídas, moderações); um agendado acorda pelo relógio (daqui 30 min, uma data e hora, todo dia às 8h).'
  },
  {
    chave: 'dispara com',
    vale: ['comando', 'vigia'],
    obrigatorio: 'comando',
    doc: 'command',
    ajuda: 'Num comando, a palavra digitada. Num vigia, a frase "qualquer mensagem" — o que ele observa se diz nas linhas seguintes.'
  },
  { chave: 'casa', vale: 'comando', palavras: CASAMENTOS, doc: 'match' },
  {
    chave: 'prefixo',
    vale: 'comando',
    palavras: PREFIXOS,
    doc: 'prefix',
    ajuda: 'A barra de "dispara com: /menu" vale o prefixo da conversa, guardado no acervo (config/prefixo.txt para o bot inteiro). "o da conversa" é o padrão. "o da conversa ou como escrito" responde também a "/menu" — use no comando que troca o prefixo, para nunca ficar trancado fora.'
  },
  {
    chave: 'ativa o grupo',
    vale: 'comando',
    doc: 'activatesGroup',
    ajuda: 'Só vale em comando "só dono". Usar um comando desses num grupo onde o bot está desligado liga o bot ali ("sim", o padrão). Com "não", o comando responde e o grupo continua como estava — para comando de consulta, como o que mostra o conteúdo de uma mensagem.'
  },
  { chave: 'quem', vale: ['comando', 'vigia'], palavras: ORIGENS, doc: 'allowFrom' },
  {
    chave: 'acesso',
    vale: ['comando', 'vigia'],
    // Sem `doc`: a linha escreve um de três campos (requireOwner, requireAdmin,
    // requireList), e emprestar a prosa de um só fazia a ajuda dizer "só
    // administradores" para quem escreveu "acesso: dono".
    ajuda: 'Quem pode usar, além do "quem" acima: "todos" (padrão, sem trava), "dono", "admins" (administradores do grupo) ou "lista autorizados" (quem foi posto nessa lista com "põe na lista"). O dono sempre passa. Quem não pode é ignorado, sem resposta; lista vazia não libera ninguém.'
  },
  { chave: 'argumentos', vale: 'comando', doc: 'args' },
  { chave: 'palavras', vale: 'vigia', doc: 'keywords' },
  {
    chave: 'quando for',
    vale: ['vigia', 'porteiro'],
    palavras: { ...TIPOS_DE_MENSAGEM, ...ACOES_DE_GRUPO },
    // `doc` por CLASSE: a mesma linha do cabeçalho vira campos diferentes no documento.
    // Num vigia, `quando for` escreve `messageKinds`; num porteiro, `actions`. Com uma
    // chave só, a ajuda do porteiro saía sem tipo, sem valores e sem a descrição do
    // schema, e a prosa dele ("Ações observadas") só chegava por acaso, pelo laço de
    // reserva de `prosaDoCampoDeGatilho`.
    doc: { vigia: 'messageKinds', porteiro: 'actions' },
    ajuda: 'Num vigia, os tipos de mensagem observados (texto, foto...). Num porteiro, as ações observadas no grupo (entrou, saiu, promoveu, rebaixou, mudou o nome).'
  },
  {
    chave: 'agenda',
    vale: 'agendado',
    obrigatorio: true,
    doc: 'schedule',
    ajuda: 'Quando acordar. Uma vez: "daqui 30 minutos" (a contagem começa quando a automação entra no ar) ou "23/08/2030 às 14:30" (data e hora no fuso abaixo). Repetindo: "todo dia às 08:00", "toda segunda e quarta às 09:00", "todo dia 15 às 10:00", "a cada 2 horas".'
  },
  {
    chave: 'fuso',
    vale: 'agendado',
    doc: 'timezone',
    padrao: 'America/Sao_Paulo',
    ajuda: 'O fuso horário em que a data e a hora da agenda são lidas, como "America/Sao_Paulo". Sem esta linha vale America/Sao_Paulo.'
  },
  {
    chave: 'acessa',
    vale: ['comando', 'vigia'],
    palavras: TIPOS_DE_MENSAGEM,
    ajuda: 'Os tipos de mensagem que a automação chega a VER. É exigência, não preferência: o motor não avalia a automação para tipo que não esteja aqui, então quem declara só texto nunca vê a mensagem de voz — e falha calado.'
  },
  {
    chave: 'precisa de um link',
    vale: ['comando', 'vigia'],
    palavras: ONDE_PROCURAR,
    ajuda: 'Diz que a automação só roda se houver um link, e onde procurar. A ordem escrita é a ordem da procura. O motor resolve antes do fluxo começar, então a ação só escreve "o link".'
  },
  {
    chave: 'precisa de uma mídia',
    vale: ['comando', 'vigia'],
    palavras: ONDE_PROCURAR,
    ajuda: 'O mesmo para foto, vídeo, áudio ou documento: "na mensagem ou na citada" aceita as duas formas — mandar junto com o comando, ou responder um arquivo já enviado.'
  },
  {
    chave: 'sem ele',
    vale: ['comando', 'vigia'],
    depende: 'precisa de um link',
    ajuda: 'O que responder quando o link não aparece. Fica aqui, junto do que ele guarda, e não perdido entre os textos da ação.'
  },
  {
    chave: 'sem ela',
    vale: ['comando', 'vigia'],
    depende: 'precisa de uma mídia',
    ajuda: 'O que responder quando não vem mídia nenhuma. Sem isto o comando fica mudo, e quem mandou acha que o bot quebrou.'
  },
  { chave: 'id', vale: 'ambos', ajuda: 'O identificador da automação. É por ele que ela passa a existir, e ele não muda depois.' },
  { chave: 'revisão', vale: 'ambos', ajuda: 'A revisão, quando o texto vem de uma automação que já existe. Escrevendo do zero, não se põe.' },
  { chave: 'nome', vale: 'ambos', ajuda: 'O nome que aparece no painel. Para quem lê a lista de comandos daqui a um mês.' },
  {
    chave: 'menu',
    vale: ['comando', 'vigia'],
    ajuda: 'A linha que este comando ocupa no menu, no formato "rótulo — descrição". Sem esta linha o comando aparece com a própria palavra de gatilho como rótulo · Escreva "menu: não" para tirá-lo da lista — é o único jeito, porque apagar o rótulo só troca o texto da linha.'
  },
  {
    chave: 'exemplo',
    vale: ['comando', 'vigia'],
    ajuda: 'Como este comando é digitado de verdade, para o /menu mostrar logo abaixo dele, em itálico. Ex.: exemplo: /ping · Sem esta linha o menu mostra só o rótulo e a descrição.'
  },
  {
    chave: 'família',
    vale: 'todos',
    ajuda: 'A que grupo de comandos este pertence — "download", "figurinha", "compra e venda". É texto livre. O /menu agrupa os comandos por ela, e comando sem família não aparece no menu (continua respondendo). Também serve para ligar e desligar um conjunto inteiro de uma vez numa conversa, em vez de comando por comando. "família: nenhuma" deixa o comando sem família de propósito (o template não coloca a dele), e a família "oculta" agrupa sem nunca aparecer no /menu.'
  },
  { chave: 'onde', vale: 'todos', palavras: DESTINOS, repetivel: true, ajuda: 'Em que conversas esta automação vale. Pode repetir a linha. Lista vazia nunca significa "em todas". Num agendado é o DESTINO: cada linha precisa ser um grupo ou um contato, porque o relógio não tem conversa de onde herdar o lugar.' },
  { chave: 'menos', vale: SEM_RELOGIO, palavras: DESTINOS, repetivel: true, ajuda: 'A exceção do "onde": vale em todos os grupos, menos neste.' },
  {
    chave: 'pool',
    vale: 'todos',
    // A segunda frase é separada por ` · ` de propósito: `tests/cabecalho-contra-schema.test.mjs`
    // lê cada trecho entre ` · ` e, se o trecho tiver ` = `, trata o lado esquerdo como valor
    // declarado. Prosa sem ` = ` passa limpa.
    ajuda: 'Qual conjunto de números responde. Crie um na aba Automações antes, se ainda não tiver. · A lista de membros e os pesos do conjunto não escolhem quem atende: hoje o nome só precisa existir para a automação poder ser publicada.'
  },
  { chave: 'histórico', vale: ['comando', 'vigia'], ajuda: 'Se a automação enxerga mensagem antiga ou só a que está chegando agora.' },
  {
    chave: 'prioridade',
    vale: 'todos',
    palavras: PRIORIDADES,
    ajuda: 'Quando a fila está disputada, quem passa primeiro. Pergunte "se isto esperar, o que se perde?" — e não "isto é pesado?". Apagar uma visualização única ou um link proibido é "muito alta" porque, se esperar, todo mundo já viu; baixar um vídeo é "baixa" porque o endereço continua lá amanhã. Aceita também número, de 0 ("baixa") a 3 ("muito alta"). Vale para TODOS os envios desta automação. Sem esta linha, fica em "normal".'
  },
  {
    chave: 'rapidez',
    vale: 'todos',
    palavras: RAPIDEZES,
    ajuda: 'Quanto tempo cada envio desta automação segura a vaga de envio. "rápido" (ou 1) pode usar a vaga que prefere comandos rápidos; "lento" (ou 0) só entra nela quando nenhum rápido está esperando. Não é urgência: isso é a "prioridade". Sem esta linha, o sistema deduz pelo que o envio faz — download e chamada de conexão são lentos, o resto é rápido.'
  },
  {
    chave: 'sem vaga',
    vale: 'todos',
    ajuda: 'O que fazer quando a fila está cheia e recusa ANTES de começar. "descarta" fecha calado, registrando o motivo. Um texto entre aspas avisa quem mandou — uma vez só, pela mesma fila, e se nem o aviso couber isso também fica registrado. Sem esta linha, descarta.'
  }
])

// As linhas SOLTAS do cabeçalho: sem dois-pontos e sem valor, porque a
// presença da linha já é a resposta. "só dono" não tem como ser "só dono: não"
// — essa linha seria uma maneira comprida de não escrever nada.
export const MARCAS_DO_CABECALHO = Object.freeze([
  { chave: 'só dono', vale: SEM_RELOGIO, doc: 'requireOwner' },
  { chave: 'com link', vale: 'vigia', doc: 'containsLink' },
  { chave: 'só link de mídia', vale: 'vigia', doc: 'mediaLinkOnly' },
  { chave: 'também em comandos', vale: 'vigia', doc: 'alsoOnCommands' },
  { chave: 'desligada', vale: 'todos', ajuda: 'Nasce desligada: fica gravada e não responde até alguém ligar no painel.' }
])

// --- o cabeçalho do TEMPLATE ---------------------------------------------
//
// A primeira linha, `template <id> v<n>`, é o que separa um arquivo
// instalável de uma automação já publicada. A versão é load-bearing: é por ela
// que o painel sabe oferecer "este comando tem versão nova".
export const CAMPOS_DO_TEMPLATE = Object.freeze([
  { chave: 'nome', ajuda: 'O nome que aparece no catálogo.' },
  { chave: 'descrição', ajuda: 'O que o comando faz, para quem está escolhendo se instala. Vale escrever a frase inteira.' },
  { chave: 'categoria', ajuda: 'Onde ele aparece agrupado no catálogo.' },
  { chave: 'motor', ajuda: 'A versão mínima do motor. Só importa se o comando usa algo recém-criado.' },
  { chave: 'depende de', repetivel: true, ajuda: 'Outro template que precisa estar instalado antes. A instalação resolve a ordem sozinha.' },
  { chave: 'exige', repetivel: true, ajuda: 'Uma capacidade que a instalação precisa ter. Serve para o painel avisar ANTES, em vez de o comando falhar depois.' }
])

// --- os blocos do fim do arquivo -----------------------------------------
//
// `configurável` é o que torna um comando reaproveitável: quem escreve declara
// o formulário, e quem instala preenche pelo painel sem abrir arquivo nenhum.
export const BLOCOS_DE_TEMPLATE = Object.freeze([
  {
    bloco: 'configurável',
    forma: 'chave: tipo [(opções)] [= padrão]',
    palavras: TIPOS_DE_CONFIG,
    ajuda: 'Cada linha é um campo do formulário de instalação. O valor preenchido entra no comando onde estiver escrito {{params.chave}}.',
    filhos: [
      { chave: 'rótulo', ajuda: 'O nome do campo na tela. Sem ele, quem instala lê a chave crua.' },
      { chave: 'ajuda', ajuda: 'A frase embaixo do campo. É onde se explica a escolha, não o tipo.' },
      { chave: 'várias linhas', ajuda: 'Para o campo de texto que nasce com uma linha e ainda assim precisa aceitar várias.' }
    ]
  },
  {
    bloco: 'declara',
    forma: '<escopo> <chave>: <tipo de valor>',
    palavras: TIPOS_DE_VALOR,
    ajuda: 'As variáveis e contadores que o comando guarda — por conversa, por pessoa, por grupo. O escopo local não grava atributo: vale só durante a execução e não sobrevive à próxima mensagem. As linhas indentadas embaixo são a descrição.'
  },
  {
    bloco: 'avisa',
    forma: 'avisa <nível>',
    palavras: NIVEIS_DE_AVISO,
    ajuda: 'O recado que o painel mostra na hora de instalar: "exige" é o que precisa estar configurado antes, "nota" é o detalhe que evita uma surpresa.'
  }
])

// --- as palavras de dentro da condição -----------------------------------
//
// `se var member avisos >= 3` e `se evento message.args != ""`: as duas
// palavras que dizem DE ONDE sai o valor comparado. Ficam aqui, e não só
// dentro do `lerOperando`, pelo mesmo motivo de todas as outras — o editor
// precisa saber que são palavras da linguagem para acendê-las, e lista de
// palavras escrita na tela é a cópia que envelhece.
export const PALAVRAS_DE_OPERANDO = Object.freeze({
  variable: 'var',
  event: 'evento'
})

// Os escopos de uma variável declarada, do mais estreito ao mais largo. O
// compilador não os valida (quem valida é o schema do template), mas o editor
// e a referência precisam saber que existem.
// 'local' vale só durante a execução deste fluxo e não grava atributo no banco
// — o resultado não persiste para a próxima mensagem.
export const ESCOPOS_DE_VALOR = Object.freeze([
  'chat', 'sender', 'member', 'target', 'targetMember', 'category', 'global', 'local'
])
