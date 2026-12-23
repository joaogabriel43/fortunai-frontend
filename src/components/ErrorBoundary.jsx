import React from 'react'
import { Box, Button, Typography } from '@mui/material'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import { ehErroDeChunk } from '../utils/lazyComRetry'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, erroDeChunk: ehErroDeChunk(error) }
  }

  handleReset = () => {
    // O React.lazy guarda a promise rejeitada: remontar relançaria o mesmo erro, só recarregando.
    // É clique do usuário, então não passa pela guarda de 60 s do recarregamento automático.
    if (this.state.erroDeChunk) {
      window.location.reload()
      return
    }
    this.setState({ hasError: false })
  }

  render() {
    if (this.state.hasError) {
      return (
        <Box
          data-testid="error-boundary"
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 300,
            textAlign: 'center',
            p: 4,
          }}
        >
          <ErrorOutlineIcon sx={{ fontSize: 48, color: 'error.main', mb: 2 }} />
          <Typography variant="h6" fontWeight={600} sx={{ mb: 1 }}>
            Algo deu errado
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            Ocorreu um erro inesperado neste componente.
          </Typography>
          <Button
            variant="outlined"
            size="small"
            onClick={this.handleReset}
            sx={{ borderRadius: '8px', textTransform: 'none' }}
          >
            Tentar novamente
          </Button>
        </Box>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
