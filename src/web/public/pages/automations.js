import { api } from '../api.js'
import { badge, button, confirmar, copyText, el, emptyState, errorState, field, formatDate, notify, setBusy, setPageHeader } from '../ui.js'
import { descreverCota } from '../logic/cotas.js'
import { criarControleParametro, rotuloTipo, valorParametro } from '../logic/parametros.js'
import { editorLcn } from './editor-lcn.js'
import { referenciaLcn } from './referencia-lcn.js'
import { analisarErroApagar, mensagemConfirmacaoApagar, statusRevisao, textoDaRevisao } from '../logic/automacoes.js'

function statusAutomation (automation) {
  if (!automation.activeRevisionId) return badge('Somente rascunho', 'neutral')
  // O motor manda `bloqueio` quando a revisão ativa usa um nó que ele não
  // executa mais. "Pausada" sugeriria que basta ligar de novo.
  if (automation.bloqueio && !automation.enabled) return badge('Desligada: recurso removido', 'danger')
  if (!automation.enabled) return badge('Pausada', 'warning')
  return badge(automation.deploymentMode === 'live' ? 'Ao vivo' : 'Sombra', automation.deploymentMode === 'live' ? 'success' : 'info')
}

// O formulário de configuração de um comando JÁ instalado.
//
// Quem escreveu o comando declarou os campos no bloco `configurável` do .lcn;
// aqui quem usa preenche, sem abrir arquivo nenhum — e pode voltar depois.
//
// O motor decide se o formulário abre. Ele se fecha quando a automação foi
// editada à mão depois de instalada, porque regerar a partir do template
// apagaria essa edição. Fechar dizendo o que divergiu é melhor que abrir e
// apagar em silêncio.
async function painelReconfiguracao (automation, { refresh }) {
  const [info, pools] = await Promise.all([
    api.automations.getReconfigure(automation.id),
    api.pools.list().catch(() => [])
  ])

  if (!info.podeReconfigurar) {
    return el('div', { className: 'notice notice-info' }, [
      el('strong', { text: 'Sem formulário para esta automação.' }),
      el('p', { text: info.motivo || 'O motor não devolveu um motivo.' }),
      info.divergencias?.length
        ? el('p', { className: 'muted compact', text: `Editado à mão: ${info.divergencias.join(', ')}. Use o editor de texto para mudar.` })
        : null
    ].filter(Boolean))
  }

  const controles = new Map()
  const campos = (info.parameters || []).map((definition) => {
    const control = criarControleParametro(definition, pools, definition.value)
    controles.set(definition.key, control)
    return field(definition.label || definition.key, control,
      [definition.help, `Tipo: ${rotuloTipo(definition)}.`].filter(Boolean).join(' '))
  })

  // Com edição à mão por baixo de um template novo, salvar a substitui. O
  // servidor só aplica com a confirmação; a caixa a produz.
  const confirmar = info.exigeConfirmacao ? el('input', { type: 'checkbox' }) : null

  const salvar = button('Salvar configuração', {
    variant: 'primary',
    onClick: async (event) => {
      const control = event.currentTarget
      if (confirmar && !confirmar.checked) {
        notify('Marque a confirmação: salvar substitui o que foi alterado à mão.', 'danger')
        return
      }
      setBusy(control, true, 'Salvando…')
      try {
        const parameters = {}
        for (const definition of info.parameters || []) {
          parameters[definition.key] = valorParametro(definition, controles.get(definition.key))
        }
        await api.automations.reconfigure(automation.id, parameters, Boolean(confirmar?.checked))
        notify('Configuração salva e republicada.')
        await refresh()
      } catch (error) {
        notify(error.message, 'danger')
        setBusy(control, false)
      }
    }
  })

  // O template mudou desde a instalação: o formulário ABRE, e o aviso diz o que
  // salvar vai fazer. Antes isto fechava o formulário acusando a pessoa de ter
  // editado à mão — e deixava os campos novos do template inalcançáveis
  // justamente para quem já tinha o comando instalado.
  const aviso = info.aviso
    ? el('div', { className: 'notice notice-warning' }, [
      el('strong', { text: 'O template mudou desde que você instalou.' }),
      el('p', { text: info.aviso })
    ])
    : null

  return el('div', { className: 'stack' }, [
    aviso,
    el('p', { className: 'muted compact', text: 'Salvar aplica os valores e republica a automação. O destino escolhido na instalação é preservado.' }),
    el('div', { className: 'form-grid' }, campos),
    confirmar ? el('label', { className: 'switch-row' }, [confirmar, el('span', { text: `Entendo que salvar substitui o que foi alterado à mão (${(info.divergencias || []).join(', ')}).` })]) : null,
    el('div', { className: 'button-row' }, [salvar])
  ].filter(Boolean))
}

