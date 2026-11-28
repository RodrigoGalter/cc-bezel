# cc-bezel

Um mod para o Claude Code que desenha uma barra logo acima do prompt:

- **Esquerda:** nome do projeto e branch ativa (`projeto  ⎇ main`). Em HEAD destacado mostra o hash curto.
- **Direita:** uso do limite de **5h** e do limite **Sem** (semanal), em percentual (verde abaixo de 70%, amarelo a partir de 70%, vermelho a partir de 90%). Fora de uma assinatura, ou antes da primeira leitura, aparece `--`.

**No celular** não há espaço acima do prompt: com um celular conectado, o mod também mostra a barra na linha de status sob o prompt e a desenha no topo da tela, no fundo (backdrop) atrás da conversa. Isso define o tema da sessão (só um tema vale por vez) e é experimental.

A branch é atualizada ao iniciar a sessão, ao fim de cada turno e a cada 5 segundos. Os percentuais são atualizados sempre que a API informa uma mudança de ponto inteiro.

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
