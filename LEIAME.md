# Entregas do Dia

App para cadastrar os pedidos do dia, organizar a melhor ordem de entrega e gerar o relatório em PDF no fim do expediente.

É um **PWA** (Progressive Web App): um site que se instala no celular como se fosse um aplicativo. Funciona em Android, iPhone e computador, e não precisa de loja de apps.

**Endereço publicado:** https://heberholanda01.github.io/entregas/ (GitHub Pages, repositório `HeberHolanda01/entregas`).

**Tudo gratuito, sem chave e sem cartão.** Os mapas, a busca de endereços e o cálculo das rotas usam serviços abertos do OpenStreetMap.

---

## 1. O que tem nesta pasta

| Arquivo | Para que serve |
|---|---|
| `index.html` | A estrutura das telas (formulário, rota, relatório, ajustes) |
| `style.css` | O visual (cores, tamanhos, modo escuro) |
| `app.js` | Toda a lógica, comentada e dividida em 8 partes |
| `manifest.json` | Nome, ícone e cores para instalar no celular |
| `sw.js` | Guarda os arquivos no aparelho para abrir mesmo com internet fraca |
| `lib/pdf-lib.min.js` | Biblioteca gratuita (licença MIT) que monta o PDF |
| `icons/` | Ícones do app |

---

## 2. Serviços que o app usa (todos gratuitos)

| Para quê | Serviço | Regras de uso |
|---|---|---|
| Desenhar o mapa | **Leaflet** + imagens do **OpenStreetMap** | Mostrar os créditos no mapa (o app já mostra) |
| Achar o endereço no mapa | **Nominatim** | No máximo 1 busca por segundo e **nada de sugestões automáticas enquanto digita**. Por isso existe o botão **Localizar** |
| Calcular a melhor ordem | **OSRM**, no servidor público da **FOSSGIS** (com o servidor de demonstração do OSRM como reserva) | No máximo 1 consulta por segundo e nada de uso pesado. Um entregador usando no dia a dia está dentro disso |

Esses servidores são mantidos por voluntários e **não têm garantia**. Se o servidor de rotas não responder, o app não trava: ele calcula uma **ordem estimada em linha reta**, avisa na tela e desenha a linha tracejada. É só tentar de novo mais tarde para ter a rota pelas ruas.

---

## 3. Testar no computador

O app precisa ser aberto por um servidor local. Dar dois cliques no `index.html` não funciona direito.

**Opção mais fácil, com o VS Code:** abra a pasta (File → Open Folder), instale a extensão **Live Server**, abra o `index.html` e clique em **Go Live**, no canto inferior direito.

**Opção com Python:** abra o terminal dentro da pasta e rode `python -m http.server 8000`. Depois abra **http://localhost:8000**.

---

## 4. Publicar de graça (GitHub Pages)

1. Crie uma conta em **github.com**.
2. Crie um repositório novo, por exemplo `entregas`, marcado como **Public**.
3. Clique em **Add file → Upload files** e arraste **todos os arquivos e pastas** deste projeto.
4. Vá em **Settings → Pages**. Em *Branch*, escolha `main` e `/ (root)` e salve.
5. Depois de 1 ou 2 minutos, o app estará em `https://SEU-USUARIO.github.io/entregas/`.

Toda vez que mudar um arquivo, envie de novo e **aumente a versão** no começo do `sw.js` (`entregas-v2` → `entregas-v3`). Assim os celulares baixam a versão nova.

---

## 5. Instalar no celular

- **Android (Chrome):** abra o link → menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").
- **iPhone (Safari):** abra o link → botão **Compartilhar** → **Adicionar à Tela de Início**.

---

## 6. Como usar no dia a dia

**Primeira vez, em Ajustes:** informe o **ponto de saída** (loja ou casa), toque em **Localizar** ou em **Usar minha localização atual**, confira o pino e toque em **Salvar configurações**.