// O HISTÓRICO DE REVISÕES DE UMA AUTOMAÇÃO.
//
// O motor guarda cada versão em `automation_revisions`. Aqui a tela exibe a
// lista por ordem decrescente, mostra qual revisão está ativa agora e permite
// LER o texto de qualquer revisão antiga.
//
// A ARMADILHA QUE JÁ ACONTECEU NESTE PROJETO:
// 'acoes' e 'conteudo' ficam estritamente separados. O botão "Ver o texto"
// preenche a área de conteúdo sem substituir a área de botões (`acoes`),
// evitando o bug histórico em que `caixa.replaceChildren` devorava o botão
// de editar e outros controles do cartão.
async function painelRevisoes (automation) {
  let revisoes = []
  try {
    revisoes = await api.automations.revisions(automation.id)
  } catch (erro) {
    return el('div', { className: 'notice notice-danger compact' }, [
      el('strong', { text: 'Não foi possível carregar as revisões.' }),
      el('p', { text: erro.message })
    ])
  }

  if (!Array.isArray(revisoes) || !revisoes.length) {
    return el('div', { className: 'notice notice-info compact' }, [
      el('p', { text: 'Nenhuma revisão encontrada para esta automação.' })
    ])
  }

  const itens = revisoes.map((rev) => {
    const estado = statusRevisao(rev, automation.activeRevisionId)
    const selo = badge(estado.rotulo, estado.tom)

    // OS BOTÕES FICAM NA ÁREA DE AÇÕES; O TEXTO VAI EMBAIXO NA ÁREA DE CONTEÚDO.
    const acoes = el('div', { className: 'button-row' })
    const conteudo = el('div', { className: 'stack-sm' })
    let aberto = false

    const verTexto = button('Ver o texto', {
      variant: 'quiet',
      onClick: async (evento) => {
        const controle = evento.currentTarget
        if (aberto) {
          conteudo.replaceChildren()
          aberto = false
          controle.textContent = 'Ver o texto'
          return
        }
        setBusy(controle, true, 'Lendo…')
        try {
          const dados = await api.automations.revision(automation.id, rev.revision)
          const texto = textoDaRevisao(dados)

          const avisoSomenteLeitura = el('p', {
            className: 'muted compact',
            text: 'Visualização somente leitura desta revisão. Para alterar esta automação, use o editor na versão atual.'
          })

          const blocoTexto = el('pre', {
            className: 'readonly-box compact',
            style: 'white-space: pre; overflow-x: auto; max-height: 280px;'
          }, texto)

          const copiar = button('Copiar texto', {
            variant: 'quiet',
            onClick: async (evCopiar) => {
              const c = evCopiar.currentTarget
              await copyText(texto)
              c.textContent = 'Copiado!'
              setTimeout(() => { c.textContent = 'Copiar texto' }, 1400)
            }
          })

          conteudo.replaceChildren(
            avisoSomenteLeitura,
            blocoTexto,
            el('div', { className: 'button-row' }, [copiar])
          )
          aberto = true
          controle.textContent = 'Esconder texto'
        } catch (erro) {
          conteudo.replaceChildren(el('p', { className: 'muted compact', text: `Não consegui ler esta revisão: ${erro.message}` }))
        } finally {
          setBusy(controle, false)
        }
      }
    })

    acoes.append(verTexto)

    return el('div', { className: 'list-card compact stack-sm' }, [
      el('div', { className: 'row-between compact' }, [
        el('div', {}, [
          el('strong', { text: `Revisão #${rev.revision}` }),
          el('p', { className: 'muted compact', text: `Salva em ${formatDate(rev.createdAt)}` })
        ]),
        selo
      ]),
      acoes,
      conteudo
    ])
  })

  return el('section', { className: 'card stack' }, [
    el('div', { className: 'panel-heading' }, [
      el('div', {}, [
        el('h3', { text: 'Histórico de revisões' }),
        el('p', { text: 'Versões salvas desta automação. A visualização é somente leitura.' })
      ])
    ]),
    el('div', { className: 'stack-sm' }, itens)
  ])
}

