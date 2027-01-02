import React, { useEffect, useRef, useState } from 'react'
import {
  Box, Typography, Card, CardContent, Chip, Button, Divider,
  List, ListItem, ListItemIcon, ListItemText, Accordion,
  AccordionSummary, AccordionDetails, Alert, CircularProgress, Skeleton,
} from '@mui/material'
import { alpha } from '@mui/material/styles'
import CheckIcon from '@mui/icons-material/Check'
import StarIcon from '@mui/icons-material/Star'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import usePlano from '../hooks/usePlano'
import usePagamentosHabilitados from '../hooks/usePagamentosHabilitados'
import { formatBRL } from '../components/ui'
import ConsentimentoModal from '../components/ConsentimentoModal'
import api from '../services/api'
import {
  assinaturaService, CICLOS, esperaCheckoutEmAndamento, isCheckoutUrlConfiavel, MENSAGEM_LIMITE,
  mensagemErro, mensagemLimite, motivoErroAssinatura,
} from '../services/assinaturaService'

const FEATURES_FREE = [
  'Orçamento completo',
  'Metas financeiras',
  'Calculadoras FIRE e juros',
  '10 mensagens de IA por dia no chat',
  '3 análises de anomalias por mês',
  '2 otimizações de carteira por mês',
  '3 resumos inteligentes por mês',
  'Exportação em CSV',
]

const FEATURES_PREMIUM = [
  'Tudo do Gratuito',
  'Até 50 mensagens de IA por dia no chat',
  'Até 30 análises de anomalias por mês',
  'Até 100 otimizações de carteira por mês',
  'Até 15 resumos inteligentes por mês',
  'Exportação em PDF',
  'Alertas de preço',
]

const FAQ = [
  {
    q: 'Como faço upgrade?',
    a: 'Entre em contato por e-mail em contato@pondero.com.br e nossa equipe ativa o Premium manualmente.',
  },
  {
    q: 'Posso cancelar?',
    a: 'Sim, a qualquer momento. Basta nos contatar e seu plano volta para Free imediatamente.',
  },
  {
    q: 'Meus dados ficam salvos?',
    a: 'Sim, todos os seus dados ficam preservados independente do plano.',
  },
]

// Com os pagamentos liberados (ADR-073): o upgrade passa pelo Mercado Pago.
const FAQ_PAGAMENTO = [
  {
    q: 'Como faço upgrade?',
    a: 'Escolha o plano mensal (cartão de crédito) ou o anual (Pix ou cartão). Você conclui o pagamento no Mercado Pago, e o Premium é liberado assim que o pagamento for confirmado.',
  },
  {
    q: 'Posso cancelar?',
    a: 'Sim, em Configurações > Conta. No plano mensal, o acesso continua até o fim do período já pago. Até 7 dias depois do primeiro pagamento, você pode desistir e receber o valor de volta (direito de arrependimento).',
  },
  {
    q: 'Meus dados de cartão ficam com a Pondero?',
    a: 'Não. O pagamento é feito no ambiente do Mercado Pago; a Pondero não recebe nem guarda dados de cartão.',
  },
  FAQ[2],
]

const MENSAGEM_ERRO_ASSINATURA = {
  desabilitado: 'A assinatura está indisponível no momento. Tente novamente mais tarde.',
  // 502: o checkout não foi criado (contrato 3.3), então nada foi cobrado.
  gateway: 'O Mercado Pago não respondeu. Nada foi cobrado nem liberado.',
  conflito: 'Você já tem uma assinatura em vigor. Veja os detalhes em Configurações > Conta.',
  'termos-pendentes': 'Não foi possível confirmar o aceite dos termos. Tente novamente.',
  limite: MENSAGEM_LIMITE,
  'checkout-em-andamento': 'O pagamento ainda está sendo preparado. Tente de novo em alguns instantes.',
  'checkout-substituido': 'O pagamento anterior foi encerrado. Escolha o plano e comece de novo.',
  // Sem resposta ou 5xx sem código: o checkout pode ter sido criado, então não pede para repetir já.
  incerto: 'Não foi possível confirmar o pedido agora. Confira seu plano antes de tentar de novo.',
  erro: 'Não foi possível abrir o pagamento agora. Tente novamente.',
}

