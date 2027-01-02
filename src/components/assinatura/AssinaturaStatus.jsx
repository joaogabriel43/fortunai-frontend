import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert, AlertTitle, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, FormControlLabel, Skeleton, Typography,
} from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import {
  assinaturaService, CICLOS, MENSAGEM_LIMITE, mensagemErro, mensagemLimite, motivoErroAssinatura, STATUS,
} from '../../services/assinaturaService'
import { formatarDataLocal, hojeLocal } from '../../utils/dateUtils'

const ROTULO_STATUS = {
  [STATUS.PENDENTE]: { texto: 'Aguardando pagamento', cor: 'warning' },
  [STATUS.ATIVA]: { texto: 'Ativa', cor: 'success' },
  [STATUS.EM_ATRASO]: { texto: 'Pagamento em atraso', cor: 'warning' },
  [STATUS.CANCELADA]: { texto: 'Cancelada', cor: 'default' },
  [STATUS.EXPIRADA]: { texto: 'Expirada', cor: 'error' },
  [STATUS.REEMBOLSADA]: { texto: 'Reembolsada', cor: 'default' },
}

const DIA_BRASILIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
})
const COM_FUSO = /T.*(Z|[+-]\d{2}:?\d{2})$/i

// Dia em Brasília (YYYY-MM-DD). Com offset (T-105, fortunai#81) converte o instante;
// sem offset (LocalDateTime do backend antigo, já em Brasília) os 10 primeiros caracteres bastam.
const dia = (valor) => {
  if (!valor) return null
  const texto = String(valor)
  const instante = COM_FUSO.test(texto) ? Date.parse(texto) : NaN
  return Number.isNaN(instante) ? texto.slice(0, 10) : DIA_BRASILIA.format(instante)
}
const formatar = (valor) => formatarDataLocal(dia(valor), { day: '2-digit', month: 'long', year: 'numeric' })

// Prazo do reembolso: com offset compara o instante, como o backend (`agora.isBefore(prazo)`),
// para sumir depois da hora-limite do último dia. Sem offset (backend antigo) segue por dia.
const dentroDoPrazo = (valor) => {
  if (!valor) return false
  const instante = COM_FUSO.test(String(valor)) ? Date.parse(valor) : NaN
  return Number.isNaN(instante) ? dia(valor) >= hojeLocal() : Date.now() < instante
}

// "dd/mm" do fim do acesso; F-117: o ano só aparece quando difere do ano corrente.
const acessoCurto = (acessoAte) => {
  const ate = dia(acessoAte)
  const ano = ate.slice(0, 4) === hojeLocal().slice(0, 4) ? undefined : 'numeric'
  return formatarDataLocal(ate, { day: '2-digit', month: '2-digit', year: ano })
}

// F-116/F-118: o chip da CANCELADA diz o que ainda está em curso. Precedência:
// reembolso em andamento > falta de pagamento > acesso vigente > "Cancelada".
// O reembolso vem primeiro porque é dinheiro em trânsito; a falta de pagamento vem antes do acesso
// porque o motivo não aparece em nenhum outro lugar (a data, se vigente, vai junto no mesmo selo).
// `motivoCancelamento` (contrato T-114): FALTA_DE_PAGAMENTO | PEDIDO_DO_USUARIO | REEMBOLSO | null.
// Só FALTA_DE_PAGAMENTO muda o selo; ausente, null ou valor desconhecido seguem o fluxo sem motivo.
const rotuloCancelada = (assinatura) => {
  if (assinatura.reembolsoEmProcessamento) return { texto: 'Cancelada — reembolso em andamento', cor: 'warning' }
  const vigente = dentroDoPrazo(assinatura.acessoAte)
  if (assinatura.motivoCancelamento === 'FALTA_DE_PAGAMENTO') {
    const texto = 'Cancelada por falta de pagamento'
    return { texto: vigente ? `${texto} — acesso até ${acessoCurto(assinatura.acessoAte)}` : texto, cor: 'error' }
  }
  if (vigente) return { texto: `Cancelada — acesso até ${acessoCurto(assinatura.acessoAte)}`, cor: 'warning' }
  return ROTULO_STATUS[STATUS.CANCELADA]
}

// F-118: o texto do chip outlined usa `statusText` (≥ 4,5:1 nos dois temas); `*.main` dá ~2,9:1 no claro.
// A prop `color` continua definindo a borda e a classe MuiChip-color*. `default` fica com o texto padrão.
const TEXTO_DO_CHIP = { success: 'statusText.positive', warning: 'statusText.warning', error: 'statusText.negative' }

