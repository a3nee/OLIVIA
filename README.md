# OLIVIA

Assistente pessoal. **Fase 1 (esta):** aplicação de chat local. A voz, o e-mail e o calendário vêm depois.

## App para PC (Windows)

```
npm install
npm run dist     # cria release/OLIVIA-Setup-<versão>.exe
```

Corre o instalador: fica no menu Iniciar e no ambiente de trabalho. As conversas e chaves ficam em `%APPDATA%\OLIVIA\data`.

Precisa, no PC, dos CLIs `claude` e `codex` com sessão iniciada (e do Node.js, para o `codex`).

## Atualizações

A app instalada procura releases novas no GitHub (ao abrir e de 4 em 4 horas) e mostra **Atualizar** na barra lateral. Um clique descarrega, instala e volta a abrir. As releases têm de ser públicas.

Para lançar uma versão:

```
npm version patch      # ou minor; cria o commit e a etiqueta v…
git push --follow-tags # o GitHub Actions compila e publica a release
```

## Utilização

- **Auto** (por omissão): um modelo pequeno lê o pedido e escolhe quem responde e com que qualidade. Podes sempre escolher à mão.
- Atalhos: Ctrl+N nova conversa, Ctrl+K procurar, Ctrl+B barra lateral, Esc parar.
- O botão no topo de uma conversa guarda-a como nota no Obsidian.
- **Modo de voz** (botão das barras no rodapé): diz «Olivia, …» e ela responde no chat e em voz alta. Cada pedido precisa do nome; se disseres só «Olivia», ela espera pelo pedido seguinte. Fala com a voz feminina pt-PT do Google Tradutor: precisa de internet e o texto lido é enviado ao Google.
- **Falar:** o microfone grava e o Whisper transcreve neste PC (o áudio não sai do computador). Na primeira vez descarrega o modelo, cerca de 600 MB.
- **Anexos:** o clipe permite carregar ficheiros ou uma pasta; imagens também podem ser coladas (Ctrl+V) ou arrastadas.
- **Projetos:** basta o nome; a pasta é criada em `Other Projects/OLIVIA/` na vault.
- **Comandos:** escreve `/` para os pedidos guardados; editam-se em Definições.
- **Ouvir** lê a resposta em voz alta; **com…** repete-a com outro modelo.
- **Memória** (barra lateral) mostra e edita o que a OLIVIA sabe sobre ti.
- A pesquisa procura nos títulos e no texto das mensagens.
- Fechar a janela deixa a OLIVIA junto ao relógio; Ctrl+Alt+O mostra ou esconde.

## PxPipe (poupar tokens)

Se o PxPipe estiver em `C:\pxpipe-0.14.0`, a OLIVIA arranca a sua própria instância na porta 47823 e envia por ela os pedidos de "Só chat" do Claude e do ChatGPT. Liga, desliga e vê a poupança em **Definições**. Só poupa com contexto grande e é uma compressão com perdas.

## Programar

`npm run app` abre a app sem instalar. Para ver no browser: `npm run dev:server` e `npm run dev:web` (http://localhost:5173). Testes: `npm test`. Requer Node 24 ou superior.

## Modelos

| Fornecedor | Como liga |
|---|---|
| Claude | CLI `claude` com a tua subscrição (sem chave) |
| ChatGPT | CLI `codex` com a tua subscrição (sem chave) |
| Gemini | chave gratuita do Google AI Studio |
| OpenRouter (Nemotron 3 Ultra e outros grátis) | chave do OpenRouter |
| NVIDIA Build | chave `nvapi-…` |
| Ollama / outros | qualquer API compatível com OpenAI |

Em **Definições e modelos** ligas ou desligas cada fornecedor e cada modelo, guardas chaves e usas "Procurar modelos".

## Projetos e ficheiros

Um projeto tem instruções, uma pasta de notas da vault (opcional) e uma pasta de trabalho (opcional). Com pasta de trabalho, o Claude e o ChatGPT podem **ler** ou **editar** ficheiros. O modo é escolhido em cada conversa e começa sempre em "Só chat".

## Memória

Vive no Obsidian, em `Other Projects/OLIVIA/Memória do chat/`. Os modelos podem acrescentar factos (aparece um aviso na resposta) e podes editar as notas à mão. Cada fornecedor tem a opção "pode receber as minhas notas" (desligada por omissão no OpenRouter e na NVIDIA).

## Segurança

- O servidor só escuta em `127.0.0.1` e recusa pedidos de outros sites.
- Chaves e conversas ficam na pasta de dados, em texto simples.
- Em "Só chat" os CLIs correm sem ferramentas de PC; a pesquisa web só existe neste modo.
- Claude, nos modos de ficheiros: preso à pasta do projeto, sem correr comandos.
- ChatGPT, nos modos de ficheiros: corre comandos dentro da sandbox do Codex, que limita a **escrita** à pasta do projeto mas **não garante** o limite de leitura. Usa estes modos só com pastas e conteúdos de confiança.

Se o `npm install` não trouxer o binário do Electron: `node node_modules/electron/install.js`.
