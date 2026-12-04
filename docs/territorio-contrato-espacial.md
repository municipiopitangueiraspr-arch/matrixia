# Contrato espacial do módulo Território

**Escopo:** Fase 1 — contrato espacial e responsabilidade dos dados.
**Estado:** contrato de aplicação documentado; nenhuma alteração de schema ou migração de dados executada.

## Responsabilidade por domínio

**Território** mantém o arquivo cartográfico de origem, as importações e versões, as geometrias e entidades extraídas, a inspeção das camadas e os diagnósticos de qualidade da fonte. O visualizador é uma base espacial reutilizável; ele não é o cadastro de pessoas, famílias, domicílios, atendimentos, imóveis, tributos, obras, ocorrências ou divisões operacionais das secretarias.

**Cada módulo setorial** mantém os registros, estados, regras de negócio, permissões e vínculos que pertencem ao seu serviço. Um módulo pode consultar ou selecionar uma feição do mapa, mas não deve copiar dados pessoais para a base cartográfica nem alterar dados de outro domínio. ACS/Saúde, Assistência Social, Tributação, Obras, Segurança e demais secretarias devem usar a mesma referência espacial sem transformar Território no dono de seus cadastros.

## Semântica das referências

- `municipal_lots.id` é a identidade municipal estável de lote já prevista no schema atual. A migration `20261203103000_municipal_lot_registry.sql` descreve essa identidade como independente da geometria de uma versão e `census_households.municipal_lot_id` a referencia. Esse vínculo não deve ser substituído por um UUID de importação.
- `municipal_lots.map_lot_id` aponta para uma geometria de lote. O ID de `census_map_lots` (ou da relação publicada que o código usa) pertence a uma importação/versão e não é, isoladamente, uma identidade estável para outros módulos.
- A posição de uma entidade DXF deve ser identificada para inspeção pelo par **importação + entidade** (e, quando disponível, handle e camada). O índice/handle de uma importação não é declarado aqui como chave persistente entre versões.
- Uma relação setorial que precise sobreviver à reimportação deve usar uma identidade estável aprovada — para lotes, avaliar o `municipal_lots.id` já existente — e não `census_map_lots.id`, `census_territory_map_lots.id` ou `entity_index` isoladamente.
- Ainda não foi identificado um catálogo estável de identidade para ruas, quadras, edificações, postes ou outras feições não-lote. Até que haja necessidade e contrato aprovados, essas feições são inspecionáveis por versão, mas não devem receber vínculos permanentes presumidos.

## Limites para alterações futuras

O campo `municipal_lots.id` é usado como identidade estável, mas a tabela atual também contém atributos cadastrais, status e classificação de uso. Este contrato não decide o destino desses campos. Antes da Fase 2 ou de qualquer limpeza, mapear consumidores e definir o proprietário operacional desses atributos. Não remover a tabela, sua RPC, auditoria, políticas, triggers ou FK de domicílios antes de migrar todos os consumidores.

O código atual lê versões publicadas por `census_territory_map_imports`/`census_territory_map_lots`, enquanto o preparo e as migrations também usam `census_map_imports`/`census_map_lots`. A correspondência e a canonicidade entre essas relações precisam ser verificadas no schema vivo e nas RPCs antes de qualquer DDL; este documento não presume que sejam duplicadas ou obsoletas.

A extração de pessoas/famílias/domicílios para o mapa deve ser descontinuada em favor dos fluxos dos módulos que os possuem. A classificação de uso do lote e as zonas ACS não são geometria e não pertencem ao visualizador. A remoção de suas interfaces e gravações deve ocorrer em fases controladas, após confirmar onde esses fluxos serão atendidos.

## Implementação desta fase

`client/src/components/territorySpatialContract.ts` introduz tipos separados para identidade estável, geometria versionada e entidades DXF versionadas. `createLotSpatialReference` exige o par importação/geometria quando uma geometria é informada. `IntegratedTerritoryModule` passa a carregar essa referência explícita em cada linha de lote, sem alterar o ID de linha usado pela UI nesta fase.

O carregamento cartográfico não consulta mais `census_households`, `census_families`, `census_citizens`, `census_family_members` ou `pessoa_identificadores` para compor lotes ou termos de busca. A busca se limita a identificadores e atributos cartográficos disponíveis. Isso não apaga nem migra cadastros setoriais; a remoção de outras telas e ações cadastrais permanece para as fases previstas.

Essa tipagem é o contrato inicial para a aplicação; não cria uma tabela genérica de feições, não autoriza persistir vínculos setoriais por conta própria e não altera permissões. A publicação do mapa continua sob o fluxo/RPC existente. As telas e ações cadastrais atuais permanecem temporariamente até as fases de interface e migração de responsabilidade.
