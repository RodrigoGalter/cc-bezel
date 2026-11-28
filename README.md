# cc-bezel

Um mod para o Claude Code que desenha uma barra logo acima do prompt:

- **Esquerda:** nome do projeto e branch ativa (`projeto  ⎇ main`). Em HEAD destacado mostra o hash curto.
- **Direita:** uso do limite de **5h** e do limite **Sem** (semanal), em percentual (verde abaixo de 70%, amarelo a partir de 70%, vermelho a partir de 90%). Fora de uma assinatura, ou antes da primeira leitura, aparece `--`.

**No celular** não há espaço acima do prompt: com um celular conectado, o mod também mostra a barra na linha de status sob o prompt e a desenha no topo da tela, no fundo (backdrop) atrás da conversa. Isso define o tema da sessão (só um tema vale por vez) e é experimental.

A branch é atualizada ao iniciar a sessão, ao fim de cada turno e a cada 5 segundos. Os percentuais são atualizados sempre que a API informa uma mudança de ponto inteiro.

## Comandos: revisão e auditoria

Adaptados do [ponytail](https://github.com/DietrichGebert/ponytail) (MIT, Dietrich Gebert). As skills ficam em inglês, como no original: instruções e relatório são em inglês simples. Os dois só geram um relatório e não alteram código; cada achado vem numerado, com *o que é*, *problema*, *correção* e *se ignorarmos*.

- `/cc-bezel:review [alvo]` revisa uma mudança: lê o diff e o código que ele toca, e procura bugs, riscos, problemas de escala, testes faltando, lentidão e o que dá para enxugar. Sem alvo, revisa o que está sem commit (ou o último commit).
- `/cc-bezel:audit [contexto]` audita o repositório. O **contexto** é opcional e livre: uma pasta (`src/api`), um fluxo (`o checkout`), um foco (`segurança`) ou a carga esperada (`milhares de usuários ao mesmo tempo`). Sem contexto, audita tudo.

No lado direito da faixa, antes dos limites, ficam os botões **Review** e **Audit**, nesta ordem: Review, Audit, 5h, Sem. Eles rodam as skills sem contexto.

## Usar localmente

```bash
claude --plugin-dir /caminho/para/cc-bezel
```

## Desenvolvimento

```bash
claude plugin validate .
claude plugin test .
```

O código está em `hooks/register.tsx` (um hook `ui.render` em `AbovePrompt`); o contrato dos valores guardados em `types/index.d.ts`.
