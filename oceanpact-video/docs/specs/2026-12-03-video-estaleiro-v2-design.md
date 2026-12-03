# Vídeo institucional OceanPact LOG: revisão v2

**Documento de direção (design) · 03/12/2026**
Status: **rascunho para aprovação do cliente**. Este documento substitui as seções 4 a 7 e 11 do design v1 (`2026-12-03-video-estaleiro-design.md`). O restante do v1 continua valendo: intenção, plateia, critério de sucesso, os 24 serviços, as regras de segurança e o fluxo de render. Nada é produzido antes da aprovação deste documento e do aviso "pronto para começar a criar", que dá ao cliente a chance de trocar o modelo de IA e o nível de esforço da sessão.

---

## 1. Intenção e porquê

A v1 provou a cadeia técnica e cobriu os 24 serviços. A prévia de 30 fps, porém, ainda parece **3D com legendas**: pouco movimento gráfico, cenas soltas num vazio escuro, modelos geométricos e momentos sem contexto.

A v2 transforma o filme em **motion design contínuo, com processo real e DNA OceanPact**.
- **Motion contínuo:** transições gráficas entre cenas, texto que entra palavra por palavra e coisas surgindo e acontecendo o tempo todo.
- **Processo real:** a escala completa de um navio no estaleiro. Ele chega, atraca sozinho e recebe a barreira de contenção. Passa pelos serviços e pelas provas. Depois a barreira é recolhida e o navio parte sozinho.
- **DNA OceanPact:** a proteção ambiental é o negócio de origem da empresa, e por isso ela aparece desde a atracação.

As plateias não mudam: primeiro a diretoria e o CEO, que precisam se impressionar, e depois armadores e operadores offshore, que compram disponibilidade, segurança e comprovação.

### Critério de sucesso (acrescenta ao v1)
1. Nenhum plano em que "nada acontece". Em todo segundo há câmera em movimento **e** pelo menos um evento visível: algo entra, acende, gira ou se transforma.
2. O cliente não encontra falha visual. Isso inclui:
   - face aberta;
   - textura vazia;
   - objeto que some num ângulo;
   - peças que se atravessam;
   - pessoas "de bloco".
3. Um armador entende sem legenda extra o que acontece em cada cena de ensaio, calibração e salvatagem.

## 2. Do feedback à resposta

| Feedback do cliente sobre a prévia v1 | Resposta na v2 |
|---|---|
| Faltam animações, transições e movimento | Sistema de motion novo (seção 6): palavras cinéticas, cartões de serviço em perspectiva, anéis de sonar, transições "Maré" e "Eclipse", marcadores de capítulo e painéis vivos |
| A transição do mar para fora está falhada e estranha | Travessia contínua da superfície, sem corte, com menisco na lente, refração e gotas (seções 7, Ato 1, e 9.4) |
| O rebocador empurra o navio na atracação, e isso não existe | Atracação com propulsão própria: espuma dos azimutais e do thruster de proa, defensas e amarração. **Nenhum rebocador no filme** |
| Depois de atracar, um barco deve cercar o navio com barreira de contenção | Cena nova do cerco preventivo em arco de 180°, da proa à popa, feito pelo barco de resposta OceanPact (seções 7, Ato 2, e 8) |
| Contentores de resíduos fracos, incompletos e entrando um no outro | As 10 lixeiras da CONAMA 275, modeladas, espaçadas, com ícone e nome cada uma (seção 9.3) |
| Motor e peças animadas geométricos demais; faltam efeitos | Remodelagem de todos os objetos animados, exceto navio e guindaste, com efeitos por serviço. Os objetos estáticos (galpões, pátio, cais) recebem materiais novos e a varredura de falhas (seções 7 e 9) |
| O roteiro copiou as referências ao pé da letra | Roteiro novo em torno da escala completa no estaleiro; das referências entra só a linguagem (seção 6.1) |
| Texturas vazias, objetos sumindo em ângulos | Varredura com testes automáticos (seção 9.5) |
| A "explosão" do clímax e a transição de 1:47/48 | O clímax vira afastamento em hora dourada, com anéis de sonar e barra da janela de atracação. A passagem para os ensaios é a transição "Maré" |
| Ensaios não destrutivos e a transição para eles | Os quatro métodos mostrados em sequência sobre um cordão de solda real, com seletor VT · LP · PM · UT |
| Calibração fraca | Bancada num laboratório-contêiner no cais, com gráfico instrumento × padrão |
| Salvatagem: não se entende o que acontece | Ciclo do turco e da baleeira em quatro passos nomeados |
| Selos de 2:01 sem contexto, com fundo branco | Dossiê de evidências sobre o navio no cais ao entardecer. O "mundo claro" deixa de existir |
| Na saída, o navio menor não puxa o maior | O barco recolhe a barreira e o navio sai sozinho |
| Trocar a cartela final | Cartela da especificação do cliente, integrada à última cena (seção 10) |
| Trazer o contexto OceanPact | Cerco ambiental, barco de resposta com a marca, paleta e ondas do símbolo como linguagem de transição |

## 3. Objetivos, não-objetivos e antiobjetivos

**Objetivos (somam-se aos do v1)**
- **Movimento.** Cada serviço tem pelo menos um efeito próprio que acontece diante da câmera, como:
  - peças que se separam;
  - fluxos;
  - varredura térmica;
  - névoa;
  - faíscas;
  - leituras que se completam.
- **Processo real.** Atracação, cerco, desatracação, ensaios, calibração e salvatagem seguem a prática real (seção 8).
- **Marca.** Paleta verde e ciano, fonte Montserrat e ondas do símbolo usadas como transição.
- **Realismo.** Ultra-realismo em todos os modelos, com a varredura de falhas da seção 9.

**Não-objetivos (os mesmos do v1, mais estes)**
- Inventar uma identidade visual nova. A paleta vem da especificação de cartela do cliente.
- Cenas abstratas fora do estaleiro.

**Antiobjetivos (somam-se aos do v1)**
- Qualquer rebocador empurrando ou puxando o navio.
- "Explosão" ou chuva de brilhos como transição.
- Cenas num vazio escuro sem estaleiro, céu ou água.
- Fundo branco ou "mundo claro".
- Pessoas montadas com caixas.
- Close de rosto.
- Etiquetas pequenas demais para ler numa sala de diretoria.
- Laranja como cor de interface. O laranja só aparece no mundo: faísca, colete, baleeira e sinalização.
- Números inventados, o que inclui leituras de instrumento apresentadas como resultado. Os painéis mostram checks, curvas e símbolos.

## 4. Restrições

| Item | Decisão |
|---|---|
| Duração | **145 s (2:25)**, dentro do teto combinado de 2:30 |
| Formato | 16:9, 1920×1080, PT-BR, só texto na tela, sem narração |
| Fluxo de render | Prévia de 30 fps completa primeiro. A final em 1080p60 só depois da validação, e a aprovação da prévia trava a imagem (como no v1) |
| Paleta | Escolha A do cliente: verde e ciano no vídeo inteiro (seção 6.2) |
| Fonte | **Montserrat** 400, 600 e 800, licença OFL, instalada localmente pelo pacote npm `@fontsource/montserrat` (o registro npm é acessível). A Instrument Serif sai |
| Máquina | 4 CPUs, 15 GB de RAM, sem GPU (SwiftShader) |
| Rede | Acessíveis: o registro npm e `raw.githubusercontent.com`, onde estão os HDRIs CC0 da Poly Haven espelhados em `pmndrs/drei-assets` e nos exemplos do three.js. Bloqueados: Poly Haven direto, ambientCG, jsDelivr, o site da OceanPact e JsonCut. Todo recurso fica local no projeto |
| JsonCut | Indisponível daqui. HyperFrames e ffmpeg cobrem o que ele faria |
| Repositório público | Não versionar o PDF do cliente, vídeos de referência ou fotos (como no v1). Recursos de terceiros só entram com licença livre (CC0 ou OFL) |
| Navio-herói, local e assinatura | Como no v1: RSV Parcel dos Reis, "Estaleiro São Tomé" estilizado e OceanPact LOG |

