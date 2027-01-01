// src/components/investimentos/ComposicaoPorTipo.jsx
// ───────────────────────────────────────────────────────────────────
// Composição da carteira em duas leituras: rosca por TIPO de ativo e os
// maiores ativos em barras horizontais, com o restante somado em "Outros".
// Só apresentação: recebe os ativos já buscados, não faz requisição.
//
// Espaços em px explícito: o `spacing` deste tema tem base 4, não 8.

import { useId, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Donut, formatBRL, formatBRLShort } from '../ui';
import { formatPercentual, montarComposicao } from './montarComposicao';

const monoSx = {
    fontFamily: (theme) => theme.typography.fontFamilyMono,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
};

// Rótulo | valor | percentual. A coluna do percentual tem largura fixa, então
// valores e percentuais ficam alinhados à direita de uma linha para a outra.
const linhaSx = {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto 56px',
    alignItems: 'center',
    columnGap: '12px',
    rowGap: '6px',
};

const listaSx = { listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column' };

const contarAtivos = (n) => (n === 1 ? '1 ativo' : `${n} ativos`);

function Numeros({ valor, fracao }) {
    return (
        <>
            <Typography variant="body2" sx={monoSx}>
                {formatBRL(valor)}
            </Typography>
            <Typography variant="body2" sx={{ ...monoSx, color: 'text.secondary', textAlign: 'right' }}>
                {formatPercentual(fracao)}
            </Typography>
        </>
    );
}

// A largura é geometria da instância: vai em `style`, não em `sx`.
function Barra({ tipo, largura, testId }) {
    return (
        <Box
            aria-hidden="true"
            sx={{
                gridColumn: '1 / -1',
                height: '6px',
                borderRadius: '3px',
                bgcolor: 'lines.subtle',
                overflow: 'hidden',
            }}
        >
            <Box
                data-testid={testId}
                sx={{ height: '100%', minWidth: '2px', borderRadius: '3px', bgcolor: `tipoAtivo.${tipo}` }}
                style={{ width: `${largura}%` }}
            />
        </Box>
    );
}

function LinhaAtivo({ ativo, escala }) {
    return (
        <Box component="li" sx={linhaSx}>
            {/* Coluna estreita: o tipo desce para a linha de baixo em vez de virar "Ren…". */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: '8px', minWidth: 0 }}>
                <Typography variant="body2" noWrap title={ativo.ticker} sx={{ fontWeight: 600 }}>
                    {ativo.ticker}
                </Typography>
                <Typography variant="caption" noWrap sx={{ color: 'text.secondary' }}>
                    {ativo.label}
                </Typography>
            </Box>
            <Numeros valor={ativo.valor} fracao={ativo.fracao} />
            <Barra
                tipo={ativo.tipo}
                largura={(ativo.valor / escala) * 100}
                testId={`barra-${ativo.ticker}`}
            />
        </Box>
    );
}

function AvisoSemCambio({ quantidade, anunciar }) {
    return (
        <Typography variant="body2" role={anunciar ? 'status' : undefined} sx={{ gridColumn: '1 / -1', color: 'text.secondary' }}>
            {contarAtivos(quantidade)} em moeda estrangeira {quantidade === 1 ? 'ficou' : 'ficaram'} fora do total:
            câmbio indisponível no momento.
        </Typography>
    );
}

/**
 * @param {{ ativos: object[], anunciarSemCambio?: boolean }} props
 *   `ativos`: itens de `GET /investimentos/dashboard/{id}`. `anunciarSemCambio`:
 *   `false` quando a tela já anuncia a falta de câmbio (Painel).
 */
