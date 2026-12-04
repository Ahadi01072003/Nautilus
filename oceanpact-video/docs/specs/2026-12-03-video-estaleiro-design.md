# Vídeo institucional: Serviços de Estaleiro OceanPact LOG

**Documento de direção (design) · 03/12/2026**
Status: **aprovado pelo cliente em 03/12/2026**. Nada é produzido antes da aprovação deste documento e do aviso de início, que dá ao cliente a chance de trocar o modelo de IA e o nível de esforço da sessão. O navio-herói não muda.

---

## 1. Intenção e porquê

Um filme institucional de cerca de 2 minutos que **vende os serviços de estaleiro da OceanPact a armadores e operadores offshore**. O PDF de origem diz isso na página 9: "estrutura sugerida para apresentar a armadores e operadores offshore".

- **Primeira plateia:** diretoria e CEO da OceanPact. O vídeo precisa causar espanto e soar como experiência cinematográfica e imersiva, não como mais um vídeo corporativo.
- **Plateia final:** clientes, isto é, armadores e operadores offshore. Eles compram **disponibilidade**: cada dia parado é um dia fora de operação. Também compram **segurança** e **comprovação**.
- **Tese do portfólio (PDF, p. 1, 2 e 8):** manutenção completa **com a embarcação flutuando e atracada no cais**. O navio não precisa se deslocar, e o cais é o estaleiro.

### Critério de sucesso
1. A diretoria reage com surpresa nos primeiros 15 s.
2. Ao final, um armador consegue dizer o que o estaleiro faz, sem dique e com o navio atracado, e por que isso vale para ele.
3. **Todos os 24 serviços do PDF aparecem** de forma identificável (ver seção 6).

## 2. Objetivos, não-objetivos e antiobjetivos

**Objetivos**
- Os 24 serviços aparecem, cada um com a condição técnica que o PDF lhe dá.
- Há imersão cinematográfica: plano contínuo, nenhum corte seco gratuito, câmera em movimento constante e som que acompanha.
- O 3D é realista em todos os modelos, no nível do Parcel dos Reis do vídeo Base Açu.
- O motion graphics é moderno, a partir das referências enviadas (seção 4).

**Não-objetivos**
- Mostrar docagem em dique seco, retirada de eixo, desmontagem pesada ou reparo extenso do casco submerso. O PDF, na p. 2, coloca tudo isso fora do escopo.
- Mostrar a propulsão principal. O PDF fala de **motores auxiliares**, bombas, compressores e grupos geradores.
- Reproduzir o layout real de algum estaleiro. O estaleiro é **estilizado** (decisão do cliente).
- Fazer narração em off, nesta versão.

**Antiobjetivos (o que faria o vídeo falhar mesmo tecnicamente pronto)**
- Parecer apresentação de slides ou painel de dados.
- Parecer banco de imagens genérico ou "IA".
- Mostrar **qualquer prática insegura**: solda sem vigia de fogo, içamento sem área isolada, mergulho sem apoio de superfície, espaço confinado sem monitoramento.
- **Inventar números**: comprimento de cais, capacidade de guindaste, equipe, certificações, clientes ou prazos.
- Afirmar que tudo é feito com equipe própria. O PDF cita "fornecedores homologados", "serviços de terceiros" e "prestador habilitado".
- Ficar lento e contemplativo demais, como documentário científico. O cliente pediu **bastante movimento**.

## 3. Restrições

| Item | Decisão |
|---|---|
| Formato | 16:9, 1920×1080 |
| Fluxo de render | **Prévia em 30 fps primeiro** (3D em meia resolução, sem oclusão ambiente). **Depois da validação do cliente**, versão final dedicada **Full HD em 60 fps**, com todos os efeitos |
| Prazo | sem prazo definido: prioridade é qualidade; o cliente avisa se surgir data. Se um dia o render não couber, cede nesta ordem: (1) serviços menores contados em motion graphics em vez de 3D completo, (2) efeitos secundários, (3) duração. Os 60 fps se mantêm |
| Duração | cerca de 2 min 15 s (135 s) |
| Idioma | PT-BR, só texto na tela |
| Navio-herói | **RSV Parcel dos Reis**, a partir do modelo do kit (`vessels.js › parcelDosReis`) |
| Local | **Estaleiro estilizado**, identificado como "Estaleiro São Tomé" (ver pendências, seção 10) |
| Assinatura | **OceanPact LOG** (logo fornecida, PNG com fundo transparente) |
| Pintura do casco | logo corporativa horizontal "símbolo + OceanPact" (**pendente:** o cliente vai enviar a versão branca horizontal) |
| Ambiente técnico | Sem GPU: o 3D renderiza por software (SwiftShader). A rede bloqueia CDNs, então todos os recursos ficam locais no projeto |
| Ferramentas | Kit 3D procedural (three.js r188, GSAP) e HyperFrames v0.10.10 com as skills `heygen-com/hyperframes`. Tudo verificado neste ambiente em 03/12/2026 |