async function renderList ({ navigate, refresh }) {
  const [automations, cotas, atualizacoes, conflitos] = await Promise.all([
    api.automations.list(),
    // O contador é informação, não pré-requisito: motor antigo sem a rota
    // não pode derrubar a lista.
    api.cotas().catch(() => null),
    // Um comando instalado numa versão antiga do template continua
    // funcionando: a lista não pode quebrar por causa de um aviso.
    api.templates.updates().catch(() => []),
    api.automations.conflicts().catch(() => [])
  ])
  setPageHeader({
    eyebrow: 'Motor de regras',
    title: 'Automações',
    description: 'Crie respostas por comando, teste em modo sombra e publique quando estiver pronto.',
    actions: [button('Nova automação', { variant: 'primary', onClick: () => navigate('/automations?new=1') }), button('Atualizar', { onClick: refresh })]
  })
  const cota = descreverCota(cotas?.automacoes, { singular: 'automação', plural: 'automações' })
  const contador = cota
    ? el('div', { className: 'cota-contador' }, [badge(cota.texto, cota.tom), cota.aviso ? el('span', { className: 'field-help', text: cota.aviso }) : null])
    : null
  if (!automations.length) {
    return el('div', { className: 'stack' }, [contador, emptyState('Nenhuma automação ainda', 'Você escreve a regra em português na linguagem do projeto, com a referência ao lado e o erro apontando a linha.', button('Criar primeira automação', { variant: 'primary', onClick: () => navigate('/automations?new=1') }))])
  }
  const pendentePorId = new Map((atualizacoes || []).map((a) => [a.automationId, a]))
  // DOIS COMANDOS COM A MESMA PALAVRA: os dois respondem, e quem digita recebe
  // duas respostas sem saber de onde vieram. Nada no sistema impedia, e nada
  // avisava. Aqui avisa — e não bloqueia, porque a mesma palavra em conversas
  // diferentes é legítima.
  const conflitoPorId = new Map()
  for (const conflito of conflitos || []) {
    for (const envolvida of conflito.automacoes || []) {
      const outras = conflito.automacoes.filter((o) => o.automationId !== envolvida.automationId)
      conflitoPorId.set(envolvida.automationId, { comando: conflito.comando, outras })
    }
  }
  return el('div', { className: 'stack' }, [contador, ...automations.map((automation) => {
    const name = automation.draft?.document?.name || automation.id
    const pendente = pendentePorId.get(automation.id)
    const actions = el('div', { className: 'button-row table-actions' })
    // Com recurso removido, só "Ligar" some de uso: o motor recusa (409).
    // "Desligar" continua, caso ela ainda esteja ligada por algum motivo.
    const bloqueada = Boolean(automation.bloqueio) && !automation.enabled
    const toggle = button(automation.enabled ? 'Desligar' : 'Ligar', {
      disabled: (!automation.activeRevisionId && !automation.enabled) || bloqueada,
      title: bloqueada
        ? 'Esta automação usa um recurso que foi removido e não pode ser ligada de novo.'
        : !automation.activeRevisionId ? 'Publique uma revisão antes de ligar.' : '',
      onClick: async (event) => {
        // Captura ANTES do await: event.currentTarget vira null assim que
        // o despacho termina, então usá-lo depois de um await faz o reset
        // de setBusy() virar no-op e o botão fica preso em estado de busy.
        const control = event.currentTarget
        setBusy(control, true)
        try {
          await api.automations.enable(automation.id, !automation.enabled)
          notify(automation.enabled ? 'Automação pausada.' : 'Automação ligada.')
          await refresh()
        } catch (error) {
          notify(error.message, 'danger')
          setBusy(control, false)
        }
      }
    })
    actions.append(toggle)
    if (automation.activeRevisionId && automation.deploymentMode === 'shadow') {
      actions.append(button('Promover para ao vivo', {
        variant: 'primary',
        onClick: async (event) => {
          const control = event.currentTarget
          setBusy(control, true, 'Promovendo…')
          try {
            await api.automations.setMode(automation.id, 'live')
            notify('Automação promovida para o modo ao vivo.')
            await refresh()
          } catch (error) {
            notify(error.message, 'danger')
            setBusy(control, false)
          }
        }
      }))
    }
    actions.append(button('Editar', { variant: 'quiet', onClick: () => navigate(`/automations?edit=${encodeURIComponent(automation.id)}`) }))

    // "Configurar" abre o formulário declarado pelo template, aqui mesmo. Ele
    // carrega sob demanda: a maioria dos cartões nunca é aberta, e buscar a
    // reconfiguração de todos na listagem seria uma consulta por automação a
    // cada vez que a tela abre.
    const areaConfig = el('div', { className: 'stack' })
    let aberto = false
    actions.append(button('Configurar', {
      variant: 'quiet',
      onClick: async (event) => {
        const control = event.currentTarget
        if (aberto) {
          areaConfig.replaceChildren()
          aberto = false
          return
        }
        setBusy(control, true, 'Abrindo…')
        try {
          areaConfig.replaceChildren(await painelReconfiguracao(automation, { refresh }))
          aberto = true
        } catch (error) {
          areaConfig.replaceChildren(errorState({ message: error.message, details: error?.details }))
          aberto = true
        } finally {
          setBusy(control, false)
        }
      }
    }))

    // HISTÓRICO DE REVISÕES.
    //
    // Carrega sob demanda as versões gravadas no banco e permite ler o texto de
    // qualquer revisão antiga em modo somente leitura.
    const areaRevisoes = el('div', { className: 'stack' })
    let revisoesAbertas = false
    actions.append(button('Revisões', {
      variant: 'quiet',
      onClick: async (event) => {
        const control = event.currentTarget
        if (revisoesAbertas) {
          areaRevisoes.replaceChildren()
          revisoesAbertas = false
          return
        }
        setBusy(control, true, 'Carregando…')
        try {
          areaRevisoes.replaceChildren(await painelRevisoes(automation))
          revisoesAbertas = true
        } catch (error) {
          areaRevisoes.replaceChildren(errorState({ message: error.message, details: error?.details }))
          revisoesAbertas = true
        } finally {
          setBusy(control, false)
        }
      }
    }))

    // TIRAR DO AR (DESPUBLICAR).
    //
    // Ação segura: tira do ar e mantém 100% do histórico e das configurações.
    // É o caminho seguro para comandos que já rodaram e não podem ser apagados
    // sem destruir auditoria.
    if (automation.activeRevisionId) {
      actions.append(button('Tirar do ar', {
        variant: 'quiet',
        title: 'Tira do ar sem perder o histórico de execuções.',
        onClick: async (event) => {
          const control = event.currentTarget
          const confirmou = await confirmar(
            `Tirar a automação "${name}" do ar?\n\n` +
            'Ela deixará de responder no WhatsApp, mas todas as configurações e o histórico de execuções serão preservados.'
          )
          if (!confirmou) return
          setBusy(control, true, 'Tirando…')
          try {
            await api.automations.unpublish(automation.id)
            notify(`Automação "${name}" tirada do ar. O histórico foi preservado.`)
            await refresh()
          } catch (error) {
            notify(error.message, 'danger')
            setBusy(control, false)
          }
        }
      }))
    }

    // APAGAR AUTOMAÇÃO.
    //
    // Só permitido quando NÃO houver histórico dependente. Se houver (HTTP 409),
    // a tela NÃO mostra erro vermelho: exibe o aviso claro do motor e oferece
    // "Tirar do ar" no lugar.
    const areaAviso = el('div', { className: 'stack' })
    const mostrarBloqueio = (mensagem) => {
    areaAviso.replaceChildren(
      el('div', { className: 'notice notice-warning' }, [
        el('strong', { text: 'Não é possível apagar automação com histórico' }),
        el('p', { text: mensagem }),
        automation.activeRevisionId
          ? el('div', { className: 'button-row' }, [
              button('Tirar do ar agora', {
                variant: 'primary',
                onClick: async (ev) => {
                  const b = ev.currentTarget
                  setBusy(b, true, 'Tirando…')
                  try {
                    await api.automations.unpublish(automation.id)
                    notify(`Automação "${name}" tirada do ar. O histórico foi preservado.`)
                    await refresh()
                  } catch (errUnpub) {
                    notify(errUnpub.message, 'danger')
                    setBusy(b, false)
                  }
                }
              })
            ])
          : el('p', { className: 'muted compact', text: 'Esta automação já está fora do ar. Seu histórico permanece protegido para auditoria.' })
      ])
    )
    }
    actions.append(button('Apagar', {
      variant: 'danger-quiet',
      title: 'Remove esta automação (só permitido quando não há histórico dependente).',
      onClick: async (event) => {
        const control = event.currentTarget
        setBusy(control, true, 'Conferindo…')
        let totalExecucoes = null
        try {
          const runs = await api.executions.list({ automationId: automation.id, runStatus: 'aconteceu' })
          if (Array.isArray(runs?.items)) {
            totalExecucoes = runs.nextCursor ? `${runs.items.length}+` : runs.items.length
          }
        } catch {
          totalExecucoes = null
        } finally {
          setBusy(control, false)
        }

        // Com histórico o motor recusa de qualquer jeito (só o que FEZ algo segura
        // a remoção, o mesmo critério desta contagem). Pedir confirmação para
        // depois recusar é dizer "tem certeza?" a algo que não vai acontecer:
        // explica já, e oferece "Tirar do ar".
        if (totalExecucoes !== null && totalExecucoes !== 0) {
          areaAviso.replaceChildren()
          mostrarBloqueio(`Esta automação já executou ${totalExecucoes} vez(es) e o histórico dessas execuções depende dela. Para tirá-la do ar sem perder o histórico, use "Tirar do ar" ou desligue a automação.`)
          return
        }

        const confirmou = await confirmar(mensagemConfirmacaoApagar({
          nome: name,
          id: automation.id,
          totalExecucoes
        }))
        if (!confirmou) return

        setBusy(control, true, 'Apagando…')
        areaAviso.replaceChildren()
        try {
          await api.automations.remove(automation.id)
          notify(`Automação "${name}" apagada.`)
          await refresh()
        } catch (error) {
          setBusy(control, false)
          const analise = analisarErroApagar(error)
          if (analise.bloqueadoPorHistorico) {
            mostrarBloqueio(analise.mensagem)
          } else {
            notify(error.message, 'danger')
          }
        }
      }
    }))

    // VERSÃO NOVA DO TEMPLATE DISPONÍVEL.
    //
    // Ninguém abre o formulário de um comando que está funcionando, então
    // melhoria nenhuma chegava a quem já tinha instalado: o /melhorar ficou sem
    // os modos novos, o /frase sem os temas. O aviso é aqui, onde a pessoa já
    // está; adotar continua sendo um clique dela, porque regerar o documento
    // descarta edição feita à mão.
    const conflito = conflitoPorId.get(automation.id)
    const avisoDeConflito = conflito
      ? el('div', { className: 'notice notice-warning compact' }, [
          el('strong', { text: `"${conflito.comando}" é respondido por mais de uma automação` }),
          el('p', {
            text: `Também responde: ${conflito.outras.map((o) => `${o.nome} (${o.automationId})`).join(', ')}. ` +
              'As duas respondem a mesma palavra, e quem digita recebe as duas respostas. ' +
              'Troque o comando de uma delas em "Configurar", ou desligue a que não serve mais.'
          })
        ])
      : null

    // RECURSO REMOVIDO DO MOTOR.
    //
    // A recuperação de visualização única saiu, e as automações instaladas com
    // ela foram desligadas na atualização. O texto vem do motor
    // (nosRemovidos.js), que é quem sabe o motivo; a tela só lembra a saída.
    const avisoDeBloqueio = automation.bloqueio
      ? el('div', { className: 'notice notice-warning compact' }, [
          el('strong', { text: 'Recurso removido: esta automação foi desligada' }),
          el('p', { text: automation.bloqueio.mensagem })
        ])
      : null

    const avisoDeVersao = pendente
      ? el('div', { className: 'notice notice-info compact' }, [
          el('strong', { text: `Versão nova deste comando: v${pendente.de} → v${pendente.para}` }),
          el('p', {
            text: pendente.semValorGuardado?.length
              ? `Campos sem valor guardado neste comando — depois de uma versão nova, costumam ser os que ela trouxe: ${pendente.semValorGuardado.join(', ')}. Abra "Configurar" para adotar; a tela diz antes o que muda.`
              : 'Abra "Configurar" para adotar — a tela diz antes o que muda.'
          })
        ])
      : null

    return el('article', { className: 'list-card' }, [
      el('div', { className: 'list-card-main' }, [
        el('div', {}, [el('p', { className: 'mono overline', text: automation.id }), el('h2', { text: name })]),
        statusAutomation(automation)
      ]),
      avisoDeBloqueio,
      avisoDeConflito,
      avisoDeVersao,
      areaAviso,
      el('div', { className: 'list-card-meta' }, [
        el('span', { text: automation.activeRevisionId ? `Revisão ativa #${automation.draft?.revision || '—'}` : 'Ainda não publicada' }),
        el('span', { text: `Atualizada em ${formatDate(automation.updatedAt)}` })
      ]),
      actions,
      areaConfig,
      areaRevisoes
    ])
  })])
}

