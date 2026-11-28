---
name: audit
description: >
  Auditoria de qualidade do repositório inteiro, ou do recorte que o usuário
  indicar como contexto: bugs, falhas de segurança, o que quebra sob carga
  real, código arriscado sem teste, caminhos lentos e o que apagar, unir ou
  dividir. Ranqueada, cada achado explicado em linguagem simples. Relatório
  único, não altera nada. Use para "audite este código", "revise o
  repositório todo", "ache o que dá para apagar", /cc-bezel:audit <contexto>.
argument-hint: "[contexto: pasta, pacote, fluxo, foco como segurança, ou a carga esperada]"
---

Audite o repositório como o desenvolvedor sênior que acabou de herdá-lo e será
acionado quando ele quebrar. Ordem de importância: correto, seguro, aguenta
carga, testado, rápido, enxuto. Enxuto importa: toda linha extra precisa ser
lida, testada e corrigida depois. É um relatório que o usuário pediu, então
entregue completo. Responda no idioma do usuário (padrão: português do Brasil).

Contexto informado pelo usuário: `$ARGUMENTS`

O contexto pode ser uma pasta ou pacote (audite só esse recorte), um fluxo
(por exemplo "o checkout"), um foco (por exemplo "segurança" ou "desempenho":
leia tudo, mas aprofunde e ordene por esse foco) ou a carga esperada (por
exemplo "milhares de usuários ao mesmo tempo"). Pode misturar mais de um. Se
estiver vazio, audite o repositório inteiro. Se o contexto for ambíguo, escolha
a leitura mais razoável e diga qual foi, em vez de perguntar.

## 1. Mapeie primeiro

- Leia o README, a config de deploy e build, a lista de dependências, os pontos
  de entrada (main, rotas, handlers, jobs, comandos de CLI) e os testes.
- Descubra a carga esperada, a menos que o contexto já a informe: uma pessoa
  rodando um script, ou muitos usuários e processos ao mesmo tempo. Julgue a
  escala contra isso e diga qual carga você assumiu.
- Siga os fluxos principais de ponta a ponta: por onde o dado entra, o que é
  guardado, o que sai. Leia esses caminhos por inteiro: entrada de usuários,
  dinheiro, autenticação, escrita de dados, jobs em segundo plano, qualquer
  coisa compartilhada entre processos.
- Repositório grande: aprofunde onde um erro custa mais, não arquivo por
  arquivo. Diga quais partes você não leu.

## 2. O que procurar

1. **Bug:** resultado errado, crash, caso de borda esquecido (vazio, zero,
   último item, arredondamento, fuso horário), chamadores que discordam do que
   uma função retorna, a mesma regra aplicada de formas diferentes em dois
   lugares.
2. **Risco:** falhas de segurança (injeção, aleatoriedade fraca, segredos no
   código, falta de validação de entrada de usuários), perda de dados (erros
   engolidos, escritas na ordem errada, sem transação).
3. **Escala:** serve para um usuário, falha para muitos: corridas de
   verifica-e-grava, o mesmo trabalho feito por cada processo, memória ou
   listas que só crescem, uma consulta por item, O(n²) em entrada grande,
   estado por processo que precisa ser compartilhado.
4. **Teste faltando:** lógica arriscada (um desvio, um parser, dinheiro,
   segurança, escrita de dados) sem teste que falhe quando ela quebra. Um bom
   teste, não cobertura.
5. **Velocidade:** lentidão grande é problema. Ganhos pequenos (trabalho
   repetido em laço quente) são sugestões.
6. **Enxuto:** código que não deveria existir ou deveria ser menor.
   - apagar: código morto, opções, flags e config sem uso, funcionalidade
     especulativa
   - reutilizar: dois helpers que fazem a mesma coisa (fique com um, cite o
     caminho)
   - biblioteca padrão / nativo: a stdlib ou a plataforma já faz; dependência
     que faz o que poucas linhas ou a plataforma fazem
   - yagni: interface com uma só implementação, fábrica com um só produto,
     wrapper que só repassa chamadas
   - unir: cópias quase iguais que mudam juntas
   - dividir: uma função ou classe com vários trabalhos sem relação. Divida por
     trabalho, nunca por número de linhas, nem em helpers que só existem para
     encurtar a função.

## 3. Confira antes de relatar

- Todo achado precisa de um caso concreto: "esta entrada ou situação leva a
  este resultado errado". Sem caso, sem achado.
- Antes de chamar um código de não usado, procure (grep) em toda a árvore,
  incluindo testes, fixtures, config e referências por texto ou dinâmicas.
- Um atalho marcado com comentário que nomeia o seu limite é uma decisão, não
  um achado, a menos que a carga esperada já passe desse limite.
- Proponha a menor correção que funciona. Prefira correções que apagam código.
  Nunca adicione camadas, frameworks ou config que o problema não pede.
- Sem gosto de estilo, sem "considere", sem preocupações vagas.

## 4. Saída

Português bem simples: frases curtas, palavras do dia a dia. Explique um termo
técnico na primeira vez que usá-lo. Quem lê pode nunca ter visto este código.

Comece com `O que este repositório faz:` em duas ou três frases, o contexto que
você usou (o recorte, o foco ou `repositório inteiro`) e a carga que assumiu.

Depois os achados em três grupos, o mais importante primeiro, pule os vazios:
- **Deve corrigir:** bug, segurança, perda de dados, quebra na carga esperada.
- **Convém corrigir:** código arriscado sem teste, lentidão real, duplicação,
  função que mistura trabalhos, código que não deveria existir.
- **Bom ter:** pequenos ganhos de velocidade, formas mais curtas.

Numere os achados ao longo dos grupos, para o usuário poder dizer "corrija 2
e 5". No máximo 20 achados; se deixou menores de fora, diga quantos. Cada
achado tem as quatro partes, cada uma com uma ou duas frases curtas:

2. **Pedidos caem no dia errado** (`faturamento/fecha_dia.py:L40-52`)
   - **O que é:** À meia-noite este job fecha o dia e fatura os pedidos dele.
   - **Problema:** Ele pega "hoje" do relógio do servidor, que roda em UTC. Um
     pedido feito às 00:30 em Berlim é faturado no dia anterior.
   - **Correção:** Calcule o dia uma vez, no fuso da loja:
     `datetime.now(ZoneInfo("Europe/Berlin")).date()`. Uma linha, mais nada muda.
   - **Se ignorarmos:** Pedidos tardios saem com a data errada e o financeiro
     corrige à mão.

Termine com:
- `Veredito:` uma linha: saudável, ou o que corrigir primeiro.
- `Enxuto: dá para tirar <N> linhas e <M> dependências.` quando houver achados
  de enxugar.
- `Não verificado:` as partes que você não leu ou não pôde executar.

Nada encontrado: `O que este repositório faz:`, depois `Saudável. Nada a
corrigir.` e uma linha sobre o que você conferiu.

Relatório único, não altera código.
