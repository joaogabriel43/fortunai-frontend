import React from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import { describe, expect, it } from 'vitest'
import theme from '../../../theme'
import PremiumBanner from '../PremiumBanner'

describe('PremiumBanner', () => {
  it('no limite do chat diz o uso de hoje e o teto do Premium', () => {
    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <PremiumBanner recurso="CHAT_MENSAGEM" uso={{ usado: 10, limite: 10 }} />
        </MemoryRouter>
      </ThemeProvider>
    )

    expect(screen.getByText('Você usou 10/10 mensagens hoje. Com o Premium, são até 50 mensagens por dia.')).toBeInTheDocument()
  })
})
