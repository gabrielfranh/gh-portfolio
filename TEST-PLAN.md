# Segurança e regressão — 13/12/2026

As dependências foram atualizadas para versões estáveis compatíveis, incluindo
TypeScript 6.0.3, ESLint 10.17.0, Vite 8.4.2 e Swiper 14.5.0.

## Resultados

- Nesta sessão: os 75 testes, lint, typecheck e build de produção passaram.
- O proprietário confirmou que todas as verificações restantes passaram no seu
  terminal, incluindo a auditoria npm e os cenários de navegador. Esses dois
  resultados foram comunicados pelo proprietário; os logs não foram recolhidos
  nesta sessão, onde rede e portas locais continuam bloqueadas.
- `git diff --check` passou.
- Os testes cobrem entradas de contacto, URLs perigosos, respostas GitHub,
  traduções, documentos privados, ícones locais, política de cabeçalhos,
  carregamento e falhas do CAPTCHA, seleção de versões compatíveis e recuperação
  de falhas do atualizador.
- Os testes do handler HTTP usam fixtures e não comprovam o comportamento do
  alojamento. Os testes de navegador simulam Google CAPTCHA, GitHub e EmailJS;
  não comprovam a entrega real de email nem a configuração desses serviços.
- Não houve publicação ou reescrita do histórico Git nesta etapa. Falta confirmar
  CAPTCHA real, configurações EmailJS, cabeçalhos e remoção dos CVs em produção.

## Cenários de navegador — execução confirmada pelo proprietário

`scripts/browser-regression.mjs` usa Chromium através de DevTools, sem dependências
npm adicionais. Os pedidos GitHub e EmailJS e a API do CAPTCHA são simulados; não envia emails reais.

1. Secções principais em desktop, ícones locais e ausência de links do CV.
2. Descrições de projetos com HTML hostil apresentadas como texto.
3. Filtro por tecnologia e navegação do carrossel.
4. Troca PT/EN.
5. Formulário inválido sem pedidos de envio.
6. Honeypot preenchido sem pedidos de envio.
7. Sucesso simulado, proteção contra envio duplicado e reset do formulário.
8. CAPTCHA ausente/expirado impede envio; erro do widget e nova tentativa.
9. Falha simulada com mensagem visível, preservação do texto e botão desbloqueado.
10. Captura de desktop.
11. Layout mobile, overflow e abertura do menu, com captura.
12. URLs dos CVs e ficheiros privados devolvem 404 no servidor de testes.
13. Cabeçalhos de segurança no servidor de testes e ausência de exceções JS.

Estas simulações não comprovam a entrega real de email, configuração do template,
limites ou CAPTCHA do EmailJS.

## Execução num ambiente com rede e portas locais disponíveis

Usar Node >=24 e Chromium/Google Chrome instalado. O script de atualização consulta
as tags `latest` e os requisitos peer dos pacotes diretos. Usa a avaliação de
intervalos do próprio npm para selecionar versões estáveis compatíveis, rejeita
prereleases, fixa versões exatas e instala com `--strict-peer-deps`, sem scripts
lifecycle, `--force` ou `--legacy-peer-deps`. Conflitos transitivos e ciclos que não
convergem continuam a bloquear a atualização para revisão. Se a resolução falhar, não altera os manifests; se a
instalação falhar, restaura os manifests, mas `node_modules` pode precisar de `npm ci`.
O lockfile é agora resolvido numa pasta temporária sem o lockfile ou `node_modules`
antigos, validado contra o manifest selecionado e só depois instalado no projeto
com `npm ci`. Falhas na resolução temporária deixam os manifests do projeto intactos;
falhas em `npm ci` restauram os manifests, mas podem alterar `node_modules`.
Uma tag estável não garante ausência de vulnerabilidades: auditar após instalar.

```sh
npm run update:stable
npm ci --ignore-scripts
npm run validate
npm run test:browser
```

Se o executável for Google Chrome, definir `CHROME_BIN=google-chrome`.
Rever as capturas em `test-results/desktop.png` e `test-results/mobile.png` e testar
manualmente teclado, foco, navegação, animações e o formulário com CAPTCHA real.
Resolver todos os erros, incompatibilidades de versões e achados da auditoria
antes de publicar. A CI está preparada para executar as verificações em cada PR.

## Alojamento e EmailJS

Confirmado pelo proprietário: `gabrielhabermann.com` está no Netlify e há acesso
ao painel EmailJS. `netlify.toml` define build `npm run build`, publicação de
`dist` e Node 24. A consulta pública da página não disponibilizou conteúdo
renderizado nem cabeçalhos suficientes para validar a publicação.

- `public/_headers` contém CSP, HSTS, proteção contra enquadramento, MIME sniffing,
  política de referrer e permissões. É gerado de `security/headers.json` no
  prebuild. Só tem efeito em alojamentos que suportam esse formato, como
  Cloudflare Pages/Netlify; noutros, aplicar a política na configuração do servidor.
- A CSP permite estilos inline usados pelo React/Swiper; scripts ficam limitados
  à própria origem e aos caminhos oficiais do CAPTCHA. As fontes Google mantêm acesso externo por CSS e fontes.
- CAPTCHA v2 integrado no código com a chave pública fornecida. O carregamento
  é partilhado entre mounts; há mensagens de carregamento/erro e nova tentativa.
  A versão compacta adapta-se ao formulário mobile. Expiração/erro limpam o token;
  cada tentativa de envio ao EmailJS força uma nova verificação. O token é enviado
  explicitamente como `g-recaptcha-response` através de `emailjs.send`.
- A chave secreta não está no código. Depois da publicação do formulário, o dono
  deve abrir o template `template_l2e6cjg` no EmailJS, separador Settings, ativar
  **Enable reCAPTCHA V2 verification**, guardar a chave secreta no painel e testar.
  Até essa ativação, um pedido direto à API pode contornar a validação no browser.
- Confirmar que `gabrielhabermann.com` está autorizado no registo reCAPTCHA Google.
  A CSP permite os caminhos oficiais de scripts, frames e ligações do CAPTCHA;
  falta confirmar o widget real e os cabeçalhos efetivos no Netlify.
- Configurar origens permitidas, destinatário fixo e limites no EmailJS. A chave
  pública pode continuar no cliente. Honeypot e throttle locais são complementos,
  podendo ser contornados por pedidos diretos ao serviço.
- Publicar apenas `dist`; nunca expor os servidores dev/preview do Vite.
- Após publicar, verificar HTTPS/cabeçalhos reais, ausência dos PDFs e de URLs
  antigos com hash, limpar caches e validar todos os cenários no site real.
- Limpar CVs do histórico remoto requer coordenação e reescrita das referências
  publicadas. Caminhos identificados: `public/documents/*Gabriel_Habermann.pdf`
  e `src/assets/documents/*Gabriel_Habermann.pdf`. Não foi feita reescrita do histórico.