## 5. Abordagens consideradas e escolhida

| | Caminho | Ganha | Custa |
|---|---|---|---|
| **A** | **Evoluir o motor atual:** three.js procedural determinístico, HyperFrames e áudio por evento. Remodelagem completa, kit de realismo e testes de integridade | Controle total da animação peça por peça, mesma cadeia já validada, nenhum custo externo | O trabalho mais longo; o render da prévia sobe de cerca de 26 min para cerca de 45 a 90 min |
| B | A, mais modelos gerados por IA (Higgsfield) para 4 a 6 peças principais | Detalhe orgânico mais rápido | Créditos do cliente, qualidade irregular, download não testado, malhas pesadas no render por software, partes que não se animam separadas |
| C | Render físico (Blender Cycles) | Luz física | Sem GPU são dias de render; com GPU alugada há custo e reescrita total |

**Escolhida: A** (decisão delegada ao Claude, comunicada ao cliente). A B fica disponível como complemento se o cliente autorizar créditos, começando por um teste com uma peça. A C foi descartada.

## 6. Sistema estético v2

### 6.1 O que cada referência empresta (linguagem, não cena)
| Referência | O que levamos |
|---|---|
| Vídeo azul (cartões e tipografia) | Palavras que entram uma a uma, com uma palavra-chave em verde-limão. Cartões de vidro inclinados em perspectiva, que entram, assentam e se empilham. A câmera nunca fica parada |
| Vídeo verde (semicírculos) | Máscaras geométricas que se fecham e se abrem como transição, e palavras com pesos alternados |
| Especificação da cartela do cliente | Anéis de sonar, ondas em camadas com paralaxe, o símbolo saindo do mar e as curvas de animação (power3.out, back.out) |

O fio comum é que **o mar e o símbolo OceanPact são a linguagem gráfica**: ondas cobrem e revelam, e anéis de sonar anunciam cada coisa que acontece.

### 6.2 Cor
| Papel | Valor |
|---|---|
| Base (fundos gráficos, vidro) | petróleo `#01425C`, petróleo profundo `#00222F`, gradientes da cartela (`rgba(4,52,70)` → `rgba(1,16,22)`) |
| Acento 1, verde | `#8fc347`: anéis de sonar, linhas-guia, checks |
| Acento 2, ciano | `#3fd0e0`: contornos, fluxos de luz, cristas, varreduras |
| Palavra-chave | lima `#c6f25a`, peso 800, `text-shadow 0 0 22px rgba(198,242,90,0.45)`. Uma por frase |
| Texto | branco `#FFFFFF`, secundário `#EEF3F5` a 80% |
| Cores de função (só nos fluxos do cais, em linhas finas e luminosas) | âmbar para diesel, azul-claro para água, amarelo para energia, verde-acinzentado para resíduos |
| Mundo 3D | Luz natural por hora do dia; a etalonagem do kit mantém sombras em petróleo. O laranja existe só como objeto: faísca, EPI, baleeira e sinalização |

### 6.3 Tipografia
- Montserrat: títulos em 600, palavra-chave em 800, linhas secundárias em 400.
- **Entrada por palavra**, com a curva da cartela usada no filme inteiro:
  - opacidade 0→1, y 22→0 px e desfoque 6→0 px;
  - 0,45 s em power3.out, com intervalo de 0,06 s entre palavras.
- **Entrada da palavra-chave:** escala 0,9→1 em back.out(3), 0,3 s depois das outras.
- **Saída:** desfoque e subida rápida.
- No máximo 7 palavras por tela.
- Tamanho mínimo: frases com 56 px de altura de corpo; cartões como na seção 6.4.

### 6.4 Elementos de motion (todos com som próprio, sincronizado ao quadro)
1. **Cartão de serviço.** Substitui as etiquetas 3D pequenas da v1.
   - **Conteúdo:** chip com o código do PDF (ex.: `1.2`, contorno ciano), título (Montserrat 600, 34 px, branco), condição técnica (400, 22 px, `#8fc347`) e um ícone de linha em ciano.
   - **Visual:** vidro com fundo `rgba(0,34,47,0.62)` e borda de 1 px em ciano a 35%, com cerca de 520×150 px.
   - **Entrada:** de `rotateY(-28°)`, x +80 px e desfoque 8 px até `rotateY(-8°)`, em 0,6 s power3.out.
   - **Ligação ao 3D:** uma linha-guia fina liga o cartão ao ponto do serviço, projetado do 3D quadro a quadro (as trilhas de tela que o HUD já exporta).
   - **Troca:** quando o próximo chega, o anterior recua em profundidade e some, o que dá o efeito de pilha.
   - Os cartões desviam das áreas reservadas às frases.
2. **Anel de sonar.** Círculo com traço `rgba(143,195,71,0.6)` de 2 px:
   - raio 0→R em power2.out;
   - opacidade sobe a 0,75 e cai a 0.

   Nasce no ponto 3D de cada serviço quando o serviço começa e marca cada evento de destaque. É o mesmo desenho da cartela.
3. **Transição "Maré"**, entre atos. As 9 ondas do símbolo OceanPact, ampliadas para cobrir a tela, sobem de baixo em camadas com paralaxe:
   - o preenchimento é o gradiente petróleo das camadas de mar da cartela, com crista ciano;
   - cobrem a tela em cerca de 0,6 s, o corte 3D acontece por baixo e elas seguem subindo para revelar a cena seguinte em cerca de 0,7 s.
4. **Transição "Eclipse"**, rápida e dentro de um ato, quando o lugar muda. Dois semicírculos em gradiente petróleo fecham de cima e de baixo e se abrem, em cerca de 0,5 s, como no vídeo verde.
5. **Marcador de capítulo.**
   - **Visual:** canto superior esquerdo, Montserrat 600, 18 px, espaçado (ex.: `02 — Chegada`), com uma linha fina de progresso que cresce durante o ato.
   - **Entrada:** palavra por palavra no início de cada ato.
   - **Ausência:** não aparece no Ato 1 nem na cartela.
6. **Painéis vivos.** Pequenos gráficos vetoriais que se desenham em sincronia com a ação:
   - leitura do detector de gás em 4 checks;
   - forma de onda do ultrassom (A-scan) com portão;
   - curva da célula de carga até a linha de prova;
   - gráfico instrumento × padrão;
   - manifesto de resíduos se completando;
   - passo a passo da salvatagem;
   - barra da janela de atracação.

   Nenhum mostra número inventado.