**Pedidos programados (para outros dias):**
- **Barra do dia** (logo abaixo do topo): escolha o dia com **Hoje**, **Amanhã**, as setas **‹ ›** ou o calendário. A lista de pedidos, a **rota** e o **relatório** passam a mostrar só esse dia.
- **Data da entrega:** todo pedido tem uma data. O formulário já vem com o dia escolhido; troque no calendário para cadastrar para amanhã ou qualquer outra data.
- **Status:** cada pedido tem um seletor com **Pendente → Em preparação → Pronto para entrega → Entregue**. Os botões de filtro mostram quantos pedidos há em cada status e deixam ver só um deles.
- **Próximos dias:** mostra todos os pedidos agrupados por data, com quantos faltam entregar, quantos estão prontos e o valor de cada dia. **Abrir dia** vai direto para aquela data.
- **Atrasados:** se ficar algum pedido de um dia que já passou sem entregar, aparece um aviso em Hoje, com o botão **Passar para hoje**.
- **Rotas independentes:** cada dia tem a sua rota. Calcular a de amanhã não mistura os pedidos de hoje, e a rota de cada dia fica guardada.
- **Finalizar o dia:** finaliza só o dia escolhido. As entregas feitas vão para o histórico com o PDF, e as não entregues passam para o dia seguinte.

1. **Pedidos:** escolha a data da entrega, preencha o nome do cliente e, no endereço, toque em **Localizar**.
   - **O endereço é opcional.** Sem ele, o pedido é salvo e entra no relatório normalmente, mas fica fora do cálculo da rota (a aba Rota avisa quais são).
   - Se aparecerem várias opções, toque na certa.
   - Confira o pino no mapinho. **Se ele não estiver na casa exata, arraste-o.** No Brasil, muitas ruas do OpenStreetMap ainda não têm os números das casas, então o pino pode cair no meio da rua.
   - Não achou? Toque em **Marcar o local no mapa** e toque no ponto da entrega.
   - Se você salvar sem tocar em Localizar, o app tenta localizar sozinho e mostra o pino para conferir.
   - Em **Produtos**, informe cada produto com a **quantidade** e o **preço de cada unidade**. Para pedir mais de um produto, toque em **+ Adicionar produto**; o **×** remove a linha. O total do pedido é calculado sozinho.
   - Os produtos já vendidos aparecem como sugestão ao digitar, e o app preenche o último preço usado.
   - Em **Forma de pagamento**, escolha **Pix**, **Cartão crédito**, **Cartão débito**, **Dinheiro** ou **Fiado**. Se ainda não souber, deixe "Não informado" e escolha depois, direto no pedido (nas abas Pedidos e Rota).
   - Use **Observação** para recados como "entregar na portaria" ou "troco para R$ 100".
**Agenda de clientes (códigos):**
- Todo cliente cadastrado ganha um **código de 3 dígitos** (001, 002, 003...), na ordem de cadastro. Um código excluído **nunca é reaproveitado**, para os relatórios antigos não confundirem pessoas.
- **Cadastrar:** aba **Clientes → + Novo cliente** (só o nome é obrigatório; endereço com Localizar, telefone e ponto de referência são opcionais). Ou, mais fácil: ao salvar um pedido de alguém novo, deixe marcada a opção **"Salvar este cliente na agenda"**, e ele ganha o próximo código. Se o nome e o endereço forem iguais aos de alguém já cadastrado, o app usa o código existente em vez de duplicar.
- **Fazer pedido pelo código:** no topo do pedido, digite o código (ex.: **304**) ou parte do nome e toque no cliente. Nome, endereço e pino do mapa são preenchidos sozinhos.
- **Descobrir o código de alguém:** na aba **Clientes**, digite o nome (aparece o código) ou o código (aparece a ficha). O botão **Lista de clientes em PDF** gera a lista completa com todos os códigos, para imprimir ou guardar.
- O código aparece no pedido, na rota e no relatório em PDF (ex.: "002 - Maria Souza"). Cada cliente mostra também o **último pedido** e tem botões **Novo pedido**, **Maps** e **Waze**.

