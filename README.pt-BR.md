# dsh-context-editor

Plugin para [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) que adiciona o painel **Contexto da sessão** na lateral direita: ele lista todos os nós do contexto visível ao modelo da sessão aberta (tamanhos em tokens e caracteres, mais a pressão total de contexto), permite fatiar ou substituir o texto de um nó e — seu recurso principal — **compacta uma faixa de nós de contexto em um único nó de resumo durável**, em um clique.

Feito para sessões que crescem além da janela de contexto do modelo, quando a sumarização automática embutida pode falhar em produzir um checkpoint.

![preview](docs/preview.svg)

## Recursos

- **Lista de nós de contexto** — todos os nós da surface atual, em ordem, com tamanhos em tokens/caracteres e um trecho; o painel atualiza conforme o log da sessão muda.
- **Cabeçalho de pressão** — a pressão do lado do prompt da última requisição contra a janela de contexto (barra de porcentagem), ou uma estimativa do token meter da instalação quando ainda não há amostra de uso.
- **Fatiar / Substituir** — aparar um nó (manter N caracteres do início e do fim) ou reescrever seu texto, com prévia dos caracteres mantidos e da economia estimada de tokens antes de aplicar.
- **Compactar** — condensa uma faixa contínua de nós em um único nó de resumo:
  - lê no máximo **50% da janela de contexto** em nós — nunca o contexto inteiro de uma vez;
  - emite o evento de medição `compaction/summary` antes da substituição (o protocolo shadow-price), então a **pressão de contexto projetada cai na hora** — o recibo mostra nós substituídos e a pressão antes → depois;
  - recusa compactação com perda (se o resumo não for menor que a faixa, nada é gravado);
  - preserva o pareamento de tool calls, o nó de sistema e os limites de compactação; nunca órfã um tool call final.

Toda edição é uma operação de superfície durável no histórico — o mesmo mecanismo da compactação embutida — então o histórico da sessão continua válido e a conversa segue corretamente.

## Requisitos

- DeepSeek Harness `^0.2.3-alpha.3` (plataforma web).
- Uma sessão viva (aberta) — edição e compactação se aplicam à sessão atualmente na tela.

## Instalação

1. Clone (ou baixe) este repositório.
2. Na GUI web do DSH, abra **Plugins** → **Adicionar plugin** e selecione este diretório.
3. A aba **Contexto da sessão** aparece na lateral direita e abre automaticamente quando há uma conversa na tela.

> Se você já tem uma cópia local anterior deste painel instalada (por exemplo, criada com *Criar plugin*), remova-a primeiro — duas cópias renderizariam dois painéis.

## Uso

- **Atualizar** relê a surface; o painel também atualiza automaticamente quando o log da sessão muda.
- **Compactar** (ao lado de Atualizar) condensa os nós de contexto mais antigos em um único nó de resumo. Uma notificação informa quantos nós foram substituídos e a variação da pressão projetada.
- Nós somente leitura (nós de sistema, checkpoints de compactação, nós que quebrariam o pareamento de tool calls) mostram o motivo de não poderem ser editados.

## Observações

- As estimativas de tokens usam o estimador fixo da instalação (o mesmo do token meter), então a contabilidade shadow-price bate exatamente com a projeção de pressão.
- O plugin é majoritariamente leitor: ele nunca reescreve o log da sessão no lugar; toda mudança é uma operação de superfície adicionada com linhagem de eventos de origem.

## Comunidade

Compartilhe com a comunidade DSH: marque seu projeto no GitHub com o tópico [`dsh-plugin`](https://github.com/topics/dsh-plugin) para que outros descubram. Feedback e dúvidas são bem-vindos nas GitHub Discussions do [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness).

## Licença

[MIT](LICENSE)
