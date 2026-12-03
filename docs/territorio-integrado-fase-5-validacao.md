# Território Integrado — Fase 5: testes e revisão

**Data:** 03/12/2026
**Branch:** `feature/territorio-integrado-dxf-visual`
**Escopo:** testes locais da tela Lotes e regressões da aba Mapa territorial. Nenhuma publicação ou alteração remota foi realizada.

## Implementação

- Adicionado `jsdom` 25.0.1 como única dependência nova de teste. O Vitest continua executando os testes existentes em Node; somente os dois arquivos de interação usam `jsdom`. O plugin React já presente no projeto foi habilitado no Vitest para manter a transformação JSX alinhada ao build.
- Criado um conjunto de fixtures sintéticas com dois lotes poligonais distintos, lote sem geometria, lote sem rótulo com geometria degenerada, versão publicada simulada, vias, edificações, ponto, camada desconhecida e entidade exclusiva de rascunho. As coordenadas e identificadores são inventados.
- Adicionados testes da workspace para seleção Lista↔Mapa, dossiê, enquadramento, rolagem interna, busca com resultado/sem resultado/limpeza sem perder foco, estados de geometria indisponível, carregamento/ausência/erro de camadas, visibilidade de overlays, uma parada de Tab no mapa, setas/Enter/Espaço e estilo de foco visível.
- Adicionados testes da aba Mapa territorial para seleção múltipla, “Selecionar resultados” e “Limpar seleção”. Outro cenário fornece um DRAFT sintético e entidades associadas, mas nenhuma versão publicada; verifica que o módulo não consulta a tabela de entidades DXF como substituto.
- A suíte de componentes bloqueia `fetch` e `XMLHttpRequest`. O módulo territorial importa um cliente Supabase mockado que responde somente com fixtures sintéticas; os testes não alcançam Supabase real, Pages ou qualquer serviço externo.

## Arquivos da Fase 5

- `client/src/components/IntegratedLotsWorkspace.test.tsx`
- `client/src/components/IntegratedTerritoryModule.test.tsx`
- `client/src/components/fixtures/integratedLotsFixtures.ts`
- `client/src/lib/mapLogic.test.ts` — acrescentados testes de seleção múltipla, limpeza e seleção espacial; o arquivo contém 12 testes no total.
- `vitest.config.ts`
- `package.json` e `pnpm-lock.yaml`

O redesenho e os arquivos de produção das Fases 0–4 já estavam modificados na branch antes desta etapa; a Fase 5 não alterou a interface nem as folhas de estilo de produção.

## Validações técnicas

| Verificação | Resultado |
|---|---|
| `pnpm check` | Passou. |
| `pnpm test` | Passou: 18 arquivos, 114 testes. |
| `pnpm build:static` | Passou. |
| `git diff --check` | Passou. |

O build mantém o aviso de chunk principal acima do limite padrão de 500 kB: `index-*.js` com 2.226,15 kB minificados (588,08 kB gzip). Também foram emitidos avisos não bloqueantes dos testes de plataforma porque `MANUS_OAUTH_API_URL` não está configurada no ambiente de teste; os testes correspondentes passaram.

## Revisão visual e viewport

A matriz abaixo é a validação visual registrada na Fase 4. Foi reutilizada nesta etapa porque a Fase 5 não mudou HTML/CSS nem o comportamento visual de produção; a matriz não foi reexecutada em um navegador durante esta rodada.

| Largura CSS | Zoom 100% | Zoom 125% |
|---:|:---:|:---:|
| 1440 px | Validado na Fase 4 | Validado na Fase 4 |
| 1280 px | Validado na Fase 4 | Validado na Fase 4 |
| 1024 px | Validado na Fase 4 | Validado na Fase 4 |
| 768 px | Validado na Fase 4 | Validado na Fase 4 |
| 430 px | Validado na Fase 4 | Validado na Fase 4 |
| 390 px | Validado na Fase 4 | Validado na Fase 4 |

Os testes de interação desta fase são headless. `jsdom` não mede layout real: dimensões do viewport cartográfico e retângulos de rolagem são simulados para verificar a lógica de enquadramento e que o scroll seja limitado à lista. Uma inspeção visual remota/autenticada do Pages não foi feita.

## Limites e segurança de dados

- A validação do vínculo publicado/rascunho usa somente o mock local do cliente; não prova o conteúdo ou a configuração atual do banco remoto.
- Nenhum mapa real ou DXF foi importado; nenhum dado de negócio foi consultado ou modificado.
- Não foram alteradas tabelas, migrations, SQL, RPCs, policies/RLS, regras de outros módulos ou cadastros municipais.
- Não houve commit, push ou publicação. Todas as mudanças permanecem locais.