// 409 CHECKOUT_EM_ANDAMENTO (fortunai#81): repetições automáticas do POST antes de desistir.
// O POST conta no limite de 5 por hora do backend, por isso o teto é baixo: 3 tentativas
// por clique (F-107), para sobrar margem a um segundo clique na mesma hora.
const MAX_REPETICOES_CHECKOUT = 2

const estiloBotao = { borderRadius: '10px', textTransform: 'none', fontWeight: 700, py: 1.2 }

// Preço só vem de GET /plano/assinatura/ofertas: sem oferta, a tela não mostra preço.

/** Valor da oferta do ciclo, ou `undefined` se o backend não a trouxe. */
const valorOferta = (ofertas, ciclo) => {
  const valor = ofertas?.ofertas?.find((o) => o.ciclo === ciclo)?.valor
  return typeof valor === 'number' ? valor : undefined
}
/** Preço formatado da oferta, ou `undefined` sem oferta. */
const precoDe = (ofertas, ciclo) => {
  const valor = valorOferta(ofertas, ciclo)
  return valor === undefined ? undefined : formatBRL(valor)
}
/** "Assinar mensal R$ 19,90 (cartão)" ou, sem preço, "Assinar mensal (cartão)". */
const rotuloAssinar = (nome, preco, meio) => `Assinar ${nome}${preco ? ` ${preco}` : ''} (${meio})`

const versaoValida = (v) => typeof v === 'string' && v.trim() !== ''

/**
 * Versões vigentes dos documentos, lidas do backend, ou `null` se a resposta não as trouxer
 * como texto não vazio. Sem versão confiável não há aceite a oferecer (fail-closed).
 */
const lerVersoesVigentes = async () => {
  const { data } = (await api.get('/conta/consentimento/status')) ?? {}
  return versaoValida(data?.versaoTermos) && versaoValida(data?.versaoPrivacidade)
    ? { versaoTermos: data.versaoTermos, versaoPrivacidade: data.versaoPrivacidade }
    : null
}

/**
 * Botões de checkout: pedem o link ao backend e saem para o Mercado Pago.
 * `ofertas`: undefined carregando, null quando a consulta falhou, ou a resposta do backend.
 */