// O assistente monta uma forma só. Abrir nele uma automação de outra forma e
// salvar reescreveria o documento inteiro — a regra vira um comando vazio
// respondendo texto vazio, sem erro nenhum na tela.
//
// Enquanto o assistente não souber montar N passos, a saída certa é NÃO ABRIR:
// mostrar o que a automação faz e o documento de verdade. Quem precisa editar
// hoje edita pelo arquivo; quem só clicou em "Editar" por curiosidade não perde
// a automação por isso.
// Editar a automação como TEXTO.
//
// O assistente monta uma forma só (um comando que responde um texto), e as
// automações instaladas estão todas fora dela — o /ping inclusive. Elas abriam
// em somente leitura não porque editar fosse perigoso, mas porque a tela não
// conseguia REPRESENTÁ-LAS.
//
// O texto resolve pela representação: qualquer documento que o motor executa
// vira algo que uma pessoa lê e edita. E continua sem executar código de
// usuário — o texto COMPILA para o mesmo grafo auditado de sempre, e o que sai
// passa pelo mesmo schema e pelo mesmo publish.
async function renderEditorDeTexto ({ atual, motivo, navigate, refresh }) {
  const documento = atual?.draft?.document

  const areaRevisoes = el('div', { className: 'stack' })
  let revisoesAbertas = false
  const acoes = [
    button('← Voltar para a lista', { onClick: () => navigate('/automations') }),
    button('Histórico de revisões', {
      variant: 'quiet',
      onClick: async (event) => {
        const control = event.currentTarget
        if (revisoesAbertas) {
          areaRevisoes.replaceChildren()
          revisoesAbertas = false
          return
        }
        setBusy(control, true, 'Carregando…')
        try {
          areaRevisoes.replaceChildren(await painelRevisoes(atual))
          revisoesAbertas = true
        } catch (error) {
          areaRevisoes.replaceChildren(errorState({ message: error.message, details: error?.details }))
          revisoesAbertas = true
        } finally {
          setBusy(control, false)
        }
      }
    })
  ]

  setPageHeader({
    eyebrow: `Editando ${atual.id}`,
    title: documento?.name || atual.id,
    description: motivo
      ? `Esta automação abre como texto: ${motivo}`
      : 'A automação inteira, na linguagem do projeto. O texto compila para o mesmo grafo que o motor executa.',
    actions: acoes
  })

  let lido
  try {
    lido = await api.automations.lerLcn(atual.id)
  } catch (erro) {
    return el('div', { className: 'stack' }, [
      errorState('Não consegui mostrar esta automação como texto.', erro.message),
      el('section', { className: 'card' }, [
        el('h2', { text: 'Documento' }),
        el('pre', { className: 'json-view compact-json', text: JSON.stringify(documento, null, 2) })
      ])
    ])
  }

  let etag = lido.etag
  const salvar = button('Salvar rascunho', {
    variant: 'primary',
    onClick: async () => {
      editor.limparAviso()
      setBusy(salvar, true)
      try {
        const resultado = await api.automations.salvarLcn(atual.id, editor.area.value, etag)
        etag = resultado?.draft?.etag ?? etag
        notify('Rascunho salvo.')
        // Recarrega do servidor: o texto que volta é o que o documento virou de
        // verdade. Se a linguagem normalizou algo, quem editou precisa VER —
        // achar que salvou uma coisa e ter salvo outra é o pior resultado.
        const novo = await api.automations.lerLcn(atual.id)
        editor.area.value = novo.texto
        editor.area.dispatchEvent(new Event('input'))
        etag = novo.etag
      } catch (erro) {
        const linha = erro.details?.linha
        editor.mostrarErro(linha ? 'Não consegui salvar' : 'Não consegui salvar', erro.message, linha)
        // O salto do cursor fica SÓ aqui: na falha de salvar a pessoa parou de
        // escrever e está olhando o resultado. Ao vivo, mexer no cursor a cada
        // conferência tiraria o texto de baixo da mão dela.
        if (linha) editor.marcarLinha(linha)
      } finally {
        setBusy(salvar, false)
      }
    }
  })

  const publicar = button('Publicar', {
    onClick: async () => {
      editor.limparAviso()
      setBusy(publicar, true)
      try {
        const atualizado = await api.automations.get(atual.id)
        await api.automations.publish(atual.id, atualizado.draft.revision)
        notify('Publicada.')
        refresh?.()
      } catch (erro) {
        editor.mostrarErro('Não consegui publicar', erro.message, null)
      } finally {
        setBusy(publicar, false)
      }
    }
  })

  const tirarDoAr = atual.activeRevisionId
    ? button('Tirar do ar', {
        variant: 'quiet',
        title: 'Tira do ar preservando o histórico de execuções.',
        onClick: async () => {
          const nome = documento?.name || atual.id
          const confirmou = await confirmar(
            `Tirar a automação "${nome}" do ar?\n\n` +
            'Ela deixará de responder no WhatsApp, mas todas as configurações e o histórico de execuções serão preservados.'
          )
          if (!confirmou) return
          setBusy(tirarDoAr, true, 'Tirando…')
          try {
            await api.automations.unpublish(atual.id)
            notify(`Automação "${nome}" tirada do ar. O histórico foi preservado.`)
            refresh?.()
          } catch (erro) {
            editor.mostrarErro('Não consegui tirar do ar', erro.message, null)
          } finally {
            setBusy(tirarDoAr, false)
          }
        }
      })
    : null

  const botoes = [salvar, publicar]
  if (tirarDoAr) botoes.push(tirarDoAr)

  const editor = editorLcn({ texto: lido.texto, botoes })

  return el('div', { className: 'stack' }, [
    el('div', { className: 'notice notice-info' }, [
      el('strong', { text: 'Editando como texto' }),
      el('p', { text: motivo }),
      el('p', { text: 'O texto vira exatamente o mesmo documento que o motor executa. Salvar cria um rascunho; publicar é que coloca no ar.' })
    ]),
    areaRevisoes,
    el('div', { className: 'lcn-oficina' }, [
      editor.elemento,
      referenciaLcn({ inserir: editor.inserir })
    ])
  ])
}

