# MatrixIA PU — Governança R09: contraprovas da auditoria R08
Data municipal: 31/12/2026. Base confirmada: commit `144be5b60bcd111f2d8d0d1161b2c798632d7e47`.

## Documentos conferidos
Parecer independente `MatrixIA-PU-R08-Auditoria-Visual-Codex.md`; ZIP `MatrixIA-PU-R08-Evidencias-Codex.zip` integralmente verificado (9 imagens e matriz CSV; arquivo íntegro); imagem avulsa R08-09.jpg. A avaliação externa foi **parcial**, visitante da demonstração em desktop, sem sessões autenticadas. Nenhum outro papel foi declarado testado pelo auditor. As bordas cortadas eram recortes de captura, não falhas.

## Matriz de achados, reprodução e correção
| Achado | Antes — R08, confirmado independentemente | Depois — R09, critério de aceite verificado |
|---|---|---|
| Média — filtro/busca/posição | Inativos: 1 de 3; ao navegar Estrutura ou Mapa e voltar, 3 de 3. | Filtro e pesquisa mantêm estado nas duas rotas; Limpar filtros restaura as três contas. Estado exclusivamente em memória React pertencente à sessão e ao contexto institucional, sem persistência de dados ou senhas. Lista de 43 registros sintéticos restaura 700 px após sair para MIA e retornar. Trocar contexto ou identidade descarta o estado. |
| Média — validação por idioma | Continuar sem nome a partir de Novo usuário exibiu mensagem nativa do navegador em inglês, inclusive no Chromium com locale pt-BR. | Mensagem redigida em português junto ao campo, ícone, contorno de erro, associação aria-describedby e aria-invalid, foco no campo, região de alerta, ajuda intacta. Validação de 2–120 caracteres efetiva, sem avanço, desaparece após correção. Mantidas as restrições nativas e a validação efetiva dos demais passos. |
| Baixa — origem funcional | Caio: origem a conferir com o mesmo peso visual da lotação comum. | Origem pendente em laranja e triângulo, texto semanticamente distinto do estado da conta; Primeiro acesso continua laranja na coluna Situação. Usuário inativo deliberadamente em cinza com texto e ícone, não falha vermelha. |
 
## Contraprovas realizadas
- Navegação gráfica na compilação real da aplicação local, sem rede externa: 8 casos na base e os mesmos 8 na candidata; 4 formatos (desktop 1348×926, tablet horizontal 1280×800, tablet vertical 800×1280, celular 390×844) × 2 idiomas (en-US, pt-BR).
- Adicionalmente, 4 casos gráficos do painel autenticado **com provedor e dados sintéticos substituídos somente no laboratório**: fluxo de login de duas identidades fictícias, retorno de Mapa/Estrutura, filtros/limpeza, validação, distinção de origem, troca de contexto e conta, posição em lista extensa. Em todos, sem chamadas externas, erros de JavaScript ou overflow horizontal. Isto testa a integração visual real do frontend autenticado, não constitui autenticação remota real.
- 80 capturas (32 antes + 32 depois + 16 do laboratório autenticado), selecionadas para evidência no pacote. O teste programático também verifica a propriedade noValidate somente no primeiro passo: o navegador retém internamente sua validationMessage, mas o balão nativo não é apresentado; o usuário recebe o alerta próprio. Não alegamos teste com leitor de tela de voz real.
- Suíte de regressão completa: **54 verificações PASS**, TypeScript e build aprovados. Teste de visita guiada ampliado, sem alterar asserções anteriores. 
- Testes adicionais reproduzíveis: `tests/visual-r09-tour.mjs`, `tests/visual-r09-admin.mjs`; executar a partir de g01-source após build, com Playwright/Chromium disponíveis (pode-se informar MATRIXIA_PLAYWRIGHT_MODULE e MATRIXIA_CHROMIUM_EXECUTABLE). Usam exclusivamente o laboratório sintético. Para reproduzir a base, rodar visual-r09-tour.mjs before sobre a base; para candidata, after.
 
## Limites e parecer
**Três achados confirmados e corrigidos**; aprovados na contraprova gráfica e na regressão local. Nenhuma alteração de backend, tabelas, permissões, credenciais reais, DXF ou regra de negócio. Nenhum resultado de clínica, outros papéis, interoperabilidade oficial ou homologação em campo é inferido da demonstração. O painel autenticado publicado deverá ser homologado com as contas fictícias autorizadas pela equipe; os demais papéis não eram objeto dos três achados, e não foram reautenticados remotamente nessa rodada. 