### 6.5 Movimento
- A regra "respiro e impacto" do v1 continua. Os respiros são a travessia, o cerco visto do alto e o entardecer; os impactos são os blocos de serviço.
- A câmera 3D está sempre em movimento, com dolly, órbita ou grua lenta mesmo nos planos fechados.
- **Nenhum corte seco gratuito.** Cada mudança de lugar usa um destes recursos:
  - travessia contínua;
  - corte de seção;
  - Maré;
  - Eclipse;
  - chicote de câmera (whip pan) com desfoque de movimento.
- Desfoque de profundidade nos planos fechados (macros, cartões sobre cena) para separar o assunto.
- **Tempo de processos longos.** Lançar a barreira, recolhê-la, atracar e arriar a baleeira levam minutos na vida real. O filme comprime esse tempo de duas formas.
  - **Rampa de velocidade num plano contínuo:** o começo e o fim correm em velocidade natural e o meio, acelerado, fica num plano aéreo ou geral, onde a aceleração é lida como *time-lapse*. As nuvens e a água aceleram junto, e não há aceleração em plano de pessoas.
  - **Elipse escondida por movimento de câmera:** a câmera deixa a ação e, quando volta, a ação já avançou.

  | Processo | Como o tempo se comprime |
  |---|---|
  | Lançamento da barreira | Close dos primeiros flutuadores saindo do carretel em velocidade natural, rampa para o zenital (o arco se completa acelerado, com a linha ciano à frente) e descida ao nível da água com o arco pronto |
  | Recolhimento da barreira | O barco começa a recolher em velocidade natural; a câmera vai para os amarradores e, quando o navio se afasta, a barreira já não está lá |
  | Atracação | Aproximação acelerada em plano geral e velocidade natural do contato com as defensas em diante |
  | Salvatagem | Quatro fases-chave encadeadas por movimento de câmera, com o passo a passo marcando cada salto |
  | Ensaios não destrutivos | Cada método aparece no instante do resultado (a indicação surgindo), não no processo inteiro |

### 6.6 Som
- A cadeia do v1 continua: síntese por evento, barramentos, abafamento debaixo d'água e limitador.
- **Retemporização:** trilha e seções retemporizadas para 145 s e 8 atos.
- **SFX novos:**
  - ronco e espuma dos propulsores;
  - retinida, rangido de cabo e baque no cabeço;
  - motor de popa do barco de resposta, catraca do carretel e flutuadores batendo na água;
  - ping de sonar com cauda;
  - cartão, um ar curto com tique de vidro;
  - Maré, um *whoosh* de onda;
  - Eclipse, um *swish* curto;
  - partida do motor do navio na saída.
- **Cartela:** som da especificação do cliente (seção 10).

## 7. Roteiro cena a cena (145 s)

Os tempos são alvo e podem variar ±5% na montagem, sem mudar a duração total. Os cartões levam o código do PDF. **Os 24 serviços aparecem** (conferência no fim da seção).

Regras de continuidade:
- **Barreira:** fica em volta do navio de 0:32 até 2:15 e aparece em todo plano externo aberto do lado de fora do navio, inclusive vista de baixo d'água.
- **Chaminés:** param de soltar fumaça a partir da energia de terra (0:44) e voltam com a partida do motor na saída (2:15).
- **Operações simultâneas:** as regras do v1 continuam. Nada de trabalho a quente perto da transferência de combustível, nem mergulho sob carga suspensa ou com thrusters e tomadas de mar ligados.

### Ato 1 · Chamado (0:00–0:14)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 0:00–0:03 | Preto. Um ping de sonar: um anel ciano se abre do centro e revela partículas em suspensão no azul profundo | — | |
| 0:03–0:10 | Subaquático. O casco do Parcel dos Reis passa sobre a câmera contra a luz da superfície, com hélice e thrusters girando devagar, raios de luz, cáusticas no casco e bolhas | "Cada dia parado / é um dia **fora** de operação." | |
| 0:10–0:14 | **Travessia contínua, sem corte** (seção 9.4). A câmera sobe colada ao costado e a superfície vista de baixo se aproxima. O menisco cruza a lente de baixo para cima com refração; gotas escorrem e somem em cerca de 1 s. Acima: amanhecer, o navio navegando e o Estaleiro São Tomé surgindo ao fundo | — | |

### Ato 2 · Chegada (0:14–0:32)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 0:14–0:22 | **Atracação com propulsão própria**, em plano aéreo baixo, sem nenhum rebocador:<br>• o navio se aproxima paralelo ao cais e encosta de lado, com espuma dos azimutais na popa e do thruster de proa;<br>• as defensas comprimem;<br>• a retinida é lançada e os amarradores passam as alças nos cabeços;<br>• os cabos de proa, popa e espringues tensionam | `01 — Chegada` · "Manutenção completa. / Com a embarcação **atracada**." | (tese) |
| 0:22–0:32 | **Cerco preventivo:**<br>• um tripulante no cais segura a ponta da barreira junto à proa;<br>• o barco de resposta OceanPact paga a barreira do carretel de ré e contorna o navio até a popa, formando um arco de 180° fechado no cais;<br>• no plano zenital, uma linha ciano desenha o arco à frente do barco e a barreira o ocupa;<br>• a câmera desce ao nível da água: flutuadores balançando, saia sob a superfície | Cartão: "Barreira de contenção · *cerco preventivo desde a atracação*" · frase "Meio ambiente protegido / desde a **atracação**." | (contexto OceanPact) |

### Ato 3 · O cais conecta (0:32–0:50)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 0:32–0:36,5 | Caminhão-tanque com mangote até o bordo, bandeja de contenção sob as conexões e kit de emergência. Linha âmbar pulsa do caminhão ao tanque de bordo | `02 — Cais` · cartão | 3.1 |
| 0:36,5–0:40 | Hidrômetro com o mostrador girando, mangote azul e linha azul-clara até os tanques | cartão | 3.2 |
| 0:40–0:44 | Quadro de energia de terra e cabos amarelos. Os quatro checks acendem um a um (tensão, frequência, aterramento, conexão) e as chaminés param | cartão | 3.4 |
| 0:44–0:50 | Estação com **as 10 lixeiras da CONAMA 275** lado a lado, espaçadas, cada uma com ícone e nome. Um tripulante deposita um saco e a tampa abre e fecha. A linha verde-acinzentada vai do navio à estação e o manifesto se completa com check. A câmera recua e os 4 fluxos aparecem juntos | cartão | 3.3 |

### Ato 4 · Por dentro (0:50–1:18)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 0:50–0:53 | **Corte de seção:** um plano ciano atravessa o navio atracado de proa a popa. A metade próxima do casco se desfaz em linhas e revela o interior em corte: praça de máquinas, quadro elétrico, tanques, casa de ventilação e oficina de convés. Cais, céu e água seguem em cena; nada flutua no vazio | `03 — Por dentro` · "Por dentro, / cada **sistema**." | (transição) |
| 0:53–0:56 | Convés: soldador com faíscas, vigia de fogo com extintor, manta e etiqueta de permissão de trabalho (PT) | cartão | 1.1 |
| 0:56–1:00 | Motor auxiliar (grupo gerador detalhado) em **vista explodida**: tampas, cabeçotes, turbo e coletor sobem e se separam com contornos ciano, a revisão acontece, as peças voltam ao lugar e o motor entra em marcha lenta | cartão | 1.2 |
| 1:00–1:03 | As portas do quadro elétrico abrem e os barramentos acendem em caminho de luz. Uma **varredura termográfica** (paleta térmica) passa pelos disjuntores; aparecem cadeado e etiqueta LOTO | cartão | 1.3 |
| 1:03–1:06 | Unidade hidráulica: partículas correm pelas tubulações e válvulas, o manômetro sobe e os parafusos dos flanges recebem torque em sequência cruzada | cartão | 1.4 |
| 1:06–1:09 | Rede de incêndio: a linha vermelha pressuriza, hidrante e mangueira em teste, névoa d'água e detector piscando | cartão | 6.1 |
| 1:09–1:12 | Interior de tanque com reforços: técnico com EPI e linha de vida, vigia na boca de visita e painel do detector de gás com os 4 checks | cartão | 6.2 |
| 1:12–1:15 | Partículas de ar percorrem os dutos, o ventilador gira e o filtro sai e entra | cartão | 6.3 |
| 1:15–1:18 | Sensores acendem com pequenos anéis de sonar e se ligam por linhas ao console da ponte; a tela mostra o diagrama dos sistemas | cartão | 6.4 |

