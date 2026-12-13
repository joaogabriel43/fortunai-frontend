import React, { useState } from 'react'
import {
  Box, Button, Checkbox, CircularProgress, Dialog, DialogContent,
  DialogTitle, FormControlLabel, Link, Typography,
} from '@mui/material'
import GavelIcon from '@mui/icons-material/Gavel'
import api from '../services/api'
import { codigoErro } from '../services/assinaturaService'
import { alpha } from '@mui/material/styles'
import { versoesDoStatus } from '../utils/consentimento'

/**
 * Modal obrigatório de consentimento LGPD (Art. 8°).
 * Exibido quando o usuário não consentiu com a versão vigente dos Termos.
 * Sem `onFechar` NÃO pode ser fechado sem aceitar — sem botão X.
 *
 * @param {boolean}  open      - controlado pelo pai (App ou AuthContext)
 * @param {function} onAceitar - chamado após POST /api/conta/consentimento com sucesso
 * @param {string}   versaoTermos      - versão vigente lida do status do servidor
 * @param {string}   versaoPrivacidade - idem, para a Política. Sem padrão (fail-closed): sem as
 *                                       duas, "Aceitar" fica desabilitado e nada é gravado.
 * @param {function} [onFechar] - torna o modal dispensável: mostra "Agora não" e aceita
 *                                Esc/clique fora. Para aceite pedido por um fluxo (checkout).
 *                                Durante o POST do aceite o modal não fecha.
 * @param {function} [onVersaoInvalida] - chamado quando o backend recusa a versão enviada
 *                                (400 VERSAO_CONSENTIMENTO_INVALIDA). Devolve uma promise: o pai
 *                                relê a versão vigente e o botão fica em loading até ela resolver.
 *                                O consumidor trata os próprios erros: promise rejeitada cai na
 *                                mensagem genérica e o modal continua com a versão antiga.
 */
const ConsentimentoConteudo = ({
  open,
  onAceitar,
  versaoTermos,
  versaoPrivacidade,
  onFechar,
  onVersaoInvalida,
}) => {
  const [aceito, setAceito] = useState(false)
  const [loading, setLoading] = useState(false)
  const [erro, setErro] = useState(null)

  const versoes = versoesDoStatus({ versaoTermos, versaoPrivacidade })

  const handleAceitar = async () => {
    if (!aceito || !versoes) return
    setLoading(true)
    setErro(null)
    try {
      await api.post('/conta/consentimento', {
        versaoTermos,
        versaoPrivacidade,
      })
      onAceitar?.()
    } catch (error) {
      if (error?.response?.status === 400 && codigoErro(error) === 'VERSAO_CONSENTIMENTO_INVALIDA') {
        // A versão mostrada deixou de ser a vigente: o aceite marcado valia para o texto antigo.
        setAceito(false)
        if (!onVersaoInvalida) {
          // Ninguém relê a versão aqui: prometer que ela foi atualizada, ou que recarregar
          // resolve, seria falso.
          setErro('Os termos foram atualizados. Tente novamente em instantes ou fale com o suporte.')
          return
        }
        setErro('Atualizamos para a versão vigente; leia e aceite de novo.')
        try {
          await onVersaoInvalida()
        } catch {
          setErro('Não foi possível registrar seu consentimento. Tente novamente.')
        }
      } else {
        setErro('Não foi possível registrar seu consentimento. Tente novamente.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      maxWidth="sm"
      fullWidth
      // Sem onFechar não há onClose — modal obrigatório, não pode ser fechado sem aceitar.
      // Com o POST do aceite em andamento também não: fechar ali deixaria o fluxo seguir sozinho.
      onClose={loading ? undefined : onFechar}
      PaperProps={{
        sx: (t) => ({
          borderRadius: 3,
          bgcolor: 'background.paper',
          border: `1px solid ${alpha(t.palette.primary.main, 0.3)}`,
        }),
      }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pb: 1 }}>
        <GavelIcon sx={{ color: 'primary.main' }} />
        <Typography variant="h6" component="span" fontWeight={700} data-testid="consentimento-titulo">
          Termos e Política atualizados
        </Typography>
      </DialogTitle>

      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.7 }}>
          Atualizamos nossos <strong>Termos de Uso</strong> e{' '}
          <strong>Política de Privacidade</strong>. Para continuar usando o Pondero, leia e
          aceite os documentos atualizados.
        </Typography>

        <Box sx={{ mb: 2.5 }}>
          <Link href="/termos" target="_blank" rel="noopener" sx={{ display: 'block', mb: 0.5 }}>
            📄 Termos de Uso — versão {versaoTermos}
          </Link>
          <Link href="/privacidade" target="_blank" rel="noopener">
            🔒 Política de Privacidade — versão {versaoPrivacidade}
          </Link>
        </Box>

        <FormControlLabel
          control={
            <Checkbox
              checked={aceito}
              onChange={(e) => setAceito(e.target.checked)}
              sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }}
            />
          }
          label={
            <Typography variant="body2">
              Li e aceito os{' '}
              <Link href="/termos" target="_blank" rel="noopener">Termos de Uso</Link>
              {' '}e a{' '}
              <Link href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</Link>
            </Typography>
          }
          sx={{ mb: 2, alignItems: 'flex-start' }}
        />

        {erro && (
          <Typography role="alert" variant="body2" color="statusText.negative" sx={{ mb: 1.5 }}>
            {erro}
          </Typography>
        )}

        <Button
          variant="contained"
          fullWidth
          disabled={!aceito || loading || !versoes}
          onClick={handleAceitar}
          // Em loading o botão só mostra o spinner: o nome acessível não pode sumir junto.
          aria-busy={loading}
          aria-label={loading ? 'Aceitando…' : undefined}
          sx={{ fontWeight: 700, py: 1.25 }}
        >
          {loading ? <CircularProgress size={20} color="inherit" /> : 'Aceitar e continuar'}
        </Button>
        {onFechar && (
          <Button fullWidth disabled={loading} onClick={onFechar} sx={{ mt: 1 }}>
            Agora não
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

// Fechado, o conteúdo desmonta: aceite marcado, erro e loading não sobrevivem à reabertura.
// (Também mantém o conteúdo fora do Portal quando fechado, como os testes esperam.)
const ConsentimentoModal = (props) => (props.open ? <ConsentimentoConteudo {...props} /> : null)

export default ConsentimentoModal