export default function ComposicaoPorTipo({ ativos, anunciarSemCambio = true }) {
    const theme = useTheme();
    const [expandido, setExpandido] = useState(false);
    const idTitulo = useId();
    const idDemais = useId();
    const { total, tipos, maiores, demais, totalDemais, semCambio } = montarComposicao(ativos);

    if (total <= 0) {
        if (semCambio > 0) return <AvisoSemCambio quantidade={semCambio} anunciar={anunciarSemCambio} />;
        // Carteira com posições, todas valendo zero: não é carteira vazia.
        return (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {ativos?.length > 0
                    ? 'Suas posições não têm valor para exibir no gráfico agora.'
                    : 'Adicione ativos para ver sua composição'}
            </Typography>
        );
    }

    // Barras na mesma escala: a maior entre o maior ativo e a soma do restante.
    const escala = Math.max(maiores[0].valor, totalDemais.valor);
    const resumo = tipos.map((tipo) => `${tipo.label} ${formatPercentual(tipo.fracao)}`).join(', ');

    return (
        <Box
            data-testid="composicao-por-tipo"
            sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
                gap: '28px',
                alignItems: 'start',
            }}
        >
            {semCambio > 0 && <AvisoSemCambio quantidade={semCambio} anunciar={anunciarSemCambio} />}

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
                {/* `stroke` do SVG não aceita var(): a rosca usa a cor resolvida do tema. */}
                <Box
                    role="img"
                    aria-label={`Composição por tipo de ativo: ${resumo}. Total ${formatBRL(total)}.`}
                    data-testid="composicao-donut"
                    sx={{ display: 'flex', justifyContent: 'center' }}
                >
                    <Donut
                        segments={tipos.map((tipo) => ({
                            pct: tipo.fracao * 100,
                            color: theme.palette.tipoAtivo[tipo.tipo],
                        }))}
                        size={168}
                        thickness={18}
                        linecap="butt"
                        bg={theme.palette.lines.subtle}
                    >
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            Total
                        </Typography>
                        <Typography sx={{ ...monoSx, fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>
                            {formatBRLShort(total)}
                        </Typography>
                    </Donut>
                </Box>

                <Box
                    component="ul"
                    aria-label="Valor por tipo de ativo"
                    data-testid="composicao-legenda"
                    sx={{ ...listaSx, gap: '10px' }}
                >
                    {tipos.map((tipo) => (
                        <Box component="li" key={tipo.tipo} data-testid={`legenda-${tipo.tipo}`} sx={linhaSx}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                <Box
                                    aria-hidden="true"
                                    sx={{
                                        width: '10px',
                                        height: '10px',
                                        borderRadius: '50%',
                                        flexShrink: 0,
                                        bgcolor: `tipoAtivo.${tipo.tipo}`,
                                    }}
                                />
                                <Typography variant="body2" noWrap>
                                    {tipo.label}
                                </Typography>
                            </Box>
                            <Numeros valor={tipo.valor} fracao={tipo.fracao} />
                        </Box>
                    ))}
                </Box>

                {/* Total por extenso: a rosca mostra só o compacto. Fecha a legenda
                    com mais peso que as linhas, alinhado às mesmas colunas. */}
                <Box
                    data-testid="composicao-total"
                    sx={{ ...linhaSx, pt: '10px', borderTop: '1px solid', borderColor: 'lines.subtle' }}
                >
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        Total
                    </Typography>
                    <Typography variant="body2" sx={{ ...monoSx, fontWeight: 700 }}>
                        {formatBRL(total)}
                    </Typography>
                    <Typography variant="body2" sx={{ ...monoSx, color: 'text.secondary', textAlign: 'right' }}>
                        {formatPercentual(1)}
                    </Typography>
                </Box>
            </Box>

            <Box sx={{ minWidth: 0 }}>
                <Typography
                    id={idTitulo}
                    variant="caption"
                    component="p"
                    sx={{ m: 0, mb: '12px', color: 'text.secondary', fontWeight: 600 }}
                >
                    Maiores posições
                </Typography>
                <Box
                    component="ul"
                    aria-labelledby={idTitulo}
                    data-testid="composicao-barras"
                    sx={{ ...listaSx, gap: '14px' }}
                >
                    {maiores.map((ativo) => (
                        <LinhaAtivo key={ativo.ticker} ativo={ativo} escala={escala} />
                    ))}

                    {demais.length > 0 && (
                        <Box component="li" sx={linhaSx}>
                            <Button
                                size="small"
                                color="inherit"
                                onClick={() => setExpandido((aberto) => !aberto)}
                                aria-expanded={expandido}
                                aria-controls={idDemais}
                                endIcon={
                                    <ExpandMoreIcon
                                        sx={{ transform: expandido ? 'rotate(180deg)' : 'none' }}
                                    />
                                }
                                sx={{
                                    justifySelf: 'start',
                                    minWidth: 0,
                                    ml: '-6px',
                                    p: '2px 6px',
                                    fontWeight: 600,
                                    textTransform: 'none',
                                }}
                            >
                                Outros ({contarAtivos(demais.length)})
                            </Button>
                            <Numeros valor={totalDemais.valor} fracao={totalDemais.fracao} />
                            <Barra
                                tipo="OUTROS"
                                largura={(totalDemais.valor / escala) * 100}
                                testId="barra-outros"
                            />
                            <Box
                                component="ul"
                                id={idDemais}
                                hidden={!expandido}
                                data-testid="composicao-demais"
                                sx={{
                                    ...listaSx,
                                    gridColumn: '1 / -1',
                                    gap: '14px',
                                    pt: '8px',
                                    pl: '12px',
                                    borderLeft: '1px solid',
                                    borderColor: 'lines.subtle',
                                    '&[hidden]': { display: 'none' },
                                }}
                            >
                                {expandido &&
                                    demais.map((ativo) => (
                                        <LinhaAtivo key={ativo.ticker} ativo={ativo} escala={escala} />
                                    ))}
                            </Box>
                        </Box>
                    )}
                </Box>
            </Box>
        </Box>
    );
}