### Ato 5 · Casco e convés (1:18–1:32)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 1:18–1:21 | O casco se recompõe: as linhas voltam a ser chapa. No costado, a preparação de superfície tira a ferrugem, com poeira e partículas, e o primer avança como faixa | `04 — Casco e convés` · cartão | 2.3 |
| 1:21–1:24 | Pintura *airless* de plataforma elevatória com linha de vida, névoa de tinta em macro e faixa de tinta nova com brilho úmido, só acima da linha d'água | cartão | 2.1 |
| 1:24–1:27 | Convés: chapa recortada e substituída, esmerilhadeira com faíscas e piso antiderrapante novo | cartão | 2.4 |
| 1:27–1:32 | **Mergulho**, com a mesma travessia do Ato 1 em sentido inverso. Debaixo d'água:<br>• a saia da barreira aparece em silhueta;<br>• o ROV, com faróis, inspeciona hélice, leme, thrusters e tomadas de mar, todos parados;<br>• o mergulhador tem umbilical de superfície, e a bandeira Alfa fica no barco de apoio;<br>• um anel de sonar varre o casco | cartão | 2.2 |

### Ato 6 · Simultaneidade (1:32–1:52)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 1:32–1:35 | Subida curta à superfície. O guindaste iça um módulo, com círculo de área isolada no chão e plano de içamento em linhas | `05 — Simultaneidade` · cartão | 4.1 |
| 1:35–1:38 | O equipamento desce pela escotilha e se alinha às bases por linhas de laser | cartão | 4.2 |
| 1:38–1:41 | A reach stacker leva um contêiner ou módulo do pátio ao costado | cartão | 4.3 |
| 1:41–1:44 | Empilhadeira com paletes de sobressalentes; a lista de recebimento se completa | cartão | 4.4 |
| 1:44–1:52 | **Clímax, sem explosão.** Um drone sobe e recua sobre o cais em hora dourada. Todos os serviços ativos ao mesmo tempo, em zonas separadas e sem combinações proibidas. Cada ponto dispara um anel de sonar no tempo da música. Embaixo, a **barra da janela de atracação** se desenha do ícone de chegada ao de partida, e os ícones dos serviços se encaixam nela | "Tudo em **uma** / janela de atracação." | (todos) |

### Ato 7 · Prova (1:52–2:12)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 1:52–1:53 | **Maré:** as ondas do símbolo sobem, cobrem a tela e revelam o macro de um cordão de solda numa estrutura do convés | `06 — Prova` | |
| 1:53–1:58 | A câmera percorre o cordão, e cada método acontece na sua vez:<br>• **VT:** lanterna e calibre de solda;<br>• **LP:** spray vermelho, depois revelador branco, e a indicação aparece em vermelho;<br>• **PM:** yoke, com as partículas formando a linha da trinca;<br>• **UT:** cabeçote desliza e o painel desenha o A-scan.<br>Um seletor "VT · LP · PM · UT" destaca o método ativo | cartão + seletor | 5.1 |
| 1:58–2:01 | Bolsas d'água suspensas no guindaste de bordo. O painel da célula de carga desenha a curva até a linha de prova, com área isolada e selo de certificado | cartão | 5.2 |
| 2:01–2:04,5 | **Eclipse** para um laboratório-contêiner de calibração no cais, com a porta aberta e o navio ao fundo. O calibrador de pressão está ligado ao manômetro de bordo, e o ponteiro converge para o padrão. No gráfico instrumento × padrão, os pontos encostam na reta e entra o selo de rastreabilidade | cartão | 5.3 |
| 2:04,5–2:08,5 | **Eclipse** para o costado externo. O turco gira os braços para fora e a baleeira arria até a água. O gancho libera, com destaque, e a baleeira é recolhida; as balsas em casulo brancas aparecem no trilho. O passo a passo acompanha: Inspeção → Arriamento → Liberação → Recolhimento | cartão (condição: *por prestador habilitado*) | 5.4 |
| 2:08,5–2:12 | **Dossiê:** entardecer, com o navio no cais desfocado ao fundo. Seis cartões de evidência entram inclinados em perspectiva (relatório, certificado, laudo de END, calibração, registro fotográfico e aceite do cliente); cada um recebe um carimbo de check e se empilha numa pasta com o nome do navio e o símbolo OceanPact | "Cada serviço / termina em **prova**." | (p. 9) |

### Ato 8 · Partida (2:12–2:20,6)
| Tempo | Imagem | Texto | PDF |
|---|---|---|---|
| 2:12–2:15 | O barco de resposta recolhe a barreira no carretel e desfaz o arco | `07 — Partida` | |
| 2:15–2:17,5 | O motor do navio parte, com um sopro de fumaça. Os amarradores tiram as alças dos cabeços, os cabos sobem a bordo e o navio se afasta de lado só com os thrusters | — | |
| 2:16,5–2:20,6 | O navio gira a proa para o mar e parte ao pôr do sol. Os pilares entram palavra a palavra | "Segurança · Agilidade · Equipe · Infraestrutura" | (p. 1) |
| 2:20,6–2:25 | **Cartela final** (seção 10) por cima da cena, que continua visível através do fundo | lema | |

### Conferência de cobertura (24/24)
| Categoria | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| 1 | 0:53 | 0:56 | 1:00 | 1:03 |
| 2 | 1:21 | 1:27 | 1:18 | 1:24 |
| 3 | 0:32 | 0:36,5 | 0:44 | 0:40 |
| 4 | 1:32 | 1:35 | 1:38 | 1:41 |
| 5 | 1:53 | 1:58 | 2:01 | 2:04,5 |
| 6 | 1:06 | 1:09 | 1:12 | 1:15 |

Cada célula é o início do serviço categoria.número (ex.: linha 2, coluna 4 = 2.4, reparos no convés, às 1:24).

## 8. Processos reais retratados (base factual)

- **Atracação.** Embarcações de apoio offshore (PSV, RSV, OSRV) têm propulsores azimutais e thrusters de proa e manobram em espaço restrito com propulsão própria. A dispensa de rebocador depende do regulamento de cada porto. Num estaleiro estilizado, mostramos o navio atracando sozinho, como o cliente descreveu. A sequência é:
  1. aproximação paralela ao cais;
  2. deslocamento lateral até as defensas;
  3. retinida e cabos de amarração (proa, popa e espringues).
