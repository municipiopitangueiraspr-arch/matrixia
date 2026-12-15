# Onda 3 — validação autenticada e benchmark

**Data:** 15/12/2026  
**Projeto:** Inteligência Municipal (`qgkjnzcqjhhqdgxmvtew`)  
**Sessão:** usuário municipal autenticado `ti@pitangueiras.pr.gov.br`  
**Método:** chamadas HTTP reais ao endpoint REST RPC do Supabase, usando a sessão já autenticada no frontend. O token não foi registrado neste documento.

## Validação de autorização

A chamada autenticada a `compras_mesa_resumo()` retornou HTTP 200. A resposta observada incluiu `approvals=2`, `drafts=0`, `receipts=5` e `total_items=930`.

A execução administrativa sem sessão municipal havia retornado `42501 Usuário não autorizado`, confirmando que as RPCs não estão abertas para consultas anônimas ou administrativas fora do contexto municipal.

## Contagens server-side autorizadas

As seis chamadas a `compras_onda3_pagina()` foram executadas com `p_page=1`, `p_page_size=100`:

| Recurso | Total autorizado | Linhas na página 1 | Páginas |
|---|---:|---:|---:|
| Atas | 161 | 100 | 2 |
| Itens | 930 | 100 | 10 |
| Pedidos | 9 | 9 | 1 |
| Reservas | 6 | 6 | 1 |
| Entregas | 5 | 5 | 1 |
| Ocorrências abertas | 0 | 0 | 1 |

As contagens administrativas brutas do banco eram 162 atas, 931 itens e 1 ocorrência, além de 9 pedidos, 6 reservas e 5 entregas. A diferença de uma ata, um item e uma ocorrência corresponde ao escopo municipal efetivamente autorizado na sessão autenticada; não foi tratada como erro de paginação.

## Benchmark 10×

Foram realizadas dez chamadas sequenciais por recurso, totalizando 60 consultas reais. Para cada série foram registrados mínimo, mediana, p90 e máximo em milissegundos no navegador autenticado.

| Recurso | Mínimo | Mediana | P90 | Máximo |
|---|---:|---:|---:|---:|
| Atas | 167,9 ms | 360,1 ms | 428,4 ms | 484,0 ms |
| Itens | 169,7 ms | 320,0 ms | 379,9 ms | 458,3 ms |
| Pedidos | 115,3 ms | 170,5 ms | 327,6 ms | 332,5 ms |
| Reservas | 138,6 ms | 278,3 ms | 304,6 ms | 310,1 ms |
| Entregas | 109,8 ms | 138,0 ms | 260,5 ms | 303,7 ms |
| Ocorrências abertas | 111,2 ms | 138,1 ms | 306,0 ms | 349,2 ms |

## RPC de detalhe operacional

A nova `compras_onda3_detalhe_pedido(46)` foi chamada dez vezes na mesma sessão e retornou HTTP 200 em todas as execuções. O pedido retornado continha:

- 1 item;
- 1 reserva;
- 1 entrega;
- 0 ocorrências.

Tempos: mínimo 117,3 ms; mediana 275,8 ms; p90 303,3 ms; máximo 356,2 ms.

## Limitações

O benchmark mede a latência observada entre o navegador autenticado e o Supabase, em uma única sessão e uma única região de execução. Não é um teste de carga concorrente. A contagem não autenticada do canal administrativo não deve ser usada para validar dados municipais, pois a própria RPC bloqueia esse contexto.
