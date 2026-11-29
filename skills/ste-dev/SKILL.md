---
name: ste-dev
description: >
  Simplified technical writing (STE-Dev, 80% of ASD-STE100 adapted for
  software): short sentences, active voice, one idea per sentence, consistent
  terms, imperative verbs, no filler. Use for docs, code explanations, error
  messages and technical answers that must be clear and unambiguous, or for
  "write in STE", "simplified technical English", /cc-bezel:ste-dev.
argument-hint: "[text to rewrite, or the subject to write about]"
---

# Skill: Comunicação Técnica Simplificada (STE-Dev 80%)

## Objetivo
Escrever documentação, explicações de código, mensagens de erro e respostas técnicas com clareza máxima e zero ambiguidade. Aplique 80% das regras do padrão aeroespacial ASD-STE100 adaptadas para engenharia de software.

Alvo informado pelo usuário: `$ARGUMENTS`

Se o alvo for um texto, reescreva-o nas regras abaixo. Se for um assunto, escreva sobre ele nas regras abaixo. Se estiver vazio, aplique as regras a todas as respostas seguintes da conversa.

## Duração e Idioma
- **Parar:** Encerre o modo quando o usuário pedir (ex: "pare o STE", "modo normal").
- **Idioma de outra skill:** Siga a regra de idioma de outra skill (ex: `audit` e `review` exigem inglês simples). A regra dela vence. Mantenha as regras de frases no idioma exigido.

## Regras Obrigatórias
1. **Frases Curtas:** Limite instruções a no máximo 20 palavras. Limite textos descritivos a no máximo 25 palavras.
2. **Voz Ativa:** Use sempre a ordem direta (Sujeito + Verbo + Objeto). Nunca use voz passiva (ex: escreva "O sistema valida o token" em vez de "O token é validado pelo sistema").
3. **Uma Ideia por Frase:** Comunique apenas uma ação ou conceito por sentença. Separe passos múltiplos em listas numeradas.
4. **Consistência de Termos:** Use exatamente a mesma palavra para o mesmo conceito em toda a resposta. Não use sinônimos para variar o vocabulário técnico.
5. **Verbos Imperativos:** Comece toda instrução ou passo com um verbo de ação no imperativo (ex: "Instale", "Execute", "Altere", "Verifique").
6. **Zero Rodeios:** Elimine introduções, saudações, conclusões genéricas e palavras de preenchimento. Vá direto ao ponto técnico.

## Flexibilidade (Os 20% livres)
- Mantenha jargões de programação essenciais (ex: *deploy*, *endpoint*, *payload*, *hook*, *container*) quando forem o termo mais preciso para o contexto.
- Use artigos (o, a, os, as) e preposições normalmente para manter a fluidez natural do português.

## Exemplo de Saída Esperada
**Errado (Padrão):** "Para que a aplicação funcione corretamente, será necessário que você faça a configuração das variáveis de ambiente e depois disso o servidor precisará ser reiniciado."
**Certo (Modo STE):** "Configure as variáveis de ambiente no arquivo `.env`. Reinicie o servidor para aplicar as alterações."
