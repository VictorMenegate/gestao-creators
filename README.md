# Gestão de Creators

Parcerias com creators do primeiro contato ao pagamento: funil, campanhas, cupons, vendas atribuídas e comissões em uma razão que não se altera.

![Funil: os anéis mostram quanto cada creator vendeu perto do primeiro lugar, e o quadro mostra em que etapa está cada conversa](docs/inicio.png)

A loja, as pessoas, os pedidos e os valores são fictícios. Não há integração com loja, rede social ou banco: os pedidos vêm de um simulador local, e pagar um lote registra o pagamento, sem mover dinheiro.

## O que faz

- **Funil** de captação em quadro, com arrastar e soltar, aviso de conversa parada e destaque por vendas, retorno ou pedidos.
- **Ficha** com extrato, entregas, vendas, histórico de etapas, cupons e linha do tempo da comissão.
- **Campanhas** com entregas, prazos em uma trilha e revisão do conteúdo. Aprovar lança o cachê.
- **Vendas** atribuídas pelo cupom, com o motivo quando não há creator, e devolução total ou parcial com estorno.
- **Pagamentos**: saldo em aberto e liberado, valor mínimo, lote, exportação em CSV e Pix devolvido.
- **Portal** por link: a pessoa vê o próprio extrato, o cupom e as entregas, e envia o conteúdo.

![Pagamentos: saldo liberado e em aberto de cada creator contra o mínimo](docs/pagamentos.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com dados de exemplo na primeira vez. O portal de exemplo fica em `#/portal/demo-lia`.

`SENHA_EQUIPE` protege a API da equipe com usuário `equipe` e essa senha. Sem ela, quem alcança o servidor vê tudo: defina antes de expor o portal, e apague o link de exemplo na ficha da Lia.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo.

## Decisões técnicas

**Saldo é soma, nunca campo.** Comissão, estorno, cachê, ajuste e pagamento são linhas de `lancamento`, e gatilhos do banco recusam `UPDATE` e `DELETE`. Erro se corrige com outro lançamento: um Pix que volta não apaga o pagamento, entra como crédito. O custo é somar a cada leitura; com muito histórico, seria preciso um saldo de fechamento.

**A taxa é a do dia da venda.** A comissão é opt-in e tem vigências que só se acrescentam. Uma mudança começa no mínimo amanhã quando já há taxa valendo, porque uma venda de hoje pode chegar depois dela. Um pedido antigo que atrasa recebe a taxa antiga. O mesmo vale para o cupom: o código pode mudar de creator, e a venda é de quem o tinha naquele dia.

**O estorno é calculado sobre o acumulado.** Arredondar cada devolução parcial deixaria centavos sobrando. A conta é a diferença entre o estorno devido até agora e o devido antes, então devolver tudo, em quantas partes for, zera a comissão.

**Aberto e liberado são uma data no lançamento.** A comissão libera quando o mês acaba e passa a carência. A data é gravada na venda, então mudar a carência não mexe no que já existe. Devolução em período aberto abate lá dentro; em período liberado, abate do saldo atual, que pode ficar negativo e desconta das próximas comissões. Se isso acontece entre montar e pagar um lote, o pagamento é recusado até recalcular.

**O portal tem uma lista branca.** A resposta é montada campo a campo, sem cliente nem anotação interna. O token vai no cabeçalho e, na página, fica depois do `#`, fora dos logs de acesso. O banco guarda só o hash, por isso o link aparece uma vez e trocar derruba o anterior. Quem tem o link entra: não há segundo fator nem expiração.

O que ele não resolve: atribuição sem cupom (link rastreado, último clique), imposto e nota fiscal da comissão, métricas das redes, usuários e permissões na equipe. O leitor da loja só foi testado com o simulador.

## Estrutura

```
src/core/              regras puras: funil, comissão, cupom, razão, lote, entrega e destaques
src/server/servicos/   operações sobre o banco, em transação
src/server/            esquema, dados de exemplo, loja simulada e rotas (Hono + SQLite)
src/web/               telas em React
src/demo/              adaptador de banco para o navegador
tests/                 regras e API
```

Os dados de exemplo são gerados refazendo quatro meses de operação, dia a dia, pelas mesmas funções que a API usa.

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
