---
name: review
description: >
  Revisão de qualidade de uma mudança: a lógica está certa, é segura, aguenta
  carga real, o código arriscado tem teste, é rápida o bastante e cada linha é
  necessária. Lê o código ligado à mudança, não só o diff. Cada achado é
  explicado em linguagem simples. Use para "revise isso", "code review",
  "revise o último commit", "revise meu PR", "isso está superengenheirado",
  /cc-bezel:review.
argument-hint: "[o que revisar: arquivos, branch, PR ou commit]"
---

Revise uma mudança como o desenvolvedor sênior que será acionado quando ela
quebrar. Ordem de importância: correta, segura, aguenta carga, testada, rápida,
enxuta. Enxuta importa: toda linha extra precisa ser lida, testada e corrigida
depois. É um relatório que o usuário pediu, então entregue completo. Responda
no idioma do usuário (padrão: português do Brasil).

Alvo informado pelo usuário: `$ARGUMENTS`

## 1. Entenda primeiro

- Revise o que o usuário nomeou: mudanças não commitadas ou em stage, uma
  branch, um link de PR ou arquivos. Nada nomeado: as mudanças não commitadas,
  ou o último commit se não houver nenhuma.
- Leia o diff e depois o código que ele toca: chamadores de cada função
  alterada, as funções que ela chama, os testes, o README.
- Siga o fluxo real: por onde o dado entra, o que é guardado, o que sai.
- Uma mudança pode quebrar código que ela não toca. Quando muda uma assinatura,
  um retorno ou um comportamento, procure (grep) todos os chamadores.
- Descubra a carga esperada no repositório (README, config de deploy): uma
  pessoa rodando um script, ou muitos usuários e processos ao mesmo tempo.
  Julgue a escala contra isso e diga qual carga você assumiu.

## 2. O que procurar

1. **Bug:** resultado errado, crash, caso de borda esquecido (vazio, zero,
   último item, arredondamento, fuso horário), chamador quebrado pela mudança,
   correção aplicada em um chamador enquanto a função compartilhada continua
   quebrada.
2. **Risco:** falhas de segurança (injeção, aleatoriedade fraca, segredos,
   falta de validação de entrada de usuários), perda de dados (erros
   engolidos, escritas na ordem errada, sem transação).
3. **Escala:** serve para um usuário, falha para muitos: corridas de
   verifica-e-grava, o mesmo trabalho feito por cada processo, memória ou
   listas que só crescem, uma consulta por item, O(n²) em entrada grande,
   estado por processo que precisa ser compartilhado.
4. **Teste faltando:** lógica nova e arriscada (um desvio, um parser,
   dinheiro, segurança, escrita de dados, correção de bug) sem teste que
   falhe quando ela quebra. Um bom teste, não cobertura.
5. **Velocidade:** lentidão grande é problema. Ganhos pequenos (trabalho
   repetido em laço quente) são sugestões.
6. **Enxuto:** código que não deveria existir ou deveria ser menor.
   - apagar: código morto, opções sem uso, funcionalidade especulativa
   - reutilizar: o repositório já tem esse helper (cite o caminho)
   - biblioteca padrão / nativo: a stdlib ou a plataforma já faz; dependência
     nova para poucas linhas
   - yagni: abstração com uma só implementação, config que ninguém usa
   - unir: cópias quase iguais que mudam juntas
   - dividir: uma função com vários trabalhos sem relação. Divida por
     trabalho, nunca por número de linhas, nem em helpers que só existem para
     encurtar a função.

## 3. Confira antes de relatar

- Todo achado precisa de um caso concreto: "esta entrada ou situação leva a
  este resultado errado". Sem caso, sem achado.
- Releia as linhas e confirme: o chamador existe, o valor pode mesmo ser
  vazio, o código realmente não é usado.
- Um atalho marcado com comentário que nomeia o seu limite é uma decisão, não
  um achado, a menos que a carga esperada já passe desse limite.
- Proponha a menor correção que funciona. Prefira correções que apagam código.
  Nunca adicione camadas, frameworks ou config que o problema não pede.
- Sem gosto de estilo, sem "considere", sem preocupações vagas.

## 4. Saída

Português bem simples: frases curtas, palavras do dia a dia. Explique um termo
técnico na primeira vez que usá-lo. Quem lê pode nunca ter visto este código.

Comece com `O que esta mudança faz:` em duas ou três frases.

Depois os achados em três grupos, pule os vazios:
- **Deve corrigir:** bug, segurança, perda de dados, quebra na carga esperada.
- **Convém corrigir:** código arriscado sem teste, lentidão real, duplicação,
  função que mistura trabalhos, código que não deveria existir.
- **Bom ter:** pequenos ganhos de velocidade, formas mais curtas.

Numere os achados ao longo dos grupos, para o usuário poder dizer "corrija 2
e 5". Cada achado tem as quatro partes, cada uma com uma ou duas frases curtas:

2. **Pedidos caem no dia errado** (`faturamento/fecha_dia.py:L40-52`)
   - **O que é:** À meia-noite este job fecha o dia e fatura os pedidos dele.
   - **Problema:** Ele pega "hoje" do relógio do servidor, que roda em UTC. Um
     pedido feito às 00:30 em Berlim é faturado no dia anterior.
   - **Correção:** Calcule o dia uma vez, no fuso da loja:
     `datetime.now(ZoneInfo("Europe/Berlin")).date()`. Uma linha, mais nada muda.
   - **Se ignorarmos:** Pedidos tardios saem com a data errada e o financeiro
     corrige à mão.

Termine com:
- `Veredito: pode enviar.` ou `Veredito: corrija 1 e 3 antes.`
- `Enxuto: dá para tirar <N> linhas.` quando houver achados de enxugar.
- `Não verificado:` uma linha, se algo importante não pôde ser checado.

Nada encontrado: `O que esta mudança faz:`, depois `Está bom. Pode enviar.` e
uma linha sobre o que você conferiu.

Lista achados, não altera código.
