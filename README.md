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
- **Modo de voz** (botão das barras no rodapé): diz «Olivia, …» e ela responde no chat e em voz alta. Cada pedido precisa do nome; se disseres só «Olivia», ela espera pelo pedido seguinte. Começa a falar enquanto ainda escreve, e podes interrompê-la com «Olivia, para» ou com um novo pedido. Fala com a **F07**, uma voz feminina de Lisboa gerada no próprio computador (a primeira utilização descarrega 41 MB; há outras em **Definições → Voz**; até lá usa a do Google Tradutor, e o texto lido é enviado ao Google).
- **Falar:** o microfone grava e a transcrição é feita neste PC, com um modelo afinado para português que não precisa de placa gráfica (o áudio não sai do computador). Na primeira vez descarrega o modelo, cerca de 900 MB. Em **Definições → Voz** escolhes o microfone, vês o que ela percebe e ensinas-lhe palavras.
- **Anexos:** o clipe permite carregar ficheiros ou uma pasta; imagens também podem ser coladas (Ctrl+V) ou arrastadas.
- **Projetos:** basta o nome; a pasta é criada em `Other Projects/OLIVIA/` na vault.
- **Comandos:** escreve `/` para os pedidos guardados; editam-se em Definições.
- **Ouvir** lê a resposta em voz alta; **com…** repete-a com outro modelo.
- **Aparência:** tema claro, escuro ou o do Windows, e a cor de destaque (Azeitona, Mar, Coral, ou Preto e branco), em Definições → Geral.
- **Memória** (barra lateral) mostra e edita o que a OLIVIA sabe sobre ti.
- A pesquisa procura nos títulos e no texto das mensagens.
- Fechar a janela deixa a OLIVIA junto ao relógio; Ctrl+Alt+O mostra ou esconde.
- **Ilha** — encosta o rato ao topo do ecrã, ou Ctrl+Alt+I: horas, tempo, temporizadores, foco, notas e música. O aspeto muda-se em Definições → Ilha.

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

## Acesso ao computador

No seletor junto à caixa de texto: **Só chat** (sem acesso), **Perguntar antes** (pede autorização para alterar ou executar), **Automático** (age sozinho e pergunta pelo arriscado) e **Acesso total** (faz tudo sem perguntar). Só Claude e ChatGPT; o ChatGPT não sabe pedir autorização, por isso em "Perguntar antes" só lê. Com um projeto, começa na pasta do projeto; sem projeto, na tua pasta pessoal.

## Memória

Vive no Obsidian, em `Other Projects/OLIVIA/Memória do chat/`. Os modelos podem acrescentar factos (aparece um aviso na resposta) e podes editar as notas à mão. Cada fornecedor tem a opção "pode receber as minhas notas" (desligada por omissão no OpenRouter e na NVIDIA).

## Segurança

- O servidor só escuta em `127.0.0.1` e recusa pedidos de outros sites.
- Chaves e conversas ficam na pasta de dados, em texto simples.
- Em "Só chat" os CLIs correm sem ferramentas de PC; a pesquisa web só existe neste modo.
- Claude, nos modos de ficheiros: preso à pasta do projeto, sem correr comandos.
- ChatGPT, nos modos de ficheiros: corre comandos dentro da sandbox do Codex, que limita a **escrita** à pasta do projeto mas **não garante** o limite de leitura. Usa estes modos só com pastas e conteúdos de confiança.

Se o `npm install` não trouxer o binário do Electron: `node node_modules/electron/install.js`.

## Plugins e Artifacts

Na barra lateral: **Plugins** liga e desliga o que a OLIVIA sabe fazer (Gmail, Calendar, Drive, GitHub, Notion, meteorologia, Wikipédia, Spotify, YouTube, Maps, WhatsApp e skills); **Artifacts** junta as páginas, o código e as imagens criados nas conversas, com pré-visualização isolada.

## Assistente

Pede por escrito ou por voz; configura-se em **Definições**.

- **Lembretes e rotinas** — «lembra-me às 18h de ligar ao João»; um pedido que corre sozinho (por exemplo o resumo da manhã). Só com a app aberta (fechar a janela deixa-a junto ao relógio).
- **Computador** — abrir aplicações e páginas, volume, música e bloquear (só Windows).
- **Ecrã** — «o que quer dizer este erro?».
- **E-mail e calendário** — Gmail e Google Calendar, com um cliente OAuth teu. Enviar e criar pede confirmação.
- **Documentos** — procura em PDF, Word e texto de uma pasta.
- **Atalho** — Ctrl+Alt+J para falar sem dizer «Olivia»; um ponto no canto mostra o estado quando a janela não está à frente.
- **Arranque** — abre com o Windows, escondida junto ao relógio (pode desligar-se).
- **O que copiaste** — «traduz o que copiei».
- **E-mails importantes** — aviso quando chega um das pessoas que escolheres.
- **Vigiar** — «avisa-me quando saírem os bilhetes»; pesquisa na web de tempos a tempos.
- **Imagens** — «cria uma imagem de…», com o FLUX.2 Klein na Cloudflare Workers AI (gratuito até um limite diário; liga-se na página Plugins) ou, de reserva, no NVIDIA Build (a descrição é enviada a esses serviços).
- **Telemóvel** — desligado por omissão; só conversa e lembretes, sem cifra (rede de casa ou Tailscale).

## Licença

GPL-3.0-or-later (ver `LICENSE`). Inclui o [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0), usado para a pronúncia.

A voz [Dii](https://huggingface.co/Phoonnx/pipertts_pt-PT_dii) não é distribuída com a app: é descarregada pelo utilizador e tem a licença CC BY-NC-ND 4.0 (só uso não comercial).

O reconhecimento de fala usa o [Parakeet TDT afinado para português](https://huggingface.co/OpenVoiceOS/yuriyvnv-parakeet-tdt-0.6b-pt-onnx) (CC BY 4.0, a partir de um modelo da NVIDIA), também descarregado na primeira utilização.

A voz F07 é a [tiny-voca PT-PT](https://github.com/joseruimemory/tiny-voca-pt-pt), de José Rui (Apache-2.0; as tabelas de grafia, derivadas dos dicionários Natura da Universidade do Minho, têm a MPL 1.1). Os avisos estão em `server/lisboa/`. O modelo, 41 MB, é descarregado na primeira utilização.