- **Cerco preventivo.** A instrução normativa da Portos Rio para embarcações atracadas exige barreira de contenção instalada por empresa especializada em emergência ambiental antes das operações de transferência. Isso conversa com o abastecimento, o serviço 3.1. Para navio atracado, o cerco forma um arco de 180° da proa à popa; para navio fundeado, 360°.
  - Fontes: IN.DIRNES.15.004, versões SEI 10926165 e 11225389.
  - A OceanPact atua em proteção ambiental e resposta a emergências e afirma ter o maior inventário de equipamentos de resposta offshore da América Latina.
  - O filme mostra o cerco **sem citar norma nem números**.
- **Desatracação.** Ordem: recolher a barreira, partir os motores, largar os cabos, afastar de lado com thrusters e sair com propulsão própria.
- **Resíduos.** A CONAMA 275/2001 define 10 cores:

  | Cor | Resíduo |
  |---|---|
  | Azul | Papel e papelão |
  | Vermelho | Plástico |
  | Verde | Vidro |
  | Amarelo | Metal |
  | Preto | Madeira |
  | Laranja | Resíduos perigosos |
  | Branco | Ambulatoriais e de serviços de saúde |
  | Roxo | Radioativos |
  | Marrom | Orgânicos |
  | Cinza | Não reciclável ou misturado, ou contaminado não passível de separação |

  Os rótulos usam esses nomes, e os ícones são pictogramas simples e próprios (folha, garrafa, lata etc.).
- **Salvatagem.** A Resolução IMO MSC.402(96), obrigatória pela SOLAS III/20.11, prevê exame anual com teste operacional, revisão de cinco em cinco anos e teste de liberação do gancho sob carga, por prestador autorizado. O filme mostra um ciclo de inspeção e teste: arriamento, liberação e recolhimento.
- **Ensaios não destrutivos.** Mostramos as aparências corretas:
  - **VT**, inspeção visual com lanterna e calibre;
  - **LP**, líquido penetrante vermelho, revelador branco e indicação vermelha;
  - **PM**, yoke e partículas alinhadas sobre a descontinuidade;
  - **UT**, cabeçote com acoplante e A-scan.
- **Teste de carga.** Bolsas d'água como carga de prova, célula de carga, área isolada e certificado. Sem valor numérico.
- **Calibração.** Comparação com padrão rastreável: calibrador ou bomba de comparação e manômetro, pontos de verificação e selo.

## 9. Varredura 3D e ultra-realismo

### 9.1 Kit de realismo (vale para tudo)
- **Iluminação.**
  - HDRIs CC0 da Poly Haven baixados de `raw.githubusercontent.com` para o projeto: amanhecer, dia, hora dourada e entardecer, misturados conforme o ato.
  - O sol coerente com o HDRI e sombras suaves.
- **Materiais.** Uma biblioteca única de materiais PBR com variação de rugosidade, desgaste de borda e sujeira procedurais:
  - tinta naval;
  - aço galvanizado;
  - inox escovado;
  - borracha;
  - polietileno (HDPE);
  - vidro;
  - concreto;
  - lona.

  Decalques gerados em canvas: estêncis, placas de segurança, logos, rótulos e numeração.
- **Geometria.**
  - Arestas chanfradas ou arredondadas (sem cubos de quina viva).
  - Parafusos, flanges e grades instanciados.
  - Cabos, mangueiras e mangotes como tubos ao longo de curvas com catenária.
  - Todo sólido fechado, sem fundo ou face faltando.
- **Pós-processamento.**
  - Oclusão de ambiente também na prévia, com menos amostras (a v1 sem ela parecia chapada).
  - Desfoque de profundidade nos macros.
  - Na final, desfoque de movimento e antisserrilhado por acumulação de subquadros.
  - Brilho seletivo e grão.
- **Água.**
  - Ondas com espuma na interseção com casco, defensas e flutuadores.
  - Esteira e turbulência dos propulsores.
  - Flutuadores da barreira que acompanham a superfície.
  - Cáusticas e luz volumétrica debaixo d'água.
- **Pessoas.**
  - **Corpo:** figura procedural nova, articulada, com proporções humanas e formas contínuas (torso por revolução e membros arredondados com juntas suaves).
  - **EPI:** macacão com faixas refletivas, capacete, óculos, luvas, botas e, quando couber, cinto com linha de vida.
  - **Poses e ciclos:** andar, ajoelhar, alcançar, carregar, apontar e operar ferramenta.
  - **Enquadramento:** só planos médio e geral; nunca close de rosto.

### 9.2 Modelos: o que se refaz e o que se revisa
**Refazer (o "geométrico demais" do cliente; vale para todo objeto animado, exceto navio e guindaste):**
1. Grupo gerador auxiliar: bloco, cabeçotes e tampas de válvulas, turbo, coletor com isolamento, alternador, base, filtros, tubulações e manômetros, com peças separáveis para a vista explodida.
2. Quadros elétricos: armários fechados, portas com dobradiça e maçaneta, IHM, barramentos, disjuntores e LOTO.
3. Unidade hidráulica e tubulações: válvulas, flanges com parafusos, suportes e isolamento.
4. Rede de incêndio: bomba, hidrante, mangueira e esguicho, aspersor, detectores e extintores.
5. Tanque: chapas com reforços, boca de visita, duto de ventilação e detector de gás.
6. Ventilação: unidade de tratamento de ar, dutos, ventilador e filtro.
7. Automação: sensores, eletrocalhas, console e telas.
8. As 10 lixeiras da CONAMA 275 (seção 9.3).
9. Caminhão-tanque, mangote com bandeja de contenção, hidrômetro e quadro de terra.
10. **Novos:** barco de resposta OceanPact (cerca de 18 m, menor que o antigo rebocador, carretel de barreira no convés de ré, marca OceanPact no costado) e barreira de contenção.
    - **Barreira:** flutuadores amarelos, saia, cabo de tensão e conectores nas pontas.
    - **Animação:** paga e recolhe ao longo de uma curva e segue as ondas.
11. Defensas, cabeços, cabos de amarração (com catenária e tensão animadas) e retinida.
12. Pessoas (seção 9.1).
13. Kit de END: lanterna e calibre, sprays, yoke, aparelho de ultrassom com tela e cabeçote, e um trecho de estrutura soldada.
14. Teste de carga: bolsas d'água com cintas, célula de carga e manilhas.
15. Laboratório-contêiner de calibração: bancada, calibrador, bomba de comparação, manômetros e mangueiras.
16. Turco e baleeira: braços, guincho, tiras, gatos e balsas em casulo. A baleeira do modelo do navio ganha detalhe.
17. ROV (estrutura, thrusters, faróis, câmera e cabo umbilical) e mergulhador.
18. Interior em corte do Ato 4, como um conjunto contínuo dentro do volume do casco.
19. Equipamentos de movimentação, que são heróis nos serviços 4.3, 4.4, 2.1 e no clímax: reach stacker, empilhadeira, plataforma elevatória, contêineres e módulos.

**Revisar (manter o desenho, aplicar os materiais do kit de realismo e corrigir falhas):**
- navio Parcel dos Reis;
- guindaste;
- galpões;
- pátio e cais.

**Remover:** o rebocador e todo o código e som ligados a ele.