function BotoesAssinatura({ isPremium, ofertas, recarregar, onAviso }) {
  const [iniciando, setIniciando] = useState(null)
  const [erro, setErro] = useState('')
  // 502: ciclo que o "Tentar de novo" repete (só no clique), ou null.
  const [repetirCiclo, setRepetirCiclo] = useState(null)
  // Aceite dos termos pedido pelo checkout: { ciclo, versaoTermos, versaoPrivacidade } ou null.
  const [aceite, setAceite] = useState(null)
  // Espelho síncrono do aceite pendente: callback do modal que chega depois de ele ser
  // fechado encontra `null` aqui e não segue para o checkout.
  const aceiteRef = useRef(null)
  const definirAceite = (valor) => {
    aceiteRef.current = valor
    setAceite(valor)
  }
  // Tela desmontada ("voltar" do navegador no meio do aceite ou do pedido de checkout): o que
  // chegar depois não abre o Mercado Pago nem cria assinatura pendente.
  const montadoRef = useRef(true)
  // Espera do Retry-After antes de repetir o POST (409 CHECKOUT_EM_ANDAMENTO).
  const esperaRef = useRef(null)
  const cancelarEspera = () => {
    clearTimeout(esperaRef.current)
    esperaRef.current = null
  }
  useEffect(() => {
    montadoRef.current = true
    return () => {
      aceiteRef.current = null
      montadoRef.current = false
      cancelarEspera()
    }
  }, [])
  // Voltar do Mercado Pago pelo bfcache devolve a página como saiu, com `iniciando` setado:
  // sem isto os botões ficam desabilitados e girando até recarregar.
  useEffect(() => {
    const aoVoltar = (e) => {
      if (!e.persisted) return
      cancelarEspera()
      setIniciando(null)
    }
    window.addEventListener('pageshow', aoVoltar)
    return () => window.removeEventListener('pageshow', aoVoltar)
  }, [])

  // `jaAceitou`: segunda tentativa, logo depois do aceite. Outro 409 TERMOS_PENDENTES
  // nela vira mensagem de erro em vez de reabrir o modal (sem laço).
  // `repeticao`: quantas vezes o POST já foi repetido por 409 CHECKOUT_EM_ANDAMENTO.
  const assinar = async (ciclo, jaAceitou = false, repeticao = 0) => {
    setErro('')
    setRepetirCiclo(null)
    onAviso?.('')
    setIniciando(ciclo)
    try {
      const { checkoutUrl } = await assinaturaService.iniciar(ciclo)
      if (!montadoRef.current) return
      if (!isCheckoutUrlConfiavel(checkoutUrl)) {
        // Fora do `catch`: não é falta de resposta do backend, é uma resposta em que não confiamos.
        setErro(MENSAGEM_ERRO_ASSINATURA.erro)
        setIniciando(null)
        return
      }
      // Fica em "iniciando" de propósito: a página está saindo para o checkout.
      window.location.assign(checkoutUrl)
    } catch (error) {
      if (!montadoRef.current) return
      const motivo = motivoErroAssinatura(error)
      if (motivo === 'termos-pendentes' && !jaAceitou) {
        try {
          // A versão a aceitar vem do backend: gravar outra dá 400.
          const versoes = await lerVersoesVigentes()
          if (!montadoRef.current) return
          if (versoes) {
            definirAceite({ ciclo, ...versoes })
            setIniciando(null)
            return
          }
        } catch {
          // Sem a versão vigente não há o que aceitar: cai na mensagem de erro abaixo.
        }
      }
      const mensagem = mensagemErro(error)
      // T-119 (fortunai#137): 409 CHECKOUT_EM_ANDAMENTO com `mensagem` é pagamento em aberto ou
      // Mercado Pago sem resposta. Repetir não resolve e o Retry-After: 3 não é o prazo real:
      // mostra a mensagem como veio, sem repetir, e relê o plano (o pagamento pode ter sido aprovado).
      const bloqueado = motivo === 'checkout-em-andamento' && mensagem !== null
      if (motivo === 'checkout-em-andamento' && !bloqueado && repeticao < MAX_REPETICOES_CHECKOUT) {
        // Duplo clique: outro pedido do mesmo usuário está criando o checkout. Sem erro na tela,
        // os botões seguem presos e girando, e o POST se repete depois do Retry-After.
        // Defesa: nunca duas cadeias de repetição ao mesmo tempo.
        cancelarEspera()
        esperaRef.current = setTimeout(() => {
          esperaRef.current = null
          if (montadoRef.current) assinar(ciclo, jaAceitou, repeticao + 1)
        }, esperaCheckoutEmAndamento(error))
        return
      }
      // Estado incerto: sem resposta (rede caiu, pedido abortado) ou 5xx sem o código
      // GATEWAY_INDISPONIVEL, venha de onde vier. O checkout pode ter sido criado: relê o plano, não repete o POST
      // e não culpa o Mercado Pago (só GATEWAY_INDISPONIVEL diz isso, e vira 'gateway').
      const incerto = !error?.response || (error.response.status >= 500 && motivo === 'erro')
      if (bloqueado || incerto
        || motivo === 'checkout-substituido' || motivo === 'conflito-versao' || motivo === 'conflito') {
        // O estado mudou no backend: relê o plano. Falha na releitura não muda a mensagem.
        Promise.resolve().then(() => recarregar?.()).catch(() => {})
      }
      // Bloqueio e estado incerto vão para o aviso da página: com a releitura falhando, os botões
      // somem (gate do `erroPlano`) e a mensagem do backend não pode sumir junto.
      if (motivo === 'limite') setErro(mensagemLimite(error, mensagem ?? MENSAGEM_ERRO_ASSINATURA.limite))
      else if (bloqueado) onAviso?.(mensagem)
      else if (incerto) onAviso?.(MENSAGEM_ERRO_ASSINATURA.incerto)
      else setErro(MENSAGEM_ERRO_ASSINATURA[motivo] ?? MENSAGEM_ERRO_ASSINATURA.erro)
      if (motivo === 'gateway') setRepetirCiclo(ciclo)
      setIniciando(null)
    }
  }

  const aoAceitarTermos = () => {
    const pendente = aceiteRef.current
    // Modal já fechado (Esc, "Agora não"): o aceite que chega atrasado não abre o checkout.
    if (!pendente) return
    definirAceite(null)
    assinar(pendente.ciclo, true)
  }

  // O backend recusou a versão aceita (400): relê a vigente e mantém o modal aberto com ela.
  // Sem conseguir reler, fecha o modal com erro em vez de oferecer uma versão em que não confia.
  const aoVersaoInvalida = async () => {
    const pendente = aceiteRef.current
    if (!pendente) return
    const versoes = await lerVersoesVigentes().catch(() => null)
    if (!aceiteRef.current) return
    if (versoes) {
      definirAceite({ ciclo: pendente.ciclo, ...versoes })
    } else {
      definirAceite(null)
      setErro(MENSAGEM_ERRO_ASSINATURA['termos-pendentes'])
    }
  }

  if (isPremium) {
    return (
      <Button variant="contained" fullWidth disabled startIcon={<StarIcon />} sx={{ mt: 3, ...estiloBotao }}>
        Plano ativo
      </Button>
    )
  }

  if (ofertas === undefined) {
    return <Skeleton variant="rounded" height={104} sx={{ mt: 3, borderRadius: '10px' }} aria-label="Carregando planos" />
  }

  const icone = (ciclo, padrao) => (iniciando === ciclo ? <CircularProgress size={16} color="inherit" /> : padrao)
  const disponivel = (ciclo) => ofertas?.pagamentosHabilitados === true && valorOferta(ofertas, ciclo) !== undefined
  const aviso = ofertas === null
    ? 'Não foi possível carregar os preços agora. Recarregue a página para assinar.'
    : (!disponivel(CICLOS.MENSAL) && !disponivel(CICLOS.ANUAL) ? MENSAGEM_ERRO_ASSINATURA.desabilitado : '')

  return (
    <Box sx={{ mt: 3, display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <Button
        variant="contained"
        fullWidth
        disabled={iniciando !== null || !disponivel(CICLOS.MENSAL)}
        aria-busy={iniciando === CICLOS.MENSAL}
        startIcon={icone(CICLOS.MENSAL, <StarIcon />)}
        onClick={() => assinar(CICLOS.MENSAL)}
        sx={estiloBotao}
      >
        {rotuloAssinar('mensal', precoDe(ofertas, CICLOS.MENSAL), 'cartão')}
      </Button>
      <Button
        variant="outlined"
        fullWidth
        disabled={iniciando !== null || !disponivel(CICLOS.ANUAL)}
        aria-busy={iniciando === CICLOS.ANUAL}
        startIcon={icone(CICLOS.ANUAL, null)}
        onClick={() => assinar(CICLOS.ANUAL)}
        sx={estiloBotao}
      >
        {rotuloAssinar('anual', precoDe(ofertas, CICLOS.ANUAL), 'Pix ou cartão')}
      </Button>
      <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center' }}>
        Pagamento processado pelo Mercado Pago. O Premium é liberado após a confirmação.
      </Typography>
      {/* Região viva sempre montada: o leitor de tela anuncia quando o texto entra. Cobre também
          a espera automática do duplo clique e a consulta ao Mercado Pago, que pode levar mais de 1 min. */}
      <Typography variant="caption" color="text.secondary" role="status" sx={{ textAlign: 'center' }}>
        {iniciando !== null ? 'Processando…' : ''}
      </Typography>
      {aviso && <Alert severity="info">{aviso}</Alert>}
      {erro && (
        <Alert
          severity="error"
          role="alert"
          action={repetirCiclo && (
            <Button color="inherit" size="small" onClick={() => assinar(repetirCiclo)}>Tentar de novo</Button>
          )}
        >
          {erro}
        </Alert>
      )}
      <ConsentimentoModal
        open={aceite !== null}
        versaoTermos={aceite?.versaoTermos}
        versaoPrivacidade={aceite?.versaoPrivacidade}
        onAceitar={aoAceitarTermos}
        onFechar={() => definirAceite(null)}
        onVersaoInvalida={aoVersaoInvalida}
      />
    </Box>
  )
}

const ListaRecursos = ({ itens }) => (
  <List dense disablePadding>
    {itens.map((texto) => (
      <ListItem key={texto} sx={{ px: 0, py: 0.3 }}>
        <ListItemIcon sx={{ minWidth: 28 }}>
          <CheckIcon sx={{ fontSize: 16, color: 'success.main' }} />
        </ListItemIcon>
        <ListItemText
          primary={texto}
          primaryTypographyProps={{ variant: 'body2', sx: { color: 'text.primary' } }}
        />
      </ListItem>
    ))}
  </List>
)

const PlanoPage = () => {
  const { plano, isPremium, loading, erro: erroPlano, recarregar } = usePlano()
  const pagamentos = usePagamentosHabilitados()
  const liberado = pagamentos === true
  const [ofertas, setOfertas] = useState(undefined)
  const [tentando, setTentando] = useState(false)
  // Mensagem do checkout que pede releitura (409 com `mensagem`, estado incerto). Fica aqui, fora dos
  // botões, para continuar na tela se a releitura falhar e os botões forem desmontados.
  const [avisoCheckout, setAvisoCheckout] = useState('')
  // Com o status falhando ou carregando, `plano` é só o padrão 'FREE': não afirmar plano nenhum.
  const planoConhecido = !loading && !erroPlano

  // Estado local: o `usePlano` não expõe "recarga em andamento", e ligar o `loading` dele
  // numa recarga faria Sidebar, PlanoBadge e IrPage piscarem.
  const tentarDeNovo = async () => {
    setTentando(true)
    try {
      await recarregar()
    } catch {
      // A falha já aparece no `erro` do usePlano; aqui só não pode virar rejeição solta.
    } finally {
      setTentando(false)
    }
  }

  // Voltar do Mercado Pago pelo bfcache devolve a página como saiu: o plano pode ter mudado.
  useEffect(() => {
    const aoVoltar = (e) => { if (e.persisted) recarregar() }
    window.addEventListener('pageshow', aoVoltar)
    return () => window.removeEventListener('pageshow', aoVoltar)
  }, [recarregar])

  useEffect(() => {
    if (!liberado) return undefined
    let ativo = true
    assinaturaService.ofertas()
      .then((r) => { if (ativo) setOfertas(r ?? null) })
      .catch(() => { if (ativo) setOfertas(null) })
    return () => { ativo = false }
  }, [liberado])

  const precoMensal = liberado ? precoDe(ofertas, CICLOS.MENSAL) : undefined
  const precoAnual = liberado ? precoDe(ofertas, CICLOS.ANUAL) : undefined

  return (
    <Box sx={{ width: '100%', maxWidth: 900, mx: 'auto', px: { xs: 2, md: 4 }, py: 4 }}>
      {/* Header */}
      <Box sx={{ textAlign: 'center', mb: 5 }}>
        <Typography variant="h4" fontWeight={700} sx={{ color: 'text.primary', mb: 1 }}>
          Escolha seu plano
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
          Comece gratuitamente, faça upgrade quando precisar
        </Typography>
        {planoConhecido && (
          <Chip
            icon={<StarIcon sx={{ fontSize: '14px !important' }} />}
            label={`Plano atual: ${plano}`}
            sx={(theme) => ({
              bgcolor: isPremium ? alpha(theme.palette.warning.main, 0.15) : theme.palette.surfaces.surfaceSoft,
              color: isPremium ? 'statusText.warning' : 'text.secondary',
              border: `1px solid ${isPremium ? alpha(theme.palette.warning.main, 0.3) : alpha(theme.palette.text.primary, 0.1)}`,
            })}
          />
        )}
      </Box>

      {/* Cards */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 3, mb: 5 }}>

        {/* Free card */}
        <Card sx={{
          borderRadius: '16px',
        }}>
          <CardContent sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
              <Typography variant="h6" fontWeight={700} sx={{ color: 'text.primary' }}>Free</Typography>
              {planoConhecido && !isPremium && (
                <Chip
                  label="Seu plano atual"
                  size="small"
                  sx={{ bgcolor: 'surfaces.surfaceSoft', color: 'text.secondary', fontSize: 11 }}
                />
              )}
            </Box>
            <Typography variant="h3" fontWeight={900} sx={{ color: 'text.primary', mb: 0.5 }}>Gratuito</Typography>
            <Typography variant="caption" color="text.secondary">Para sempre</Typography>
            <Divider sx={{ my: 2 }} />
            <ListaRecursos itens={FEATURES_FREE} />
          </CardContent>
        </Card>

        {/* Premium card */}
        <Card sx={(theme) => ({
          background: `linear-gradient(135deg, ${alpha(theme.palette.primary.main, 0.15)} 0%, ${alpha(theme.palette.primary.main, 0.08)} 100%)`,
          border: `2px solid ${alpha(theme.palette.primary.main, 0.4)}`,
          borderRadius: '16px',
          position: 'relative',
        })}>
          <CardContent sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
              <Typography variant="h6" fontWeight={700} sx={{ color: 'text.primary' }}>Premium</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Chip
                  label="Recomendado"
                  size="small"
                  sx={(theme) => ({ bgcolor: alpha(theme.palette.primary.main, 0.3), color: 'primary.light', fontSize: 11 })}
                />
                {isPremium && (
                  <Chip
                    label="Plano ativo"
                    size="small"
                    sx={(theme) => ({ bgcolor: alpha(theme.palette.warning.main, 0.2), color: 'statusText.warning', fontSize: 11 })}
                  />
                )}
              </Box>
            </Box>
            {precoMensal && (
              <Typography variant="h3" fontWeight={900} sx={{ color: 'text.primary', mb: 0.5 }}>
                {precoMensal}
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary">
              {[
                precoMensal && 'por mês',
                precoAnual && `${precoMensal ? 'ou ' : ''}${precoAnual} por ano`,
                'cancele quando quiser',
              ].filter(Boolean).join(' · ')}
            </Typography>
            <Divider sx={{ my: 2 }} />
            <ListaRecursos itens={FEATURES_PREMIUM} />
            {/* Sem saber o plano (carregando ou /plano/status falhou) não há botão de checkout:
                um assinante Premium veria "Assinar". */}
            {liberado && avisoCheckout && (
              <Alert severity="warning" role="alert" sx={{ mt: 3 }}>{avisoCheckout}</Alert>
            )}
            {(pagamentos === null || (liberado && loading)) && (
              <Skeleton variant="rounded" height={44} sx={{ mt: 3, borderRadius: '10px' }} aria-label="Carregando planos" />
            )}
            {liberado && !loading && erroPlano && (
              <Alert
                severity="warning"
                role="alert"
                sx={{ mt: 3 }}
                action={(
                  <Button color="inherit" size="small" onClick={tentarDeNovo} disabled={tentando}>
                    Tentar de novo
                  </Button>
                )}
              >
                Não foi possível confirmar seu plano agora.
              </Alert>
            )}
            {liberado && !loading && !erroPlano && <BotoesAssinatura isPremium={isPremium} ofertas={ofertas} recarregar={recarregar} onAviso={setAvisoCheckout} />}
            {pagamentos === false && (
              <Button
                variant="contained"
                fullWidth
                disabled={isPremium}
                startIcon={<StarIcon />}
                onClick={() => {
                  if (!isPremium) {
                    window.location.href = 'mailto:contato@pondero.com.br?subject=Upgrade Premium Pondero'
                  }
                }}
                sx={{ mt: 3, ...estiloBotao }}
              >
                {isPremium ? 'Plano ativo' : 'Começar Premium'}
              </Button>
            )}
          </CardContent>
        </Card>
      </Box>

      {/* FAQ */}
      <Typography variant="h6" fontWeight={600} sx={{ color: 'text.primary', mb: 2 }}>
        Perguntas frequentes
      </Typography>
      {(liberado ? FAQ_PAGAMENTO : FAQ).map((item, i) => (
        <Accordion
          key={i}
          sx={{
            borderRadius: '8px !important',
            mb: 1,
            '&:before': { display: 'none' },
          }}
        >
          <AccordionSummary expandIcon={<ExpandMoreIcon sx={{ color: 'text.secondary' }} />}>
            <Typography variant="body2" fontWeight={600} sx={{ color: 'text.primary' }}>{item.q}</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Typography variant="body2" color="text.secondary">{item.a}</Typography>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  )
}

export default PlanoPage