2. **Rota:** toque em **Calcular melhor rota**. O cálculo usa dados reais de mapa, sem nenhum valor fixo:
   - **Matriz real:** o OSRM mede, pelas ruas (respeitando mão de via e conversões), a distância e o tempo de cada ponto para cada outro: saída, todas as entregas e a volta.
   - **Otimização:** até 15 entregas, o app testa todas as ordens possíveis de forma inteligente (método exato) e acha a melhor que existe. Acima disso, usa heurísticas de melhoria (2-opt e Or-opt), que nos testes ficaram em média a 0,1% do ótimo.
   - **Comparação:** mostra as opções **Menor distância** (menos km = menos combustível), **Menor tempo** e **Equilibrada** (melhor soma de distância e tempo). Quando a mais curta também é a mais rápida, aparece **Melhor rota**. Toque numa opção para usá-la.
   - **Trechos e totais:** cada parada mostra os km e o tempo desde a anterior e o total acumulado. O topo mostra a distância total com a volta, o tempo dirigindo e quanto falta percorrer.
   - **Economia:** compara com a ordem em que os pedidos foram cadastrados.
   - **Conferência dos pontos:** o app avisa quando algo pode distorcer os km: ponto de saída longe das entregas ou marcado com localização imprecisa (o GPS de computador costuma errar quilômetros), endereços achados só pelo bairro, pedidos diferentes no mesmo ponto do mapa, ou um trecho que dá uma volta enorme (pino do lado errado da avenida).
   - **Trânsito:** o OSRM gratuito calcula o tempo pela velocidade típica de cada rua, **sem trânsito em tempo real**. Para considerar trânsito ao vivo, é preciso um serviço com chave (a TomTom tem plano gratuito sem cartão). As paradas aparecem numeradas na melhor ordem.
   - **Maps** e **Waze** abrem a navegação até a parada. Se o endereço escrito tem número, eles recebem o próprio endereço (com a cidade); sem número, recebem o ponto do pino.
   - **Entregue** registra a entrega com o horário.
   - **Recalcular a partir de onde estou** usa o GPS para reorganizar o que falta, terminando no ponto de saída.
3. **Relatório:** no fim do dia, toque em **Finalizar dia e salvar relatório**. O PDF é baixado e fica guardado em "Dias anteriores". Toque em uma data para ver os pedidos daquele dia, o total de cada forma de pagamento e o total do dia. Os pedidos não entregues continuam na lista para o dia seguinte.

O PDF traz o resumo do dia; as entregas na ordem em que aconteceram (horário, cliente, endereço, cada produto com quantidade e preço, observação e total); a **soma por produto** (por exemplo, quantos botijões saíram no dia); os pedidos não entregues; e a rota planejada, com a distância de cada trecho. A aba Relatório também mostra a soma por produto.

**Total por forma de pagamento:** a aba Relatório e o PDF somam as entregas feitas no dia em cada forma (Pix, crédito, débito, dinheiro e fiado). O fiado também entra no "valor entregue" do dia, mesmo ainda não recebido; quando o cliente pagar, troque a forma no pedido (antes de finalizar o dia). Entregas sem forma escolhida aparecem como "Não informado", e o app avisa antes de finalizar o dia.

**Gasto com combustível (só no PDF):** o app calcula sozinho, sem mostrar em nenhuma tela, o gasto estimado do dia e coloca o valor em R$ no topo do relatório. A conta usa o trajeto feito de verdade (sai de casa, passa pelas entregas na ordem em que foram marcadas como feitas e volta para casa), o consumo do **Ford Ka 1.0 Flex** (média de 13,25 km/l, entre 13,0 e 13,5 na cidade) e a gasolina a **R$ 6,99**. Os dias finalizados guardam o valor calculado naquele dia.

**Para mudar o preço da gasolina ou o consumo:** abra o `app.js`, procure por `const COMBUSTIVEL` e troque os números de `precoLitro` e `consumoKmL`. Depois aumente a versão no `sw.js`.

---

## 7. Onde ficam os dados