### 9.3 Lixeiras da CONAMA 275
- **Forma:** dez contentores de 240 L em HDPE, de duas rodas. Têm tampa com dobradiça (animável), alça, rodas com eixo e textura levemente fosca.
- **Cores:** cada um na sua cor (seção 8).
- **Identificação na frente:** pictograma branco e rótulo "PAPEL", "PLÁSTICO", "VIDRO", "METAL", "MADEIRA", "PERIGOSO", "SAÚDE", "RADIOATIVO", "ORGÂNICO" e "NÃO RECICLÁVEL", em Montserrat 800, como decalque.
- **Disposição:** em fila com espaçamento mínimo de 25% da largura entre eles, sobre uma base de concreto com faixa de piso pintada e uma placa "Coleta seletiva". Nenhum contentor toca outro (o teste da seção 9.5 confirma).

### 9.4 Travessia da superfície (Atos 1 e 5)
- **Técnica:** a câmera atravessa o plano da água. Um efeito de tela calcula, por pixel do plano próximo, se o ponto está abaixo ou acima da altura da onda.
  - Abaixo, a imagem fica com o tom, a névoa e as cáusticas de baixo d'água.
  - Acima, fica a imagem limpa.
  - Na fronteira, o menisco aparece como uma faixa com refração e brilho que acompanha a onda.
- **Depois da travessia para cima:** gotas escorrem pela lente por cerca de 1 s.
- **Som:** *underwater_out* e respingo.
- **Continuidade:** a câmera não corta e a velocidade se mantém contínua.

### 9.5 Testes de integridade (automáticos, antes de cada prévia)
1. **Objeto que some:** renderizar 40 vistas por ato com o recorte por visão (culling) ligado e desligado. Qualquer diferença de pixels é um objeto sumindo, por exemplo por uma esfera de contorno errada. Falha.
2. **Face faltando ou de um lado só:** as mesmas vistas renderizadas com todos os materiais de dupla face e comparadas. Diferença acima de um limite indica face aberta visível. Falha.
3. **Bordas abertas:** em cada malha marcada como sólida, contar arestas usadas por um só triângulo, depois de soldar os vértices. Tem que dar zero, salvo uma lista explícita de exceções (planos, decalques, água).
4. **Texturas:** todo mapa de material carregado, com imagem válida e dimensões maiores que zero. Nenhum material sem cor ou sem mapa onde deveria ter.
5. **Interpenetração:** caixas de contorno de objetos que não podem se tocar (lixeiras, contêineres empilhados, pessoas e equipamentos) não se sobrepõem.
6. **Folha de revisão visual:** contato de 1 quadro por segundo do vídeo inteiro mais 4 vistas de cada modelo novo (`tools/model_shot.cjs`), revisados antes de entregar.
7. **Quadros sem assunto:** na folha de 1 quadro por segundo, nenhum quadro vazio ou quase vazio. A v1 tinha quadros assim em 1:02, 1:05, 1:14, 1:51 e 1:56.

### 9.6 Processos graduais: nada surge do nada (pedido do cliente em 3/12)
O cliente viu a pintura na prévia e apontou: "ele vinha do nada e a tinta vinha do nada também; quero algo gradual e bem detalhado. Não só nesse, mas em todos os processos." A regra vale para os 24 serviços, a atracação, o cerco e a partida, e reforça o "nada aparece do nada" da seção 4.

**Cinco tempos por processo.** Cada um aparece na tela ou na passagem de câmera que leva a ele:
1. **Chegada.** Quem trabalha entra andando, de um ponto visível ou de fora do quadro (portaló, escada, escotilha, porta do galpão), já com a ferramenta. O equipamento chega rodando, içado ou navegando. Nenhuma pessoa ou objeto surge dentro do quadro.
2. **Preparação.** O que a segurança e o método pedem acontece à vista, antes do trabalho: sapatas da plataforma, talabarte preso, manta, extintor, etiqueta de PT, cadeado LOTO, bandeja de contenção, mangueira conectada.
3. **Execução.** O material só aparece onde a ferramenta toca: tinta, primer, jato, cordão de solda, antiderrapante, líquido penetrante.
   - Avança em passadas visíveis, de ida e volta, em faixas de cerca de 0,5 m sobrepostas.
   - O gatilho corta a névoa na virada da passada.
   - A cobertura cresce aos poucos: a primeira demão é translúcida e a sobreposição fica opaca.
4. **Resultado.** A mudança assenta à vista: o brilho úmido perde força ao secar, o cordão esfria de laranja a cinza, a peça assenta e recebe aperto, o check acende depois da ação que o justifica.
5. **Saída.** A pessoa recua, abaixa ou guarda a ferramenta, e o equipamento recolhe ou sai. Nada some dentro do quadro.

**Compressão de tempo.** Um serviço real leva horas ou dias; o beat tem 3 s. A compressão só vale de forma legível:
- o trecho mostrado acontece no ritmo da ferramenta (a pistola cobre a faixa que alcança, na velocidade de quem pinta);
- o restante avança só fora do quadro ou entre cenas: depois que a câmera sai, no corte de seção, na Maré, no Eclipse ou no *whip pan*;
- quando a câmera abre, o progresso feito fora do quadro tem autor visível, como outras equipes ou plataformas ainda trabalhando nas suas faixas.

**Pintura do costado (2.3 e 2.1), em detalhe.**
- **Chegada.** Antes do 2.3, a plataforma elevatória chega pelo cais com o giroflex aceso, para junto ao costado e baixa as sapatas. A bomba *airless* fica no cais, e a mangueira sobe pela lança até a pistola.
- **Preparação.** O pintor entra no cesto ainda no chão e prende o talabarte (o gancho fecha à vista). Depois o cesto sobe até a faixa de trabalho.
- **2.3, preparação de superfície.**
  - O jato percorre um painel de cerca de 3 × 2 m em passadas horizontais, de cima para baixo.
  - A ferrugem só sai onde o jato passa e deixa metal cinza; a poeira e as partículas vão com o vento.
  - Em seguida o primer entra, também em passadas, sobre o metal limpo.
- **2.1, pintura.**
  - A pistola dá golpes de cerca de 1,2 m. O leque de névoa vai do bico à chapa, e o *overspray* fica à deriva.
  - A tinta nova se forma faixa a faixa, com 50% de sobreposição: primeiro translúcida, depois opaca.
  - A borda molhada brilha e perde o brilho em cerca de 1,5 s, e a mangueira acompanha o movimento.
  - Só acima da linha d'água.
- **Saída.** No fim do 2.1 o pintor fecha a pistola, e o cesto desce e recua. O restante do costado fica pronto entre cenas e já aparece pintado no plano aberto seguinte.

**Tabela por processo** (complementa o roteiro da seção 7):

