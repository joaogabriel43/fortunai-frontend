import React from 'react'
import { Box, CircularProgress } from '@mui/material'

// `inline` = loader dentro do shell (sidebar/topbar permanecem na tela).
// Sem ele, continua ocupando a viewport inteira, como nas rotas publicas.
const PageLoader = ({ inline = false }) => (
  <Box
    sx={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      height: inline ? '100%' : '100vh',
      minHeight: inline ? 240 : undefined,
      bgcolor: 'background.default',
    }}
  >
    <CircularProgress sx={{ color: 'primary.main' }} />
  </Box>
)

export default PageLoader
