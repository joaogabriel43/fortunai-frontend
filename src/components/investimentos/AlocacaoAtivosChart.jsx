import { useState, useEffect } from 'react';
import { Skeleton, Typography } from '@mui/material';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { logErroSeguro } from '../../utils/apiErrorUtils';
import ComposicaoPorTipo from './ComposicaoPorTipo';

// Busca a carteira (a mesma fonte da tabela "Meu Portfólio") e entrega os
// ativos ao componente de composição. O título do card é desenhado pela página.
const AlocacaoAtivosChart = ({ refreshKey = 0 }) => {
    const { user } = useAuth();
    const [ativos, setAtivos] = useState(null);
    const [erro, setErro] = useState(false);

    useEffect(() => {
        if (!user || !user.id) return;
        api.get(`/investimentos/dashboard/${user.id}`)
            .then((response) => {
                setAtivos(Array.isArray(response.data) ? response.data : []);
                setErro(false);
            })
            .catch((err) => {
                logErroSeguro('Falha ao carregar a composição da carteira', err);
                setErro(true);
            });
    }, [user, refreshKey]);

    if (erro) {
        return (
            <Typography variant="body2" role="alert" sx={{ color: 'statusText.negative' }}>
                Não foi possível carregar a composição da carteira.
            </Typography>
        );
    }

    // Dado anterior permanece na tela durante o refetch; o skeleton é só da primeira carga.
    if (ativos === null) {
        return <Skeleton variant="rounded" height={220} data-testid="composicao-carregando" />;
    }

    return <ComposicaoPorTipo ativos={ativos} />;
};

export default AlocacaoAtivosChart;