## 4. Abordagens consideradas e escolhida

| | Conceito | Ganha | Custa |
|---|---|---|---|
| A | **Linha d'água**: plano contínuo seguindo o navio, que cruza a superfície | imersão e lugar concreto | render mais pesado; subaquático novo |
| B | **Raio-X**: navio num espaço escuro; o casco fica transparente e os sistemas acendem | o mais inovador, motion forte | perde a sensação de estaleiro real |
| C | **Uma janela no cais**: serviços em paralelo ligados ao casco por fluxos | mensagem comercial mais forte (disponibilidade) | risco de parecer painel de dados |

**Escolhida (aprovada pelo cliente): híbrido, com A como espinha, B como revelação e C como clímax.** Cada conceito sozinho perde algo essencial: A dá imersão sem argumento, B dá espanto sem lugar, C dá argumento sem emoção.

### Referências enviadas e o que cada uma empresta

| Referência | O que levamos | Como entra no contexto real |
|---|---|---|
| Convex Seascape Survey (site oceânico) | travessia da linha d'água, partículas com desfoque de profundidade, tipografia fina com respiro, perguntas como roteiro | a linha d'água é a fronteira do portfólio: pintura acima, inspeção abaixo |
| Labuan IBFC (Kasra Design) | esferas minimalistas, linhas que ligam pontos, forma que vira a próxima forma (*match cut*), objeto que substitui uma letra | os pontos de serviço no casco e a rede de fluxos cais→navio |
| Vaylens | tipografia cinética palavra por palavra, uma palavra em itálico serifado, texto em curva, marca usada como máscara de transição | as faixas do símbolo OceanPact como cortina entre blocos |
| Claude (spot) | fundo escuro, uma faísca única que vira o símbolo, brilho, grão, revelação com desfoque | a faísca **é** o arco de solda que abre o filme |

O fio comum é **um protagonista, nenhum corte seco, tipografia que respira, um único acento de cor e luz como matéria**.

## 5. Sistema estético (decisões criativas delegadas ao Claude)

### Cor
- **Base:** azul-petróleo OceanPact `#01425C` (medido na logo), petróleo profundo `#00222F`, branco gelo `#EEF3F5` e grafite `#15191C`.
- **Acento único:** laranja de solda e faísca `#FF6A1A`. No offshore, laranja é a cor de alerta e de salvatagem, o que justifica o acento no contexto.
- **Cores de função (só nos fluxos do cais):**
  - âmbar para diesel;
  - azul-claro para água;
  - amarelo para energia;
  - verde-acinzentado para resíduos.

  As cores aparecem sempre como linhas finas e luminosas, nunca como áreas chapadas.
- **Correção de cor:** a etalonagem do kit (sombras em petróleo, altas luzes âmbar, vinheta e grão). O amanhecer é frio e o entardecer quente.

### Dois mundos visuais alternados
1. **Escuro e cinematográfico** (referências Claude e Convex): o 3D realista dos serviços, a linha d'água e o subaquático.
2. **Claro e minimalista** (referência Labuan): poucos momentos de conceito, como a frase-tese e os selos de evidência, com fundo branco gelo, esferas e linhas.

### Tipografia
- **Display e corpo:** Inter, já instalada aqui, nos pesos Light, Regular e SemiBold.
- **Palavra de ênfase:** uma por frase, em itálico serifado (Instrument Serif, licença OFL, baixada para o projeto).
- **Comportamento:** entra palavra por palavra com desfoque→nítido. No máximo 7 palavras na tela ao mesmo tempo.

