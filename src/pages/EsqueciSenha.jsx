import React, { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Paper, Typography, TextField, Button, Alert, Link } from '@mui/material';
import authService from '../services/authService';
import { logErroSeguro } from '../utils/apiErrorUtils';
import AuthPageLayout from '../components/public/AuthPageLayout';
import { cardSx, inputSx } from '../components/public/authFormSx';
import Seo from '../components/Seo';
import { PAGINAS } from '../seo/paginas';

// Uma única mensagem, exista ou não a conta: a tela nunca revela se o e-mail
// está cadastrado. Exceções seguras, que não dependem do e-mail: o 429 (limite
// só por IP; o limite por e-mail responde 202 em silêncio) e a falta de resposta.
const MENSAGEM_ENVIADO = 'Se houver uma conta com esse e-mail, enviamos um link.';
const MENSAGEM_LIMITE = 'Muitas tentativas. Tente novamente mais tarde.';
const MENSAGEM_SEM_CONEXAO = 'Sem conexão com o servidor. Tente de novo.';

const EsqueciSenha = () => {
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [mensagemErro, setMensagemErro] = useState('');
  const resultadoRef = useRef(null);
  // Guarda de duplo envio síncrona: o estado só atualiza no próximo render.
  const enviandoRef = useRef(false);

  // Leva o foco para a mensagem de resultado (leitor de tela e teclado).
  useEffect(() => {
    if (enviado) resultadoRef.current?.focus();
  }, [enviado]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const destino = email.trim();
    if (!destino || enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    setMensagemErro('');
    try {
      await authService.solicitarRedefinicaoSenha(destino);
      setEnviado(true);
    } catch (err) {
      logErroSeguro('Erro ao solicitar redefinição de senha', err);
      if (!err?.response) {
        setMensagemErro(MENSAGEM_SEM_CONEXAO);
      } else if (err.response.status === 429) {
        setMensagemErro(MENSAGEM_LIMITE);
      } else {
        // Qualquer outro status: mesmo estado do sucesso.
        setEnviado(true);
      }
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <AuthPageLayout>
      <Seo {...PAGINAS.esqueciSenha} />
      <Paper sx={cardSx}>
        <Typography
          variant="h5"
          component="h1"
          fontWeight={700}
          sx={{ color: 'primary.main', mb: '4px', textAlign: 'center' }}
        >
          Esqueci minha senha
        </Typography>

        {enviado ? (
          <Alert
            ref={resultadoRef}
            tabIndex={-1}
            role="status"
            severity="success"
            sx={{ mt: '16px' }}
          >
            {MENSAGEM_ENVIADO} Não recebeu em alguns minutos? Confira a caixa de spam.
          </Alert>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mb: '12px' }}>
              Informe o e-mail da sua conta para receber um link de redefinição
            </Typography>

            <Box component="form" onSubmit={handleSubmit}>
              <TextField
                variant="outlined"
                margin="normal"
                required
                fullWidth
                id="email"
                type="email"
                label="E-mail"
                name="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => { setEmail(e.target.value); setMensagemErro(''); }}
                slotProps={{ inputLabel: { shrink: true } }}
                sx={inputSx}
              />

              {mensagemErro && (
                <Alert severity="error" sx={{ mt: '8px' }}>
                  {mensagemErro}
                </Alert>
              )}

              <Button
                type="submit"
                variant="contained"
                fullWidth
                disabled={enviando}
                sx={{ mt: '8px', py: '6px' }}
              >
                {enviando ? 'Enviando...' : 'Enviar link'}
              </Button>
            </Box>
          </>
        )}

        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', mt: '16px' }}>
          <Link
            component={RouterLink}
            to="/login"
            underline="hover"
            sx={{ color: 'primary.main', fontWeight: 600 }}
          >
            Voltar para o login
          </Link>
        </Typography>
      </Paper>
    </AuthPageLayout>
  );
};

export default EsqueciSenha;
