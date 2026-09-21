import React, { Suspense, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import {
  AppBar, Box, Drawer, IconButton, Toolbar, Typography,
} from '@mui/material'
import MenuIcon from '@mui/icons-material/Menu'
import Sidebar from '../Sidebar'
import { useAuth } from '../../contexts/AuthContext'
import NotificacoesBadge from '../notificacoes/NotificacoesBadge'
import UserMenu from './UserMenu'
import ThemeToggle from './ThemeToggle'
import PageLoader from '../ui/PageLoader'
import { motion } from '../../theme'
// TutorialOnboarding, PWAInstallBanner e OfflinePage movidos para AppContent (App.jsx)
// para que o tutorial só apareça APÓS aceite dos Termos de Uso.

const DRAWER_WIDTH = 220

// Callback de tema em vez de hex fixo: o shell inteiro acompanha o modo
// claro/escuro sem nenhuma cor escura cravada aqui.
const drawerPaperSx = (theme) => ({
  width: DRAWER_WIDTH,
  boxSizing: 'border-box',
  height: '100vh',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  backgroundColor: theme.palette.surfaces.panel,
  backgroundImage: 'none',
  borderRight: `1px solid ${theme.palette.lines.subtle}`,
})

const Layout = () => {
  useAuth() // manter contexto disponível
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()

  // Chat é uma interface conversacional full-height — o footer legal "rouba"
  // espaço do scroll e gera overflow vertical indesejado. startsWith cobre
  // eventuais sub-rotas futuras (ex: /chat/historico) com a mesma regra.
  const isChatRoute = pathname.startsWith('/chat')

  const handleToggle = () => setMobileOpen((prev) => !prev)
  const handleClose = () => setMobileOpen(false)

  return (
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>

      {/* AppBar — visível apenas em mobile para o hamburger menu */}
      <AppBar
        data-testid="app-bar"
        position="fixed"
        sx={(theme) => ({
          display: { xs: 'block', md: 'none' },
          bgcolor: theme.palette.surfaces.panel,
          backgroundImage: 'none',
          color: theme.palette.text.primary,
          boxShadow: 'none',
          borderBottom: `1px solid ${theme.palette.lines.subtle}`,
        })}
      >
        <Toolbar sx={{ minHeight: 56 }}>
          <IconButton
            data-testid="menu-toggle"
            color="inherit"
            edge="start"
            onClick={handleToggle}
            aria-expanded={mobileOpen.toString()}
            aria-label="abrir menu de navegação"
          >
            <MenuIcon />
          </IconButton>
          <Box sx={{ flexGrow: 1 }} />
          {/* gap: 0.5 evita sobreposição entre sino e avatar no AppBar mobile */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <ThemeToggle />
            <NotificacoesBadge />
            <UserMenu />
          </Box>
        </Toolbar>
      </AppBar>

      {/* Sidebar */}
      <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={handleClose}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: { xs: 'block', md: 'none' },
            '& .MuiDrawer-paper': drawerPaperSx,
          }}
        >
          <Sidebar />
        </Drawer>

        <Drawer
          variant="permanent"
          open
          sx={{
            display: { xs: 'none', md: 'block' },
            '& .MuiDrawer-paper': drawerPaperSx,
          }}
        >
          <Sidebar />
        </Drawer>
      </Box>

      {/* Conteúdo principal — mt só em mobile para compensar AppBar fixo */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          width: 0,
          height: { xs: 'calc(100vh - 56px)', md: '100vh' },
          mt: { xs: '56px', md: 0 },
          overflowY: 'auto',
          overflowX: 'hidden',
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'surfaces.bg',
        }}
      >
        {/* Suspense aqui (e nao so no App) para que a troca de rota lazy nao
            desmonte o shell: sidebar, topbar e footer permanecem na tela.
            A key por pathname remonta o bloco a cada rota, disparando o
            @starting-style — entrada de 180ms, so opacity/transform. */}
        <Box
          key={pathname}
          sx={{
            flex: 1,
            opacity: 1,
            transform: 'translateY(0)',
            transition: `opacity 180ms ${motion.ease}, transform 180ms ${motion.ease}`,
            '@starting-style': {
              opacity: 0,
              transform: 'translateY(4px)',
            },
          }}
        >
          <Suspense fallback={<PageLoader inline />}>
            <Outlet />
          </Suspense>
        </Box>

        {/* Footer legal LGPD — links para Termos e Privacidade.
            Omitido na rota do chat: interface conversacional full-height,
            o footer ocuparia espaço do scroll e geraria overflow vertical. */}
        {!isChatRoute && (
          <Box
            component="footer"
            sx={(theme) => ({
              py: 1.5,
              px: 3,
              borderTop: `1px solid ${theme.palette.lines.subtle}`,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 0.5,
              flexShrink: 0,
            })}
          >
            <Typography variant="caption" color="text.disabled" sx={{ fontSize: 11 }}>
              © 2026 Pondero
            </Typography>
            <Typography variant="caption" color="text.disabled" sx={{ fontSize: 11 }}>·</Typography>
            <Typography
              variant="caption"
              component={Link}
              to="/termos"
              sx={{ fontSize: 11, color: 'text.disabled', textDecoration: 'none', '&:hover': { color: 'text.secondary' } }}
            >
              Termos de Uso
            </Typography>
            <Typography variant="caption" color="text.disabled" sx={{ fontSize: 11 }}>·</Typography>
            <Typography
              variant="caption"
              component={Link}
              to="/privacidade"
              sx={{ fontSize: 11, color: 'text.disabled', textDecoration: 'none', '&:hover': { color: 'text.secondary' } }}
            >
              Política de Privacidade
            </Typography>
          </Box>
        )}
      </Box>


    </Box>
  )
}

export default Layout
