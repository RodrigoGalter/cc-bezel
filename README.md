# CC Bezel

Um mod para o Claude Code que desenha uma barra: abaixo do prompt no terminal, acima dele no celular, no desktop e no VS Code. No terminal a barra não tem botões (o ponto da tela que fica abaixo do prompt só aceita texto): use `/cc-bezel:review`, `/cc-bezel:audit` e `/bezel` (abre o painel de ferramentas):

- **Esquerda:** nome do projeto e branch ativa (`projeto  ⎇ main`). Em HEAD destacado mostra o hash curto.
- **Direita:** uso do limite de **5h** e do limite **Sem** (semanal), em percentual (verde abaixo de 70%, amarelo a partir de 70%, vermelho a partir de 90%). Fora de uma assinatura, ou antes da primeira leitura, aparece `--`.

## Ícone do cache: o tempo restante

À esquerda do limite de 5h, separado por um ponto (`·`), aparece `◷ 42m`: os minutos que faltam para o cache do prompt expirar. O tempo vem de cada requisição do modelo: a contagem recomeça quando uma requisição escreve ou lê o cache, e o tempo total (1 hora ou 5 minutos) é o da última escrita.

Antes do limite de 5h aparecem o modelo e o esforço da sessão, cada um com as quatro primeiras letras (por exemplo `opus xhig`, `sonn medi`). O esforço só é conhecido depois da primeira requisição; até lá mostra `--`.

Antes do modelo aparece o contexto, no formato `ctx 40% / 500k`: quanto da janela está preenchido e o tamanho da janela. Até a primeira resposta da sessão, o percentual mostra `--`.

| Tempo restante | Cor |
| --- | --- |
| tempo total | verde |
| metade | amarelo |
| 5 minutos (ou 1/4 do total, se o cache for de 5 minutos) | vermelho |
| zero | cinza (`◷ 0m`) |

As cores se misturam de forma contínua entre esses pontos, sem saltos. Sem nenhuma requisição ainda, aparece `◷ --` em cinza.

A branch é atualizada ao iniciar a sessão, ao fim de cada turno e a cada 5 segundos. Os percentuais são atualizados sempre que a API informa uma mudança de ponto inteiro.

## Comandos: revisão e auditoria

Adaptados do [ponytail](https://github.com/DietrichGebert/ponytail) (MIT, Dietrich Gebert; o aviso de licença está em [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES)). As skills ficam em inglês, como no original: instruções e relatório são em inglês simples. Os dois só geram um relatório e não alteram código; cada achado vem numerado, com *o que é*, *problema*, *correção* e *se ignorarmos*.

- `/cc-bezel:review [alvo]` revisa uma mudança: lê o diff e o código que ele toca, e procura bugs, riscos, problemas de escala, testes faltando, lentidão e o que dá para enxugar. Sem alvo, revisa o que está sem commit (ou o último commit).
- `/cc-bezel:audit [contexto]` audita o repositório. O **contexto** é opcional e livre: uma pasta (`src/api`), um fluxo (`o checkout`), um foco (`segurança`) ou a carga esperada (`milhares de usuários ao mesmo tempo`). Sem contexto, audita tudo.

No lado direito da faixa, entre os limites e o botão de menu, ficam os botões **Review** e **Audit**, nesta ordem: cache, 5h, Sem, Review, Audit, ≡. Eles rodam as skills sem contexto. Se um botão não conseguir rodar a skill, uma mensagem rápida mostra o erro. Se a sessão foi aberta antes de as skills existirem, reinicie a sessão.

## Menu (≡)

O botão **≡** no fim da barra abre um painel com mais ferramentas. A primeira é **STE Mode** (ASD-STE100), que roda `/cc-bezel:ste-dev`.

- `/cc-bezel:ste-dev [texto ou assunto]` escreve em comunicação técnica simplificada (STE-Dev, 80% do ASD-STE100): frases curtas, voz ativa, uma ideia por frase, termos consistentes e verbos no imperativo. Sem texto nem assunto, vale para as respostas seguintes até você pedir para parar. Se outra skill exigir um idioma, como `audit` e `review`, o idioma dela vence.

No painel, o botão **STE Mode: always off/on** liga o modo automático: as regras entram em toda resposta, em todas as sessões, até você desligar no mesmo botão. A escolha fica guardada entre sessões e vale a partir do próximo prompt.

## Instalar

No prompt do Claude Code:

```
/plugin install cc-bezel --marketplace RodrigoGalter/cc-bezel
```

Em um terminal:

```bash
claude plugin install cc-bezel --marketplace RodrigoGalter/cc-bezel
```

No app desktop, onde `/plugin` não roda: clique em + ao lado da caixa de texto, depois em Plugins, "Add marketplace" com `RodrigoGalter/cc-bezel`, e então "Add plugin". O instalador lê a branch padrão do repositório.

## Usar localmente

```bash
claude --plugin-dir /caminho/para/cc-bezel
```

## Desenvolvimento

```bash
claude plugin validate .
claude plugin test .
```

O código está em `hooks/register.tsx` (hooks `ui.render` em `AbovePrompt` e `StatusLine`); o contrato dos valores guardados em `types/index.d.ts`.