| Processo | Chegada e preparação à vista | Execução e saída |
|---|---|---|
| Atracação | Os amarradores caminham pelo cais até os cabeços enquanto o navio encosta. | A retinida voa em arco e a alça passa pelo cabeço pela mão do amarrador; o cabo tensiona. |
| Cerco | O tripulante leva a ponta da barreira até a proa. | A barreira sai do carretel conforme o barco anda, e os flutuadores pousam na água um a um. |
| 3.1 | O caminhão chega de ré e para. O motorista desce, posiciona a bandeja e o kit e conecta o mangote. | A válvula abre à mão, e a linha âmbar nasce no caminhão e corre até o tanque. |
| 3.2 | O tripulante leva o mangote azul do hidrante até a tomada de bordo e aperta o engate. | O ponteiro só gira depois que a válvula abre. |
| 3.4 | O eletricista puxa os cabos amarelos do quadro até a tomada de bordo e encaixa os plugues. | Cada check acende depois da ação que o justifica. |
| 3.3 | O tripulante desce o portaló com o saco. | Ele pisa no pedal, a tampa abre, o saco cai, a tampa fecha e ele volta. |
| 1.1 | Soldador e vigia chegam pela escada, estendem a manta, posicionam o extintor e penduram a PT. | O arco acende e o cordão cresce atrás dele, esfriando de laranja a cinza. Ao fim, a escória é batida. |
| 1.2 | O mecânico chega com a caixa de ferramentas. | Cada tampa só sobe depois que a chave gira nos seus parafusos. As peças pousam numa manta e voltam na ordem inversa. |
| 1.3 | O eletricista abre as portas com a mão e aplica o cadeado e a etiqueta LOTO. | A varredura térmica sai da câmera na mão dele. |
| 1.4 | O técnico chega com o torquímetro. | O aperto vai parafuso a parafuso, em estrela, e cada parafuso ganha marca de tinta. |
| 6.1 | O brigadista puxa a mangueira do carretel, acopla e abre. | A névoa sai do esguicho. O detector é testado com a haste de fumaça e só então pisca. |
| 6.2 | O vigia fica na boca de visita, e o técnico desce a escada com a linha de vida pagando. | Os 4 checks acendem um a um. |
| 6.3 | O técnico abre a porta de acesso da unidade de ar. | O filtro sai e o novo entra pela mão dele. |
| 6.4 | O técnico está no console. | Os sensores acendem em sequência ao longo da eletrocalha, como um sinal viajando. |
| 2.4 | O soldador marca o recorte. | O corte avança incandescente pelo contorno e a chapa velha sai pelo guincho. A nova desce e é ponteada, e a esmerilhadeira passa. O antiderrapante entra com rolo, em passadas. |
| 2.2 | O mergulhador desce pelo cabo-guia a partir do barco, e o ROV é lançado do barco. | Os faróis do ROV percorrem as peças em sequência. |
| 4.1–4.4 | Os operadores estão visíveis nas cabines e o sinaleiro faz os gestos. Os cones da área isolada estão no lugar antes da carga subir. | A carga só se move pelo gancho ou pelos garfos. |
| 5.1 | O inspetor aplica cada método com a mão: lanterna, sprays, yoke, cabeçote com gel. | Cada indicação aparece onde o método toca. |
| 5.2 | As bolsas enchem pela mangueira da bomba. | A curva cresce com o enchimento. |
| 5.3 | O técnico aciona a bomba de comparação. | O ponteiro só sobe com o bombeamento. |
| 5.4 | A tripulação fica no comando do guincho. | A alavanca de liberação é puxada à vista. |
| Partida | Os amarradores tiram as alças dos cabeços com as mãos. | Os cabos sobem a bordo pelo guincho. |

**Portão automático "nada do nada"** (`tools/test_gradual.cjs`, roda no `npm test`). Percorre o filme inteiro a 30 quadros por segundo com a câmera do diretor e acompanha cada pessoa e cada equipamento móvel. Com o objeto dentro do quadro e sem corte de câmera naquele quadro, o portão falha se o objeto:
- aparece ou some de um quadro para o outro;
- salta mais do que a velocidade possível: 3 m/s para pessoa e, para equipamento, o limite que ele declara;
- muda de escala.

Para cada processo com material, um teste próprio exige que a área coberta cresça só perto do ponto de contato da ferramenta ativa. As violações que já existem em módulos que tasks posteriores vão refazer ficam em `tools/gradual-exceptions.json`, cada uma com a task dona. Essa lista só encolhe: a task dona do módulo zera as suas entradas.

## 10. Cartela final (especificação do cliente, a partir de 2:20,6)

Os tempos abaixo são relativos ao início da cartela (T = 0 em 140,6 s). A duração é de 4,4 s, e a cena da partida continua visível por baixo.

1. **Fundo (0–0,8 s).** Gradiente radial em elipse, centrado em 50% / 40%:
   - `rgba(4,52,70,0.55)` em 0%;
   - `rgba(2,30,42,0.88)` em 60%;
   - `rgba(1,16,22,0.97)` em 100%.

   Opacidade 0→1 em 0,8 s, power2.inOut.
2. **Mar.** Quatro camadas SVG de 3840 px de largura, de modo que um deslize de 1920 px emende sem corte. Pontos a cada 24 px, fechados até y = 1200, com contorno `y(x) = yb + A·sin(2πkx/1920 + φ) + 0,35·A·sin(2π·2k·x/1920 + 1,7φ)`.

   | Camada | yb | A | k | φ | Opacidade | Gradiente vertical | Deslize em x |
   |---|---|---|---|---|---|---|---|
   | 1 (trás) | 820 | 26 | 2 | 0,0 | 0,92 | `#0d6f86`→`#02202c` | −760 px |
   | 2 | 860 | 22 | 3 | 1,2 | 0,85 | `#0b5a73`→`#021a24` | −1080 px |
   | 3 | 905 | 18 | 2 | 2,4 | 0,90 | `#094a60`→`#01141c` | −1450 px |
   | 4 (frente) | 950 | 14 | 4 | 0,7 | 0,95 | `#073a4c`→`#010f15` | −1900 px |

   - **Crista:** o mesmo contorno, só traço `rgba(160,240,250,0.55)` com 2 px.
   - **Subida:** o grupo vai de y +420 a 0 em 1,1 s, power3.out, a partir de 0,05 s.
   - **Paralaxe:** o deslize em x da tabela acontece em velocidade linear durante os 4,4 s.
   - **Assentamento:** aos 2,4 s, o grupo desce mais 60 px em 2,0 s, sine.inOut.
3. **Anéis de sonar.** Três círculos centrados em (960, 420), traço `rgba(143,195,71,0.6)` de 2 px, entrando aos 0,45 s, 0,80 s e 1,15 s. Cada um:
   - raio 0→760 em 2,1 s, power2.out;
   - opacidade 0→0,75 em 0,6 s, sine.inOut;
   - depois 0,75→0 em 1,5 s, power1.in.
4. **O logo se forma a partir do mar.**
   - **Preparação:** o símbolo é recortado em 9 peças, uma por componente conectado do alfa, com `pieces.json` guardando a caixa de cada uma nas coordenadas do logo original. O nome e o selo "LOG" saem em arquivos separados.
   - **Montagem:** escala 0,43 do original, centralizado na horizontal, topo a 286 px.
   - **Animação:** a camada começa aos 0,9 s, com intervalo de 0,08 s entre peças. A peça *i* parte de opacidade 0, y +420 + (i % 3)·60, x ±(120 + 18i) com o lado alternado pela paridade, rotação ±24°, escala 0,7 e desfoque 8 px. Chega a opacidade 1, posição final, rotação 0, escala 1, desfoque 0 e `drop-shadow(0 0 14px rgba(160,240,250,0.35))`, em 1,0 s com back.out(1.6).
5. **Clarão quando o símbolo se completa.**
   - **Forma:** círculo de 900 px centrado no símbolo, com topo em 380 px, em gradiente radial:
     - `rgba(220,255,160,0.55)` em 0%;
     - `rgba(63,208,224,0.18)` em 35%;
     - transparente em 65%.
   - **Entrada:** escala 0,25→1,1 e opacidade 0→1 em 0,75 s, sine.inOut, aos 2,05 s.
   - **Saída:** opacidade →0 em 0,9 s, power2.in, aos 2,8 s.
