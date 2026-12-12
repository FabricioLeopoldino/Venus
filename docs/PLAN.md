# Plano do HoloDesk (assistente tipo Jarvis)

Princípio: cada capacidade nova é um módulo com risco declarado. Leitura é livre dentro da allowlist; escrita/ação exige confirmação humana.

| # | Fatia | Estado | Critério de aceite |
|---|-------|--------|--------------------|
| 0 | Painel, cartões, gestos, chat DEMO, backend com 2 ferramentas | feito | testes + navegador |
| 1 | Voz opt-in + personalidade | feito | "falando" só com áudio real |
| 2 | Rosto expressivo (olhar segue a mão/mouse, piscar, boca, humor) | feito (placeholder) | funções puras testadas; `.glb` com morph targets ARKit é suportado mas NÃO testado |
| 3 | Sugestões proativas, só leitura (`/api/insights`) | feito | regras determinísticas testadas; sem IA, sem ação |
| 4 | Memória de conversa na sessão | próxima | decidir com o dono o que pode ser guardado e por quanto tempo |
| 5 | Agente local para o Mac (3 ações, confirmação, PARAR) | feito; as 3 ações e as recusas validadas no Mac real; falta testar a tela do painel | usar "Ações no Mac" no navegador |
| 6 | Adaptador real do Tracker, Claude LIVE, agenda | pendente | exige acesso/decisões do dono |

## Fatia 5: agente local (design, sem código ainda)
Um navegador não controla o PC. Precisa de um processo local separado (`agent/`), ligado só em 127.0.0.1, com:
1. **Allowlist fechada** de ações (ex.: abrir URL, abrir pasta, criar nota). Nada de shell livre.
2. **Confirmação a cada ação** na UI, mostrando exatamente o que vai acontecer; sem "aprovar tudo".
3. **Token local** entre painel e agente; origem checada (anti-CSRF).
4. **Log** de cada ação e botão de parada imediata.
5. Texto vindo de e-mail/documento nunca vira ação sozinho (injeção de prompt).
Decisões que faltam do dono: quais ações entram primeiro e em qual sistema operacional.