Tudo fica guardado **no próprio aparelho**, sem servidor e sem custo: pedidos (de todos os dias, com data e status), rotas de cada dia, ajustes e a agenda de clientes no `localStorage`, e o histórico de dias no IndexedDB, que tem muito mais espaço. O backup leva tudo, inclusive a agenda e o contador de códigos. Por isso:

- Os dados de um celular não aparecem em outro.
- Se o navegador for limpo, os dados são apagados. Use **Ajustes → Exportar dados** de vez em quando e guarde o arquivo no Google Drive ou no WhatsApp.

Quando quiser sincronizar entre aparelhos ou ter login, o caminho natural é trocar o `localStorage` por um banco na nuvem (Supabase ou Firebase). As funções `ler()` e `gravar()` do `app.js` são os únicos pontos a mudar.

---

## 8. Limites conhecidos

- Até **40 paradas** por cálculo. Com mais que isso, o app calcula as 40 primeiras. Depois de entregá-las, é só recalcular.
- Até 15 paradas a ordem é a melhor possível; acima disso é muito boa, mas sem garantia matemática de ser a melhor.
- Os tempos não incluem trânsito em tempo real.
- O botão "Abrir rota completa no Google Maps" aparece só com até 9 paradas, que é o limite dos links do Google Maps. Acima disso, use os botões de cada parada.
- A busca de endereço é menos precisa que a do Google. Por isso o app sempre mostra o pino para conferir e deixa arrastar.
- Se um endereço estiver errado ou faltando, qualquer pessoa pode corrigir em **openstreetmap.org/fixthemap**, e a correção vale para todo mundo.

---

## 9. Mapa do código (para estudar)

No `app.js`, procure pelos títulos `=====`:

1. **Utilidades:** formatar dinheiro (`dinheiro`), datas, distância e tempo; ler valores como "1.234,56" (`lerValor`).
2. **Dados:** `ler()` e `gravar()` no `localStorage`, o formato de cada pedido (com a lista `itens`) e `normalizarPedido()`, que converte pedidos da versão antiga.
3. **Mapas e endereços:** `carregarLeaflet()` carrega o mapa; `buscarEndereco()` consulta o Nominatim (respeitando 1 busca por segundo e guardando resultados repetidos); `criarSeletorEndereco()` monta o campo + Localizar + mini-mapa com pino arrastável; `desenharRotaNoMapa()` desenha a linha e os pinos numerados.
4. **Pedidos:** a lista de produtos de cada pedido (`adicionarLinhaItem`, `lerItens`), o catálogo de produtos já vendidos (`catalogo`), validação, adicionar, editar, excluir e marcar como entregue. A ficha com rótulos (Cliente, Endereço, Produtos, Obs., Total) é montada em `htmlPedido`.
4b. **Agenda de clientes:** `criarCliente()` dá o próximo código (`estado.proximoCodigo`, que só cresce); `procurarClientes()` busca por código ou nome sem acento; `vincularCliente()` preenche o pedido a partir do cliente; `codigoParaPedido()` decide, ao salvar, se usa um código existente ou cria um novo.
5. **Rota:** `calcularRota()` é o coração do app. `matrizReal()` pede ao OSRM (serviço `table`) os km e tempos entre todos os pontos; `ordemExata()` (Held-Karp) e `ordemHeuristica()` + `refinar()` (2-opt/Or-opt) acham a melhor ordem; `planejarOpcoes()` monta as opções; `tracarRota()` (serviço `route`) traça o caminho final; `conferirPontos()` e `conferirTrechos()` geram os avisos. `matrizEstimada()` é o plano B em linha reta, sempre marcado com "~".
6. **Relatório:** `gerarPdf()` desenha o PDF com tabelas e quebra de página; finalizar o dia move tudo para o histórico.
7. **Ajustes e backup:** ponto de saída, exportar e importar.
8. **Abas e inicialização.**

Ideias para as próximas versões: tempo médio de parada em cada cliente, horário limite de entrega, cadastro fixo de clientes, botão para mandar WhatsApp ao cliente avisando que está a caminho.
