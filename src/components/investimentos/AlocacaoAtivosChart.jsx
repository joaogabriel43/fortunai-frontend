import React, { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { logErroSeguro } from '../../utils/apiErrorUtils';
import { Box, CircularProgress, LinearProgress, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import useRefreshSemSkeleton from '../../hooks/useRefreshSemSkeleton';

const formatBRL = (value) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const AlocacaoAtivosChart = ({ refreshKey = 0 }) => {
    const theme = useTheme();
    const COLORS = theme.palette.series;
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const { user } = useAuth();
    const { primeiraCarga, atualizandoEmSegundoPlano } = useRefreshSemSkeleton(loading);

    useEffect(() => {
        if (!user || !user.id) {
            setLoading(false);
            return;
        }
        setLoading(true);
        api.get(`/investimentos/alocacao/${user.id}`)
            .then((response) => {
                const formatted = (response.data || []).map((item) => ({ name: item.tipo, value: item.valorTotal }));
                setData(formatted);
            })
            .catch((err) => logErroSeguro('Falha ao carregar alocação de ativos', err))
            .finally(() => setLoading(false));
    }, [user, refreshKey]);

    if (primeiraCarga) {
        return (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 220 }}>
                <CircularProgress size={28} />
            </Box>
        );
    }

    return (
        <Box sx={{ opacity: atualizandoEmSegundoPlano ? 0.6 : 1 }}>
            {atualizandoEmSegundoPlano && <LinearProgress sx={{ mb: 1 }} />}
            {data && data.length > 1 ? (
                <>
                    <Box sx={{ width: '100%', height: 220 }}>
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={data}
                                    dataKey="value"
                                    nameKey="name"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={85}
                                >
                                    {data.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip
                                    formatter={(value) => formatBRL(value)}
                                    contentStyle={{
                                        background: theme.palette.surfaces.raised,
                                        border: `1px solid ${theme.palette.lines.strong}`,
                                        borderRadius: 8,
                                    }}
                                    labelStyle={{ color: theme.palette.text.primary }}
                                    itemStyle={{ color: theme.palette.text.primary }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    </Box>

                    {/* CSS legend below the chart */}
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 2 }}>
                        {data.map((entry, index) => (
                            <Box key={entry.name} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <Box
                                    sx={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: '50%',
                                        bgcolor: COLORS[index % COLORS.length],
                                        flexShrink: 0,
                                    }}
                                />
                                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                                    {entry.name} — {formatBRL(entry.value)}
                                </Typography>
                            </Box>
                        ))}
                    </Box>
                </>
            ) : (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 220 }}>
                    <Typography variant="body2" color="text.secondary" textAlign="center">
                        Adicione pelo menos dois tipos de ativos diferentes para ver o gráfico de alocação.
                    </Typography>
                </Box>
            )}
        </Box>
    );
};

export default AlocacaoAtivosChart;
