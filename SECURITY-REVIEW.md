# Revisão de segurança — 12/12/2026

Estado atualizado da implementação e execuções: [TEST-PLAN.md](TEST-PLAN.md).
As dependências foram atualizadas e instaladas em 13/12/2026. Testes, lint,
typecheck e build passaram nesta sessão. O proprietário confirmou a aprovação
da auditoria npm e dos testes de navegador no seu terminal. Os achados abaixo registam as versões
anteriores e não são uma auditoria das novas versões.

Revisão estática do código, ficheiros públicos, configurações e versões do
`package-lock.json`, com consulta a avisos públicos. Não é uma auditoria completa
das dependências nem um teste de intrusão ao site em produção. As versões
assinaladas abaixo descrevem o estado anterior à atualização.

## Alterações efetuadas

- Removidos os botões de download, traduções e estilos do CV.
- Removidos os PDFs em português e inglês de `public/documents`, impedindo a sua
  inclusão nos próximos builds a partir desta árvore de trabalho.
- Adicionadas regras ao `.gitignore` para `.env`, `.env.*` (exceto `.env.example`)
  e PDFs em `public/documents`.
- Desativados os logs de debug do i18next no build de produção.

O `.gitignore` evita inclusão acidental no Git; não impede o Vite de publicar
ficheiros colocados em `public`. Não guardar documentos privados nessa pasta.

## Achados prioritários

| Prioridade | Evidência | Impacto e ação pendente |
| --- | --- | --- |
| Alta — privacidade | CVs presentes no histórico Git, incluindo caminhos antigos em `src/assets/documents` | Publicar a remoção, eliminar os objetos antigos no alojamento e invalidar caches. Se o repositório estiver público, os commits antigos também podem permitir o download. Planear a limpeza do histórico e das referências remotas com coordenação dos colaboradores. |
| Alta — dependência de produção | `swiper@11.2.6` está na faixa afetada por GHSA-hmx5-qpq5-p643 | O aviso upstream classifica a poluição de protótipo como crítica. Atualizar para uma versão corrigida, pelo menos 12.1.2, e validar o carrossel. O portfolio usa opções fixas; não foi encontrado um caminho de entrada de opções controladas por visitantes. A presença da versão afetada não demonstra exploração remota neste site. |
| Alta — ambiente de desenvolvimento | `vite@6.3.6` está na faixa afetada por GHSA-p9ff-h696-f583 | Pode expor ficheiros arbitrários pelo WebSocket quando o servidor de desenvolvimento é exposto à rede. Não há `--host` nem `server.host` no projeto. Atualizar para uma versão mantida e corrigida, auditando novamente a árvore completa; 6.4.2 corrige este aviso específico, mas não todos os avisos posteriores. Publicar apenas os ficheiros de `dist`, sem usar o servidor dev/preview como servidor público. |
| Média no contexto deste projeto — ferramentas | `js-yaml@4.1.0`, dependência transitiva de desenvolvimento via ESLint | Afetado por poluição de protótipo (GHSA-mh29-5h37-fv8m) e consumo excessivo de CPU (GHSA-2883-xcg3-v3hh, severidade upstream alta). A exploração exige YAML não confiável; não foi encontrado processamento de YAML de visitantes. Atualizar a árvore de ferramentas para resolver pelo menos 4.3.2 na linha 4.x e executar nova auditoria. |

Os PDFs continuam recuperáveis no histórico local. Não foi feita reescrita do
histórico nem publicação. Cópias já descarregadas por terceiros não podem
ser revogadas pela remoção do ficheiro.

## Pontos a verificar na configuração externa

- **EmailJS:** a chave no frontend é uma chave pública, conforme o modelo do
  serviço; não foi tratada como uma credencial privada exposta. O formulário
  integra agora CAPTCHA v2 no código; a ativação da verificação no template ainda
  precisa de ser confirmada. As validações apenas no browser podem ser contornadas. Verificar
  a allowlist de origens, CAPTCHA e limites no painel EmailJS, bem como um
  destinatário fixo no template. Essas configurações não estão acessíveis no
  repositório; não foi confirmado que o serviço permita abuso. O campo oculto
  `_captcha=false` foi removido e o token é enviado explicitamente ao EmailJS.
- **Script externo corrigido:** removido o kit remoto Font Awesome e substituído
  por SVGs locais com licença. Política CSP preparada; aplicação no alojamento
  ainda precisa de ser confirmada.
- **Produção:** HTTPS, CSP, HSTS, proteção contra enquadramento, caches, objetos
  antigos e disponibilidade dos URLs dos CVs não foram verificados no servidor.

## Verificações e limitações

- Não restam referências de download do CV em `src` ou `public`, nem PDFs na
  pasta pública. Os JSONs de tradução continuam válidos.
- A procura por padrões comuns de tokens e chaves privadas nos ficheiros atuais
  de texto não encontrou correspondências. Uma procura adicional por esses padrões no histórico alcançável também não
  encontrou correspondências; não houve análise de metadados de imagens.
- Não foram encontrados `dangerouslySetInnerHTML`, `innerHTML` ou `eval` no
  código da aplicação. Isso não garante ausência de XSS.
- `git diff --check` passou.
- A auditoria e os testes de navegador não puderam executar nesta sessão por
  restrições de rede/portas. Após instalar as dependências, os 75 testes, lint,
  typecheck e build passaram aqui; o proprietário confirmou que as verificações
  restantes também passaram no seu terminal. Ver [TEST-PLAN.md](TEST-PLAN.md).

## Fontes

- [Swiper: GHSA-hmx5-qpq5-p643](https://github.com/nolimits4web/swiper/security/advisories/GHSA-hmx5-qpq5-p643)
- [Vite: GHSA-p9ff-h696-f583](https://github.com/vitejs/vite/security/advisories/GHSA-p9ff-h696-f583)
- [js-yaml: GHSA-mh29-5h37-fv8m](https://github.com/advisories/GHSA-mh29-5h37-fv8m)
- [js-yaml: GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh)
- [EmailJS: chave pública](https://www.emailjs.com/docs/faq/is-it-okay-to-expose-my-public-key/)
- [EmailJS: prevenção de abuso](https://www.emailjs.com/docs/faq/does-emailjs-expose-my-account-to-spam/)