/** T-138: depois de desistir, o checkout novo espera o Mercado Pago fechar o link antigo. */
const ESPERA_NOVO_CHECKOUT = 'Pode levar alguns minutos até ser possível assinar de novo.'

const MENSAGEM_ERRO_CANCELAR = {
  gateway: 'O Mercado Pago não respondeu. Tente de novo em instantes; nada foi alterado.',
  desabilitado: 'O cancelamento está indisponível no momento. Tente mais tarde.',
  limite: MENSAGEM_LIMITE,
  erro: 'Não foi possível cancelar agora. Tente novamente.',
}

/** Mensagem do 200: REEMBOLSADA = estorno feito; reembolsoEmProcessamento = estorno pendente no gateway. */
const mensagemCancelada = (assinatura) => {
  if (assinatura?.status === STATUS.REEMBOLSADA) return 'Assinatura cancelada e reembolso concluído.'
  if (assinatura?.reembolsoEmProcessamento) return 'Assinatura cancelada. Reembolso em processamento.'
  return 'Assinatura cancelada.'
}

function Linha({ rotulo, valor }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: '16px', py: '8px' }}>
      <Typography variant="body2" color="text.secondary">{rotulo}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right' }}>{valor}</Typography>
    </Box>
  )
}

/** Corpo da seção "Assinatura" de Configurações > Conta (ADR-073, Fase C). */
export default function AssinaturaStatus({ onSuccess }) {
  const [assinatura, setAssinatura] = useState(undefined)
  const [erro, setErro] = useState(false)
  const [dialogAberto, setDialogAberto] = useState(false)
  const [reembolso, setReembolso] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [erroCancelar, setErroCancelar] = useState(null)
  // 409 REEMBOLSO_INDISPONIVEL: o prazo venceu entre abrir a tela e confirmar.
  const [reembolsoIndisponivel, setReembolsoIndisponivel] = useState(false)
  // Desistência da PENDENTE sem efeito confirmado (T-137): { titulo, texto } fora do diálogo, ou null.
  const [avisoDesistencia, setAvisoDesistencia] = useState(null)
  // Releitura do status em curso: o botão de fora fica desativado até saber o status novo.
  const [relendo, setRelendo] = useState(false)
  // Status da assinatura quando o diálogo abriu: se a releitura trouxer outro, o diálogo fecha
  // em vez de mudar de sentido (ex.: "Desistir" virar "Cancelar assinatura" com o mesmo clique).
  const statusDoDialogoRef = useRef(null)
  const avisoRef = useRef(null)
  // O diálogo fechou junto com um aviso novo: o foco vai para o aviso, não volta ao botão.
  // Só os caminhos que criam o aviso ligam; abrir o diálogo desliga (fechar o pedido novo devolve o foco).
  const fechouComAvisoRef = useRef(false)
  const fecharComAviso = useCallback((novoAviso) => {
    fechouComAvisoRef.current = true
    setAvisoDesistencia(novoAviso)
    setDialogAberto(false)
  }, [])

  // `avisarSeMudou`: releitura com o diálogo ainda aberto (409 sem await). Se o status mudou, o diálogo
  // fecha e o erro dele sumiria sem explicação: avisa fora dele.
  const carregar = useCallback(async ({ avisarSeMudou = false } = {}) => {
    setErro(false)
    setRelendo(true)
    try {
      const nova = await assinaturaService.status()
      if (nova?.status !== statusDoDialogoRef.current) {
        if (avisarSeMudou) fecharComAviso({ titulo: 'A assinatura mudou.', texto: 'Confira abaixo a situação atual.' })
        else setDialogAberto(false)
      }
      setAssinatura(nova)
    } catch {
      setErro(true)
    } finally {
      setRelendo(false)
    }
  }, [fecharComAviso])

  useEffect(() => { carregar() }, [carregar])

  // Com o diálogo fechado, o foco vai para o aviso: o botão que abriu o diálogo pode ter mudado de
  // texto ou sumido com o status relido.
  useEffect(() => {
    if (avisoDesistencia) avisoRef.current?.focus()
  }, [avisoDesistencia])

  // Uma instância só, sempre o primeiro filho do mesmo <Box> raiz (com status ou com a releitura
  // falhando): o React a mantém e o leitor de tela não anuncia o aviso duas vezes.
  const aviso = avisoDesistencia && (
    <Alert severity="warning" ref={avisoRef} tabIndex={-1} sx={{ mb: '16px' }}>
      <AlertTitle>{avisoDesistencia.titulo}</AlertTitle>
      <span>{avisoDesistencia.texto}</span>
    </Alert>
  )

  if (erro) {
    return (
      <Box>
        {aviso}
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => carregar()}>Tentar de novo</Button>}>
          Não foi possível carregar sua assinatura.
        </Alert>
      </Box>
    )
  }

  if (assinatura === undefined) {
    return <Skeleton variant="rounded" height={96} aria-label="Carregando assinatura" />
  }

  if (!assinatura) {
    return (
      <Box>
        {aviso}
        <Typography variant="body2" color="text.secondary" sx={{ mb: '16px' }}>
          Você está no plano Gratuito. O Premium aumenta os limites de uso e libera exportação em PDF e alertas de preço.
        </Typography>
        <Button variant="contained" component={RouterLink} to="/plano" sx={{ textTransform: 'none' }}>
          Ver planos
        </Button>
      </Box>
    )
  }

  const { status, ciclo, acessoAte, proximaCobrancaEm, reembolsoDisponivelAte, cancelavel } = assinatura
  const podeReembolsar = !reembolsoIndisponivel && !assinatura.reembolsoEmProcessamento
    && dentroDoPrazo(reembolsoDisponivelAte)
  const mensal = ciclo === CICLOS.MENSAL
  // T-105: PENDENTE aceita o POST /cancelar, mas `cancelavel` continua false; decide pelo status.
  const pendente = status === STATUS.PENDENTE
  const mostraArrependimento = pendente
    || (status !== STATUS.REEMBOLSADA && status !== STATUS.EXPIRADA && dentroDoPrazo(reembolsoDisponivelAte))
  // F-107: CANCELADA dentro da janela ainda aceita o reembolso (mesmo POST, contrato 2.1).
  // Segue o campo, não o status: a PENDENTE cancelada vem com `reembolsoDisponivelAte` nulo.
  const cancelada = status === STATUS.CANCELADA
  // F-114/F-116: CANCELADA ainda com acesso (cancelamento agendado) ou com estorno pendente é
  // alerta e diz qual dos dois; sem acesso fica neutra.
  const rotulo = cancelada ? rotuloCancelada(assinatura) : ROTULO_STATUS[status] ?? { texto: status, cor: 'default' }

  const abrirDialog = () => {
    setReembolso(cancelada)
    setErroCancelar(null)
    setReembolsoIndisponivel(false)
    statusDoDialogoRef.current = status
    fechouComAvisoRef.current = false
    // O aviso anterior fica: é ele que explica por que o pedido novo segue outras regras.
    setDialogAberto(true)
  }

  const confirmarCancelamento = async () => {
    setCancelando(true)
    setErroCancelar(null)
    setAvisoDesistencia(null)
    try {
      if (pendente) {
        // Tela velha: com a ATIVA no servidor, "desistir" viraria um cancelamento da renovação (200).
        // Relê logo antes do POST. ponytail: reduz a janela, não a fecha; fechar é do backend. Compara só o
        // status, não o id da assinatura: outra aba que trocou o ciclo (outra PENDENTE) passa por aqui.
        let atual
        try {
          atual = await assinaturaService.status()
        } catch {
          setErroCancelar(MENSAGEM_ERRO_CANCELAR.erro)
          return
        }
        if (atual?.status !== STATUS.PENDENTE) {
          fecharComAviso({
            titulo: 'A assinatura mudou antes da desistência.',
            texto: 'Nada foi enviado. Confira abaixo a situação atual.',
          })
          setAssinatura(atual)
          return
        }
      }
      const atualizada = await assinaturaService.cancelar(!pendente && podeReembolsar && reembolso)
      setDialogAberto(false)
      // Pagamento aprovado entre abrir o diálogo e confirmar: o backend cancela a ATIVA e
      // devolve `acessoAte`; a mensagem segue o que de fato aconteceu.
      // T-138 (fortunai#141): o checkout novo só abre quando o Mercado Pago fechar o link antigo.
      onSuccess?.(pendente && !atualizada?.acessoAte ? `Pagamento pendente cancelado. ${ESPERA_NOVO_CHECKOUT}` : mensagemCancelada(atualizada))
      // O 200 traz o mesmo DTO do GET; sem corpo, relê. Na PENDENTE relê sempre: o
      // pagamento pode ter sido aprovado antes do cancelamento chegar (contrato 3.4).
      if (atualizada?.status && !pendente) setAssinatura(atualizada)
      else await carregar()
    } catch (error) {
      const motivo = motivoErroAssinatura(error)
      const mensagem = mensagemErro(error)
      // T-137 (fortunai#139): 409 CHECKOUT_EM_ANDAMENTO com `mensagem` = desistência negada; nada mudou.
      // Estado incerto numa PENDENTE: só 429, 404 e 409 CHECKOUT_EM_ANDAMENTO/REEMBOLSO_INDISPONIVEL
      // dizem com certeza o que houve.
      // Qualquer outro erro (sem resposta, 5xx, 409 de conflito ou com outro código) não diz se algo mudou:
      // a tela pode estar velha (o pagamento pode ter sido aprovado no meio do caminho).
      // Nos dois casos: fecha o diálogo (ele mudaria de sentido com o status novo), diz o que houve,
      // relê o status e deixa a tela seguir o que vier. Nunca repete o POST sozinho. Sem a releitura,
      // um segundo "desistir" numa tela velha mandaria cancelar(false) e o backend, vendo a ATIVA,
      // cancelaria a assinatura que acabou de ser paga.
      const negada = motivo === 'checkout-em-andamento' && mensagem !== null
      const respostaConhecida = ['limite', 'sem-assinatura', 'checkout-em-andamento', 'reembolso-indisponivel']
        .includes(motivo)
      if (negada || (pendente && !respostaConhecida)) {
        fecharComAviso(negada
          ? { titulo: 'A desistência não foi aceita.', texto: mensagem }
          : { titulo: 'Não foi possível confirmar a desistência.', texto: 'Confira abaixo a situação da assinatura.' })
        await carregar()
      } else if (motivo === 'sem-assinatura') {
        setDialogAberto(false)
        onSuccess?.(cancelada ? 'Não há reembolso disponível para esta assinatura.' : 'Não há assinatura para cancelar.')
        await carregar()
      } else if (motivo === 'reembolso-indisponivel') {
        setReembolso(false)
        setReembolsoIndisponivel(true)
        setErroCancelar(cancelada
          ? 'O prazo de 7 dias para reembolso terminou.'
          : 'O prazo de 7 dias para reembolso terminou. Você ainda pode cancelar sem reembolso.')
        // Contrato 4.4: o 409 relê o status.
        carregar({ avisarSeMudou: true })
      } else if (motivo === 'limite') {
        setErroCancelar(mensagemLimite(error, mensagem ?? MENSAGEM_ERRO_CANCELAR.limite))
      } else if (motivo === 'conflito-versao') {
        // 409 sem `codigo` (lock otimista): a assinatura mudou; relê e deixa tentar de novo.
        setErroCancelar(MENSAGEM_ERRO_CANCELAR.erro)
        carregar({ avisarSeMudou: true })
      } else if (cancelada && motivo === 'erro') {
        setErroCancelar('Não foi possível pedir o reembolso agora. Tente novamente.')
      } else {
        setErroCancelar(MENSAGEM_ERRO_CANCELAR[motivo] ?? MENSAGEM_ERRO_CANCELAR.erro)
        // Qualquer outro 409 também pode ter mudado a assinatura: relê.
        if (error?.response?.status === 409) carregar({ avisarSeMudou: true })
      }
    } finally {
      setCancelando(false)
    }
  }

  return (
    <Box>
      {aviso}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', mb: '8px' }}>
        <Typography sx={{ fontWeight: 700 }}>Premium {mensal ? 'mensal' : 'anual'}</Typography>
        <Chip size="small" label={rotulo.texto} color={rotulo.cor} variant="outlined" sx={{
          color: TEXTO_DO_CHIP[rotulo.cor],
          // Em tela estreita o rótulo longo quebra linha; o padrão do MUI corta a data com reticências.
          // Com height 'auto' a altura é a soma do conteúdo: line-height 18 + padding 2+2 + borda 2 = 24px,
          // a mesma do size="small" com uma linha (duas linhas = 42px). Px explícito: o tema usa spacing 4.
          height: 'auto', minHeight: 24, '& .MuiChip-label': { whiteSpace: 'normal', lineHeight: '18px', py: '2px' },
        }} />
      </Box>

      <Box sx={(t) => ({ borderTop: `1px solid ${t.palette.lines.subtle}`, mt: '8px' })}>
        {proximaCobrancaEm && <Linha rotulo="Próxima cobrança" valor={formatar(proximaCobrancaEm)} />}
        {acessoAte && <Linha rotulo="Acesso até" valor={formatar(acessoAte)} />}
        {cancelada && podeReembolsar && <Linha rotulo="Reembolso disponível até" valor={formatar(reembolsoDisponivelAte)} />}
      </Box>

      {/* `reembolsoEmProcessamento`: nome confirmado em fortunai#66. */}
      {assinatura.reembolsoEmProcessamento && (
        <Alert severity="info" sx={{ mt: '12px' }}>
          Reembolso em processamento. O valor volta pelo mesmo meio de pagamento.
        </Alert>
      )}

      {mostraArrependimento && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: '16px', maxWidth: 620 }}>
          Direito de arrependimento: em até 7 dias da contratação você pode cancelar e receber
          o valor de volta (Código de Defesa do Consumidor, art. 49). Nesse caso o acesso
          Premium termina na hora.
        </Typography>
      )}

      {(cancelavel || pendente || (cancelada && podeReembolsar)) && (
        <Button
          variant="outlined"
          color="error"
          onClick={abrirDialog}
          disabled={cancelando || relendo}
          sx={{ mt: '16px', textTransform: 'none' }}
        >
          {pendente ? 'Desistir do pagamento pendente' : cancelada ? 'Pedir reembolso' : 'Cancelar assinatura'}
        </Button>
      )}

      <Dialog
        open={dialogAberto}
        onClose={() => !cancelando && setDialogAberto(false)}
        // Fechou junto com um aviso novo: o foco vai para ele (efeito acima). Fora isso (ex.: "Manter
        // assinatura" ou Esc no pedido novo com o aviso antigo na tela), volta ao botão que abriu.
        disableRestoreFocus={fechouComAvisoRef.current}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          <Typography variant="h6" component="span">
            {pendente ? 'Desistir do pagamento pendente?' : cancelada ? 'Pedir reembolso?' : 'Cancelar assinatura?'}
          </Typography>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {pendente && `O link de pagamento deixa de valer. ${ESPERA_NOVO_CHECKOUT}`}
            {cancelada && podeReembolsar
              && `Reembolso disponível até ${formatar(reembolsoDisponivelAte)}. O acesso Premium termina agora e o valor volta pelo mesmo meio de pagamento.`}
            {!pendente && !cancelada && podeReembolsar && reembolso && 'A assinatura é cancelada com reembolso e o acesso Premium termina agora.'}
            {!pendente && !cancelada && !(podeReembolsar && reembolso) && (mensal
              ? `As cobranças param. Você mantém o Premium até ${formatar(acessoAte)}.`
              : `A assinatura não será renovada. Você mantém o Premium até ${formatar(acessoAte)}.`)}
          </Typography>
          {!pendente && !cancelada && podeReembolsar && (
            <FormControlLabel
              sx={{ mt: '12px', alignItems: 'flex-start' }}
              control={<Checkbox checked={reembolso} onChange={(e) => setReembolso(e.target.checked)} sx={{ mt: '-6px' }} />}
              label={
                <Typography variant="body2">
                  Quero exercer o direito de arrependimento e receber o reembolso
                  (disponível até {formatar(reembolsoDisponivelAte)}). O acesso Premium termina agora.
                </Typography>
              }
            />
          )}
          {/* Região viva sempre montada; a consulta ao Mercado Pago pode levar mais de 1 min. */}
          <Typography variant="body2" color="text.secondary" role="status" sx={{ mt: '12px', '&:empty': { mt: 0 } }}>
            {cancelando ? 'Processando…' : ''}
          </Typography>
          {erroCancelar && <Alert severity="error" role="alert" sx={{ mt: '12px' }}>{erroCancelar}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogAberto(false)} disabled={cancelando} sx={{ textTransform: 'none' }}>
            {pendente || cancelada ? 'Voltar' : 'Manter assinatura'}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={confirmarCancelamento}
            disabled={cancelando || (cancelada && !podeReembolsar)}
            aria-busy={cancelando}
            startIcon={cancelando ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ textTransform: 'none' }}
          >
            {pendente ? 'Confirmar desistência' : cancelada ? 'Confirmar reembolso' : 'Confirmar cancelamento'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