// Rótulo humano vindo do catálogo, que já é a fonte única desses nomes.
// CRIAR um comando escrevendo a linguagem.
//
// Aqui morava o assistente de seis passos. Ele montava exatamente DOIS nós — um
// comando e uma resposta de texto — e chamava de "resumo" tudo o que não cabia
// nisso. Duas consequências, as duas ruins: quem criava por ali não conseguia
// expressar nada do que o catálogo já faz, e quem abria uma automação de
// verdade via um resumo de duas linhas no lugar da regra.
//
// O esqueleto abaixo não é decoração: começar de uma página em branco numa
// linguagem que a pessoa está conhecendo é o jeito mais rápido de ela desistir.
// Ele nasce sendo um comando que funciona, e é editado a partir daí.
const ESQUELETO = (poolId) => `automação meu-comando
  nome: Meu comando
  tipo: comando
  dispara com: /meucomando
  acessa: texto
  quem: qualquer um
  onde: em qualquer lugar
  pool: ${poolId}
  menu: /meucomando — o que ele faz
  casa: exato

  responde "oi, {{sender.name}}!"
`

async function renderCriador ({ navigate, refresh }) {
  const pools = await api.pools.list().catch(() => [])

  setPageHeader({
    eyebrow: 'Nova automação',
    title: 'Escrever um comando',
    description: 'A automação inteira, na linguagem do projeto. O texto compila para o mesmo grafo auditado que o motor executa — nada aqui vira código solto.',
    actions: [button('← Voltar para a lista', { onClick: () => navigate('/automations') })]
  })

  // O prefixo `__` é do sistema. Oferecer `__native__` como padrão do esqueleto
  // era entregar o reservado de bandeja — a mesma família do __owner__ que o
  // motor passou a recusar, só na direção oposta.
  const oferecidos = pools.filter((p) => !String(p.id).startsWith('__'))

  const criar = button('Criar automação', {
    variant: 'primary',
    onClick: async () => {
      editor.limparAviso()
      setBusy(criar, true, 'Criando…')
      try {
        const criada = await api.automations.criarLcn(editor.area.value)
        notify(`Automação ${criada.id} criada.`)
        await refresh()
        // Vai direto para a edição: recém-criada, ela ainda é rascunho, e o
        // próximo passo (publicar) mora lá.
        navigate(`/automations?edit=${encodeURIComponent(criada.id)}`)
      } catch (erro) {
        // A linha do erro é o que transforma "não compilou" em algo que a
        // pessoa conserta sozinha.
        const linha = erro?.details?.linha
        editor.mostrarErro('Não consegui criar', erro.message, linha)
        if (linha) editor.marcarLinha(linha)
        setBusy(criar, false)
      }
    }
  })

  const editor = editorLcn({
    texto: ESQUELETO(oferecidos[0]?.id || 'pool-local'),
    botoes: [criar]
  })

  // O cartão do essencial continua, e agora embaixo da oficina: ele dá o
  // caminho das pedras na primeira vez, e a referência ao lado é onde se olha
  // da segunda em diante.
  const ajuda = el('section', { className: 'card' }, [
    el('h2', { text: 'O essencial' }),
    el('ul', { className: 'human-summary' }, [
      el('li', { text: 'automação <id>: é por essa linha que a automação passa a existir. Não dá para repetir um id que já existe.' }),
      el('li', { text: 'tipo: "comando" é acordado por alguém digitar; "vigia" fica ligado o tempo todo olhando a conversa (é o que serve para responder "bom dia" ou baixar link sozinho); "porteiro" monitora a porta do grupo (quem entra, quem sai, moderação ou mudança de nome).' }),
      el('li', { text: 'acessa: a que tipos de mensagem ele precisa de acesso. Não é preferência: tipo que não estiver aqui NUNCA chega nele.' }),
      el('li', { text: 'precisa de um link / de uma mídia: o que o comando precisa receber, e onde procurar ("na citada ou na mensagem" — a ordem é a ordem de procura). Com "sem ele"/"sem ela" logo abaixo, dizendo o que responder quando falta. A ação então escreve só "url: o link".' }),
      el('li', { text: 'onde: diz onde o comando pode valer. Deixar de fora não significa "em todo lugar" — significa que não casa com ninguém.' }),
      el('li', { text: `pool: qual conjunto de números responde.${oferecidos.length ? ' Disponíveis: ' + oferecidos.map((p) => p.id).join(', ') : ' Nenhum pool cadastrado ainda.'}` }),
      el('li', { text: 'A automação nasce como rascunho. Ela só responde no WhatsApp depois de publicada.' })
    ])
  ])

  return el('section', { className: 'stack-lg' }, [
    el('div', { className: 'lcn-oficina' }, [
      editor.elemento,
      referenciaLcn({ inserir: editor.inserir })
    ]),
    ajuda
  ])
}
export async function renderAutomations (context) {
  // A LINGUAGEM É A FORMA PRINCIPAL, não o plano B.
  //
  // Antes era ao contrário: editar abria o assistente, e o texto só aparecia
  // quando o assistente não dava conta. Como o assistente conhece uma forma só
  // (um comando que responde um texto), TODAS as automações reais caíam no
  // "plano B" — e quem olhava via um resumo de duas linhas no lugar da regra.
  //
  // Agora criar e editar são a mesma coisa: o texto, que representa qualquer
  // automação que o motor executa (há teste cruzando as 12 ações contra o
  // vocabulário, nos dois sentidos).
  if (context.query.has('new')) return renderCriador(context)
  if (context.query.has('edit')) return renderEdicao(context)
  return renderList(context)
}

// Editar uma automação existente: sempre no editor de texto. O assistente de
// seis passos que ficava oferecido aqui foi removido — a tela de edição é uma
// só, e é por isso que esta função não escolhe mais entre duas.
async function renderEdicao ({ query, navigate, refresh }) {
  const atual = await api.automations.get(query.get('edit'))
  return renderEditorDeTexto({ atual, motivo: null, navigate, refresh })
}