6. **Nome e selo.**
   - **Nome:** revelado por máscara da esquerda para a direita, de `inset(0 100% 0 0)` a `inset(0 0% 0 0)`, com opacidade 0→1, em 0,7 s, power3.inOut, aos 2,45 s.
   - **Selo "LOG":** y 18→0, escala 0,6→1 e opacidade 0→1 em 0,45 s, back.out(3), aos 3,05 s.
7. **Linha e lema.**
   - **Linha:** 300×3 px centrada em y = 640, gradiente `#8fc347`→`#3fd0e0` e brilho `0 0 14px #8fc347`. Cresce em scaleX 0→1 a partir do centro, 0,6 s, power2.inOut, aos 3,15 s.
   - **Lema:** "Seu parceiro **estratégico** para operações offshore", centralizado em y = 672, em Montserrat 600, 40 px, branco, com uma palavra por span. As palavras entram com opacidade 0→1, y 22→0 e desfoque 6→0, em 0,45 s power3.out, intervalo de 0,06 s, aos 3,25 s.
   - **Palavra-chave "estratégico":** `#c6f25a`, peso 800 e `text-shadow 0 0 22px rgba(198,242,90,0.45)`, com escala 0,9→1 em back.out(3) aos 3,55 s.
   - Tudo fica parado até 4,4 s.
8. **Som.**
   - impacto grave e acorde de Ré com nona (D3, A3, D4, F#4, A4) cerca de 0,2 s antes da cartela;
   - o som de mar sobe quando a cartela entra;
   - um *chime* por volta de 2,25 s, com senos em D5, D6, A6 e D7 e decaimento exponencial;
   - cliques curtos perto de 2,85 s (selo LOG) e de 3,45 s (palavra-chave).

## 11. Pipeline técnico (mudanças em relação ao v1)
1. **Linha do tempo.** `timeline.js` ganha os 8 atos e as linhas da seção 7, com `DURATION = 145`. O diretor, os títulos, os cartões e o áudio leem dela, como hoje.
2. **3D.**
   - Módulos novos ou reescritos conforme a seção 9.2.
   - O rebocador sai.
   - A atracação, o cerco e a desatracação viram estados do diretor (`stateAt(t)`).
   - A travessia é um passe de pós-processamento.
3. **Motion.** As composições HyperFrames são refeitas com o sistema da seção 6.4:
   - cartões;
   - sonar;
   - Maré;
   - Eclipse;
   - capítulos;
   - painéis;
   - cartela.

   Os cartões e anéis seguem os pontos 3D pelas trilhas de tela exportadas.
4. **Fontes.** Montserrat local (woff2 do `@fontsource/montserrat`) para HTML e para os decalques em canvas do 3D.
5. **Áudio.** Retemporizado para 145 s, com os SFX novos da seção 6.6 e o som da cartela. A conferência `check_render.py` passa a esperar 145 s.
6. **Testes.**
   - Os atuais, adaptados.
   - Os de integridade da seção 9.5.
   - Cobertura dos 24 serviços.
   - Tempos da cartela iguais à especificação.
   - As 10 lixeiras com cor e rótulo certos.
   - Ausência do rebocador.
7. **Prévia.** 30 fps, o vídeo inteiro, com oclusão de ambiente em amostragem baixa e 3D numa resolução intermediária (no mínimo 1440×810).
   - **Meta de tempo, não teto:** cerca de 1,5 h para a camada 3D, mais a montagem. Vale a regra do v1: sem prazo definido, a prioridade é a qualidade.
   - O tempo por quadro é medido no primeiro bloco e informado ao cliente.
   - Se a estimativa da prévia completa passar de 2,5 h, o construtor para e pergunta antes de seguir.
8. **Final.** Só depois da validação: 1080p60 com todos os efeitos (oclusão completa e desfoque de movimento).
   - **Desfoque de movimento:** o número de subquadros acumulados por quadro é escolhido depois de medir o custo real. Se a estimativa passar de cerca de 24 h, usa-se um desfoque de movimento mais barato (por vetor de velocidade).
   - O tempo estimado é informado antes de começar.

## 12. O que fica para o construtor
- **Imagem e ritmo:** enquadramentos, curvas de câmera e ritmo fino, dentro dos tempos alvo (±5%) e da regra "respiro e impacto".
- **Objetos:**
  - o desenho dos interiores em corte e do barco de resposta;
  - os pictogramas das lixeiras;
  - os ícones dos cartões;
  - o HDRI exato de cada hora do dia, desde que seja CC0 e baixado para o projeto.
- **Textos:** a redação fina das frases e condições, mantendo o sentido do PDF, as condições técnicas e o limite de 7 palavras.
- **Efeitos:** a escolha exata do efeito de cada serviço, desde que cada um tenha pelo menos um evento visível e coerente com a prática real.
- **Animação e prévia:** a técnica de cada animação (curvas, partículas, shaders) e a resolução exata da prévia dentro da meta de tempo.
- **Compressão de tempo:** a dosagem fina das rampas de velocidade e das elipses (seção 6.5).

## 13. Pendências com o cliente (não bloqueiam a prévia)
Herdadas do v1:
1. Logo horizontal branca para o casco.
2. Confirmação do nome "Estaleiro São Tomé".
3. Validação da frase de simultaneidade.
4. Música definitiva.
5. Números reais.
6. Revisão técnica da OceanPact.

Novas:
7. **Paleta oficial.** Não foi possível abrir o site da OceanPact para conferir. A paleta verde e ciano vem da especificação de cartela do cliente.
8. **Frase do cerco.** Confirmar "Meio ambiente protegido desde a atracação" e se o estaleiro faz o cerco em toda atracação ou só nas operações de transferência.
9. **Barco de resposta.** Pode levar a marca OceanPact no costado?

## 14. Decisões tomadas pelo Claude (para conferência do cliente)
- **Formato:** duração de 145 s (2:25), em 8 atos que contam a escala completa no estaleiro.
- **Caminho técnico:** evoluir o motor atual (A). Modelos por IA só com créditos autorizados (B); render físico descartado (C).
- **Marca em movimento:** as ondas do símbolo como transição (Maré), os semicírculos dentro dos atos (Eclipse) e o anel de sonar como marca de cada evento.
- **Etiquetas e texto:** cartões de serviço grandes, em vez de etiquetas 3D pequenas, e marcadores de capítulo numerados.
- **Barreira de contenção:** cerco em 180° por um barco de resposta de cerca de 18 m com carretel próprio.
- **Ato 4:** interior em corte dentro do navio atracado, em vez de cenas no vazio.
- **Clímax e dossiê:** clímax sem explosão (afastamento, sonar e barra da janela de atracação) e dossiê de evidências sobre a cena real, no lugar do mundo claro.
- **Prévia:** oclusão de ambiente também na prévia, para que o realismo possa ser julgado nela.
- **Tempo de render:** metas medidas e informadas, não tetos rígidos. Paro para perguntar se a prévia passar de 2,5 h; na final, se o desfoque por subquadros passar de cerca de 24 h, troco por um mais barato.
- **Objetos estáticos:** galpões, pátio e cais são revisados com materiais novos, sem remodelagem completa. Todos os objetos animados são refeitos.
- **Processos longos:** comprimidos por rampa de velocidade em plano geral ou por elipse escondida por movimento de câmera.
- **Pessoas:** nunca em close de rosto.
- **Laranja:** só como cor do mundo, nunca de interface.