### Movimento
- **Regra "respiro e impacto":** momentos lentos (linha d'água, navio-herói) alternam com blocos rápidos de serviço (câmera ágil, cortes no tempo da trilha).
- **Transições:** nenhum corte seco gratuito. Usamos os recursos abaixo:
  - travessia da superfície;
  - plano de corte (fatia), reaproveitando a varredura do kit;
  - *match cut* por forma, por exemplo faísca→símbolo ou esfera→ponto de serviço;
  - cortina feita com as faixas do símbolo OceanPact.
- **Etiquetas 3D** (HUD do kit) que seguem os objetos, com ponto, linha-guia e painel de vidro. Cada serviço recebe **nome e condição técnica**.
- **Macros:** cada categoria tem pelo menos um plano macro, por exemplo faíscas, partículas magnéticas, névoa de tinta ou bolhas.

### Segurança visível (diferencial)
Cada serviço de risco mostra o controle certo, desenhado como luz no 3D:
- **Solda:** vigia de fogo, manta, extintor e etiqueta de permissão de trabalho (PT).
- **Içamento:** círculo de área isolada no chão e plano de içamento em linhas.
- **Mergulho:** mergulhador com umbilical de superfície e bandeira Alfa.
- **Espaço confinado:** vigia na escotilha e leitura do detector de gás.
- **Elétrica:** etiqueta de bloqueio (LOTO).
- **Transferência de combustível:** contenção e kit de emergência.

### Som (metade da imersão)
- A trilha é composta ou licenciada, com batida industrial sutil e uma camada orquestral nos momentos de respiro.
- O design de som é sincronizado por evento:
  - arco de solda;
  - abafado debaixo d'água e metálico no cais;
  - guindaste, cabos e água;
  - "clique" de cada selo.
- **SFX satisfatórios em todas as animações de motion** (pedido do cliente): cada entrada de texto, etiqueta 3D, selo, cortina e transição tem seu som curto e preciso, sincronizado ao quadro. Exemplos: *whoosh* nas transições e movimentos de câmera, *tick* ou clique suave em cada palavra ou etiqueta, *riser* antes de cada revelação, impacto grave no clímax, carimbo nos selos de evidência, zumbido elétrico na energia de terra, borbulhar no mergulho. Os sons devem ser discretos e nítidos, nunca cartunescos.
- Na prévia de 30 fps usamos trilha temporária sintetizada (`tools/make_audio.py` do kit). Na final, a trilha definitiva.

## 6. Roteiro cena a cena (cerca de 135 s)

Os tempos são alvo e podem variar ±10% na montagem. A coluna "PDF" mostra o número do serviço (categoria.serviço). **Os 24 aparecem.**

### Ato 1: Faísca (0:00–0:14)
| Tempo | Imagem | Texto na tela | PDF |
|---|---|---|---|
| 0:00–0:04 | Tela preta. Uma única faísca laranja desce e acende com brilho e grão. Som: estalo do arco de solda | (nenhum) | 1.1 (prenúncio) |
| 0:04–0:08 | A faísca se abre no **símbolo OceanPact**. As faixas onduladas se esticam e viram uma **linha horizontal**, que é a linha d'água | (nenhum) | |
| 0:08–0:14 | **De baixo d'água**, olhando para cima: o casco do Parcel dos Reis desliza sobre a luz, com raios, partículas e bolhas | "Cada dia parado é um dia *fora* de operação." | |

### Ato 2: O cais conecta (0:14–0:36)
| Tempo | Imagem | Texto na tela | PDF |
|---|---|---|---|
| 0:14–0:20 | A câmera rompe a superfície. Plano aéreo do **Estaleiro São Tomé** ao amanhecer: cais, oficinas, guindaste, pátio. O navio encosta com rebocador e passa os cabos de amarração | "Manutenção completa. Com a embarcação *atracada*." | (tese) |
| 0:20–0:24 | Linha âmbar do caminhão-tanque até o bordo: diesel marítimo fluindo. Contenção e kit de emergência visíveis | Abastecimento de combustível · *por linha ou caminhão-tanque* | 3.1 |
| 0:24–0:27 | Mangote azul com medidor (o número gira) e linha azul-clara até os tanques de bordo | Água potável · *com medição* | 3.2 |
| 0:27–0:31 | Cabos amarelos do quadro de terra. HUD com 4 confirmações: tensão ✓ frequência ✓ aterramento ✓ conexão ✓. As chaminés param de soltar fumaça (motores desligados no cais) | Energia de terra · *shore power* | 3.4 |
| 0:31–0:36 | Linhas verde-acinzentadas saem do navio para caçambas segregadas por tipo, e um documento se forma (manifesto). Câmera recua: os 4 fluxos aparecem juntos, como rede de nós (Labuan) | Resíduos · *coleta segregada e documentada* | 3.3 |

### Ato 3: Raio-X (0:36–1:26)
| Tempo | Imagem | Texto na tela | PDF |
|---|---|---|---|
| 0:36–0:40 | A **varredura** atravessa o navio: o casco vira wireframe neon e depois fica translúcido, revelando os sistemas internos | "Por dentro, cada sistema." | (transição) |
| 0:40–0:44 | Macro: soldador no convés recuperando chapa e guarda-corpo. Faíscas laranja; ao lado, vigia de fogo e manta; etiqueta de PT | Soldagem e reparos estruturais · *trabalho a quente com permissão* | 1.1 |
| 0:44–0:48 | Praça de máquinas em corte: grupo gerador auxiliar, bomba e compressor. Peças giram e se separam em vista explodida, depois voltam | Motores auxiliares, bombas e geradores | 1.2 |
| 0:48–0:51 | Quadro elétrico abre as portas. Os circuitos acendem em caminho de luz; etiqueta LOTO | Manutenção elétrica | 1.3 |
| 0:51–0:54 | Unidade hidráulica: o fluido percorre linhas e válvulas em luz e um cilindro estende | Hidráulica e tubulações | 1.4 |
| 0:54–0:58 | A rede de incêndio acende em vermelho e pressuriza: bombas, válvulas, hidrantes, detectores | Combate a incêndio | 6.1 |
| 0:58–1:02 | Interior de tanque. Técnico com EPI, vigia na escotilha, leitura do detector de gás no HUD | Limpeza de tanques · *espaço confinado monitorado* | 6.2 |
| 1:02–1:05 | Partículas de ar percorrem dutos, ventilador e unidade de ar-condicionado; filtro trocado | Ventilação e climatização | 6.3 |
| 1:05–1:08 | Sensores acendem como esferas (Labuan) e se ligam por linhas até uma tela de supervisão | Automação e instrumentação | 6.4 |
| 1:08–1:11 | O casco volta ao realista. No costado, a ferrugem é removida e o tratamento anticorrosivo avança por varredura | Tratamento anticorrosivo | 2.3 |
| 1:11–1:14 | Pintura por varredura, só acima da linha d'água: névoa de tinta em macro, acesso em altura com plataforma e linha de vida | Pintura do costado · *acima da linha d'água* | 2.1 |
| 1:14–1:17 | Convés: piso, base, escada e defensa recuperados, em sequência rápida de três planos | Reparos no convés | 2.4 |
| 1:17–1:26 | A câmera **mergulha** pela linha d'água. Mergulhador com umbilical de superfície e um ROV percorrem hélice, leme, thrusters e tomadas de água. Linhas de varredura (scan) passam sobre as peças | Inspeção subaquática · *mergulhadores ou ROV, em áreas autorizadas* | 2.2 |

### Ato 4: Simultaneidade (1:26–1:48)
| Tempo | Imagem | Texto na tela | PDF |
|---|---|---|---|
| 1:26–1:30 | A câmera volta à superfície. O guindaste iça um equipamento; círculo de área isolada no chão e plano de içamento em linhas | Içamento · *com plano de içamento* | 4.1 |
| 1:30–1:33 | O equipamento desce no convés e se alinha às bases com guias de luz | Instalação de máquinas e acessórios | 4.2 |
| 1:33–1:36 | Um skid ou módulo passa do cais para o convés | Movimentação de módulos e contêineres | 4.3 |
| 1:36–1:39 | Do galpão, uma empilhadeira entrega caixas de sobressalentes ao costado | Cargas e sobressalentes | 4.4 |
| 1:39–1:48 | **Clímax.** A câmera sobe e se afasta: muitos serviços acontecem ao mesmo tempo, divididos em **zonas separadas** (proa, meia-nau, popa, cais), com as zonas de segurança brilhando e os fluxos pulsando. Combinações proibidas em operações simultâneas não aparecem juntas: nada de trabalho a quente perto da transferência de combustível, nada de mergulho sob carga suspensa ou com thrusters ou tomadas ligados. O mergulho só aparece no Ato 3 | "Tudo em *uma* janela de atracação." (**validar**, ver seção 10) | (todos) |

### Ato 5: Prova e partida (1:48–2:15)
| Tempo | Imagem | Texto na tela | PDF |
|---|---|---|---|
| 1:48–1:51 | Macro: partículas magnéticas se alinham sobre uma trinca e a revelam. Corta por forma para a onda do ultrassom | Ensaios não destrutivos · *visual, LP, PM, ultrassom* | 5.1 |
| 1:51–1:54 | Peso de teste suspenso, leitura da célula de carga e área isolada | Teste de carga · *certificação* | 5.2 |
| 1:54–1:56 | Manômetro com calibrador digital ao lado; o ponteiro estabiliza | Calibração de instrumentos | 5.3 |
| 1:56–1:59 | Baleeira e turco inspecionados | Salvatagem · *por prestador habilitado* | 5.4 |
| 1:59–2:04 | **Mundo claro.** Selos de evidência se empilham: relatório, certificado, registro fotográfico, teste, medição e aceite do cliente | "Cada serviço termina em *prova*." | (p. 9) |
| 2:04–2:10 | Entardecer. Cabos soltos, o Parcel dos Reis deixa o cais pronto para operar. Os 4 pilares aparecem palavra a palavra: Segurança · Agilidade · Equipe · Infraestrutura | (os pilares) | (p. 1) |
| 2:10–2:15 | As faixas do símbolo varrem a tela como cortina. Assinatura **OceanPact LOG** e a frase "Seu parceiro estratégico para operações offshore" | (assinatura) | |

### Conferência de cobertura (24/24)
- 1.1 ✓ 1.2 ✓ 1.3 ✓ 1.4 ✓
- 2.1 ✓ 2.2 ✓ 2.3 ✓ 2.4 ✓
- 3.1 ✓ 3.2 ✓ 3.3 ✓ 3.4 ✓
- 4.1 ✓ 4.2 ✓ 4.3 ✓ 4.4 ✓
- 5.1 ✓ 5.2 ✓ 5.3 ✓ 5.4 ✓
- 6.1 ✓ 6.2 ✓ 6.3 ✓ 6.4 ✓

## 7. Lista de produção 3D

O padrão de realismo é o do Parcel dos Reis no vídeo Base Açu: PBR triplanar, HDRI, sombras, oclusão ambiente, brilho e etalonagem. Cada modelo novo é revisado em 4 vistas (`tools/model_shot.cjs`) antes de entrar em cena.

**Reaproveitado do kit:**
- Parcel dos Reis (já renderizado e conferido em 03/12/2026);
- rebocador;
- guindaste treliçado;
- carreta (base para o caminhão-tanque);
- operário com EPI;
- cilindros hidráulicos, cabos e polias, guarda-corpos, escadas;
- galpões com ponte rolante;
- a varredura wireframe→realista;
- HUD, câmera em spline e pós-processamento.

**Novo:**
- **Estaleiro estilizado:**
  - cais com cabeços e defensas;
  - oficinas;
  - pátio;
  - quadro de energia de terra;
  - caçambas segregadas;
  - caminhão-tanque;
  - mangotes;
  - empilhadeira;
  - caixas e pallets;
  - skid.
- **Interior do navio em corte:**
  - praça de máquinas com grupo gerador auxiliar, bomba e compressor;
  - quadro elétrico;
  - unidade hidráulica;
  - rede de incêndio;
  - tanque;
  - dutos, ventilador e unidade de ar-condicionado;
  - sensores e tela de supervisão.
- **Personagens e ações:**
  - soldador com faíscas (sistema de partículas);
  - vigia de fogo;
  - pintor em plataforma com linha de vida;
  - técnico em espaço confinado com vigia.
- **Subaquático:**
  - superfície vista de baixo;
  - cáusticas;
  - raios de luz e névoa;
  - bolhas;
  - mergulhador com umbilical;
  - ROV;
  - hélice, leme, thrusters e tomadas de água detalhados.
- **Ensaios:**
  - yoke de partículas magnéticas com partículas;
  - sonda de ultrassom e forma de onda;
  - peso de teste com célula de carga;
  - manômetro e calibrador;
  - turco da baleeira (a baleeira já existe no modelo).

## 8. Pipeline técnico

1. Projeto em `oceanpact-video/`, com o kit adaptado e todos os recursos locais (three.js, GSAP, texturas, HDRI, fontes, logos).
2. **3D:** `director.js` reescrito com a nova linha do tempo da seção 6 (`stateAt(t)`, câmera em spline). `world.js` monta o estaleiro e o navio. Render quadro a quadro com `tools/render_world.cjs`, em processos paralelos.
3. **Motion e tipografia:** composições HyperFrames (HTML + GSAP) por cima da camada 3D.
4. **Áudio:** prévia com trilha sintetizada sincronizada por evento; final com trilha definitiva e mixagem.
5. **Montagem:** `tools/compose.sh` gera o MP4.
6. **Prévia:** 30 fps, 3D em meia resolução, sem oclusão ambiente. É entregue para validação.
7. **Final:** só depois da validação, 1920×1080 a **60 fps**, com todos os efeitos.
8. **Material de origem:** o PDF, as referências e as logos são copiados das uploads da sessão para `oceanpact-video/source/` no primeiro passo.
9. **Prévia completa e rápida:** a prévia de 30 fps traz o vídeo **inteiro e pronto** (todas as cenas, textos, motion e trilha temporária), só com qualidade de render menor (3D em meia resolução, sem oclusão ambiente e com menos amostras), para sair mais rápido.
10. **Revisões:** a aprovação da prévia trava a imagem (tempos e câmera). Depois dela só entram ajustes que não mudam o tempo, para não re-renderizar o 3D a 60 fps.
11. **Testes do kit:** trajetória de câmera sem atravessar objetos indevidamente, colisões e linha do tempo (`tools/test_*.mjs`), adaptados à nova cena.

O tempo de render por quadro ainda não foi medido na cena completa. Ele será medido no primeiro bloco e informado antes de se comprometer prazo.

## 9. O que fica para o construtor
- Enquadramentos exatos, curvas de câmera e ritmo fino, desde que respeitem os tempos alvo (±10%) e a regra "respiro e impacto".
- O desenho exato do estaleiro estilizado, desde que crível e sem imitar um estaleiro real específico.
- A redação final dos textos na tela, desde que mantenha o sentido do PDF, as condições técnicas e o limite de 7 palavras.
- A escolha da trilha temporária da prévia.

## 10. Pendências com o cliente (não bloqueiam a prévia)
1. **Logo corporativa horizontal branca** ("símbolo + OceanPact", SVG ou PNG grande) para o casco do Parcel dos Reis. Sem ela, o casco fica só com o símbolo.
2. **Nome do estaleiro na tela:** confirmar se aparece "Estaleiro São Tomé". O nome público pode ser outro depois da aquisição da Dock Brasil.
3. **Frase de simultaneidade** ("Tudo em uma janela de atracação"): é uma inferência do Claude, não está no PDF. Confirmar se a operação permite afirmar isso; se não, a frase muda para algo como "Tudo com o navio no cais".
4. **Música definitiva:** a prévia usa música temporária gerada aqui. Para a versão final, recomendação: a OceanPact escolhe uma faixa licenciada de biblioteca (ou contrata composição) **antes de aprovar a prévia**, para os cortes nascerem no tempo da música. O arquivo precisa ser enviado pelo cliente, porque o Claude não compra licenças nem baixa música de bibliotecas.
5. **Números reais**, se a diretoria quiser dados na tela (cais, capacidades, certificações). Hoje: **nenhum número**.
6. **Revisão técnica e de segurança:** o cliente vai passar o documento para um revisor da OceanPact. A produção segue em paralelo, e as correções entram quando chegarem, antes de a imagem ser travada.

## 11. Decisões tomadas pelo Claude (para conferência do cliente)
- Duração de cerca de 135 s, sem narração, texto em PT-BR.
- Paleta petróleo, gelo e grafite com acento laranja; cores de função só nos fluxos.
- Tipografia Inter com uma palavra em Instrument Serif itálico por frase.
- A ordem dos atos e dos serviços.
- O destaque de segurança visível em cada serviço de risco.
- A frase de abertura: "Cada dia parado é um dia fora de operação."
- Operações simultâneas no clímax separadas por zonas e sem combinações proibidas.
- A aprovação da prévia trava a imagem.
