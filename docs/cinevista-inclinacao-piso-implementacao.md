# CineVista --- Implementação da Inclinação do Piso e das Fileiras

**Documento técnico**\
**Versão:** 1.0\
**Data:** 03/12/2026\
**Escopo:** Inclinação progressiva do piso, elevação das fileiras,
posicionamento das poltronas e sincronização das câmeras 3D.

------------------------------------------------------------------------

## 1. Objetivo

Este documento descreve como implementar no CineVista uma sala de cinema
cujo piso sobe progressivamente da primeira fileira, próxima à tela, até
a última fileira, localizada no fundo da sala.

A intenção é reproduzir a configuração comum de uma sala de cinema:

-   A fileira dianteira fica na região mais baixa.
-   Cada fileira posterior fica mais alta que a anterior.
-   As poltronas acompanham a inclinação do piso.
-   A câmera de pré-visualização acompanha a altura e a posição da
    poltrona selecionada.
-   A perspectiva da tela muda de acordo com a posição do assento.

A implementação deverá funcionar com o modelo 3D carregado no React
Three Fiber/Three.js e com o mapa 2D de assentos.

> **Importante:** a inclinação de 10° e o espaçamento de 1 metro
> apresentados neste documento são parâmetros iniciais para a simulação
> do CineVista. Não representam um projeto arquitetônico aprovado nem
> substituem cálculos de visibilidade, acessibilidade, segurança ou
> normas técnicas para uma sala real.

------------------------------------------------------------------------

## 2. Parâmetros iniciais

Utilizar os seguintes valores como configuração inicial, mantendo-os
centralizados em um arquivo de configuração para facilitar ajustes.

  ------------------------------------------------------------------------
  Parâmetro                            Valor inicial Descrição
  --------------------- ---------------------------- ---------------------
  Inclinação do piso                             10° Ângulo de subida em
                                                     direção ao fundo

  Distância entre                             1,00 m Espaçamento no eixo
  fileiras                                           horizontal da sala

  Altura de referência                        1,15 m Altura aproximada dos
  dos olhos                                          olhos acima do piso
                                                     local

  Fileira inicial                                  A Fileira mais próxima
                                                     da tela

  Sentido da subida                        A → fundo Cada fileira
                                                     posterior fica mais
                                                     alta
  ------------------------------------------------------------------------

A altura de referência dos olhos é um parâmetro visual inicial. O ideal
é manter também uma configuração separada para a altura do assento e a
altura dos olhos em relação à superfície da poltrona.

### 2.1. Conversão do ângulo

O Three.js utiliza radianos em operações trigonométricas. Converter o
ângulo em graus:

``` ts
const FLOOR_ANGLE_DEGREES = 10;
const FLOOR_ANGLE_RADIANS =
  FLOOR_ANGLE_DEGREES * (Math.PI / 180);
```

### 2.2. Elevação por fileira

A elevação entre fileiras é calculada por:

\[ `\Delta `{=tex}h = d `\cdot `{=tex}`\tan`{=tex}(`\theta`{=tex}) \]

Onde:

-   (`\Delta `{=tex}h): diferença de altura entre duas fileiras
    consecutivas;
-   (d): distância horizontal entre as fileiras;
-   (`\theta`{=tex}): inclinação do piso.

Com inclinação de 10° e distância horizontal de 1 metro, a elevação
aproximada é de 0,1763 metro, ou 17,63 centímetros, por fileira.

Se o espaçamento informado representar a distância medida sobre a
superfície inclinada, a fórmula deverá ser ajustada. Para esta
implementação, considerar `rowSpacing` como distância horizontal no eixo
Z.

------------------------------------------------------------------------

## 3. Convenção de coordenadas 3D

Adotar uma convenção única em toda a aplicação:

-   **X:** largura da sala, da esquerda para a direita.
-   **Y:** altura.
-   **Z:** profundidade da sala.
-   **Tela:** localizada na região frontal, em um valor menor de Z.
-   **Fileira A:** primeira fileira, mais próxima da tela.
-   **Fileiras seguintes:** aumentam progressivamente no eixo Z.

Exemplo conceitual:

``` text
                    FUNDO DA SALA
                          ↑
                    Fileira J  (mais alta)
                    Fileira I
                    Fileira H
                    Fileira G
                    Fileira F
                    Fileira E
                    Fileira D
                    Fileira C
                    Fileira B
                    Fileira A  (mais baixa)
                          |
                       TELA
```

A orientação real do eixo Z pode ser diferente no modelo Blender. Se o
modelo utilizar o sentido inverso, adaptar a fórmula de profundidade,
mas manter a mesma convenção lógica no código.

------------------------------------------------------------------------

## 4. Criar uma configuração central da sala

Não espalhar valores de inclinação, espaçamento e altura por diversos
componentes. Criar um arquivo de configuração, por exemplo:

`frontend/src/three/config/cinemaConfig.ts`

``` ts
export const cinemaConfig = {
  floor: {
    angleDegrees: 10,
    rowSpacing: 1.0,
  },

  viewer: {
    eyeHeightAboveFloor: 1.15,
  },

  room: {
    firstRow: "A",
    rowCount: 10,
  },
};
```

Os valores deverão ser ajustados em um único local e utilizados pelo
mapa, pelas poltronas e pelas câmeras.

------------------------------------------------------------------------

## 5. Calcular a altura de cada fileira

Criar uma função responsável por calcular a elevação do piso conforme o
índice da fileira.

Arquivo sugerido:

`frontend/src/three/utils/rowGeometry.ts`

``` ts
import { cinemaConfig } from "../config/cinemaConfig";

const angle =
  cinemaConfig.floor.angleDegrees * (Math.PI / 180);

export function getRowHeight(rowIndex: number): number {
  const risePerRow =
    cinemaConfig.floor.rowSpacing * Math.tan(angle);

  return rowIndex * risePerRow;
}
```

O índice começa em zero:

-   Fileira A: índice 0;
-   Fileira B: índice 1;
-   Fileira C: índice 2;
-   E assim sucessivamente.

A fileira A terá elevação zero em relação ao piso de referência. As
demais terão elevação progressiva.

### 5.1. Exemplo de resultado

Considerando 10 fileiras, espaçamento horizontal de 1 metro e inclinação
de 10°:

  Fileira     Índice   Elevação aproximada
  --------- -------- ---------------------
  A                0                0,00 m
  B                1                0,18 m
  C                2                0,35 m
  D                3                0,53 m
  E                4                0,71 m
  F                5                0,88 m
  G                6                1,06 m
  H                7                1,23 m
  I                8                1,41 m
  J                9                1,59 m

Os valores são arredondados para apresentação. O cálculo no código
deverá preservar a precisão numérica.

------------------------------------------------------------------------

## 6. Posicionar as poltronas sobre o piso inclinado

Cada assento deverá possuir uma posição-base no eixo X e Z. A altura Y
deverá ser calculada usando o índice da fileira.

Exemplo de tipo:

``` ts
export type SeatGeometry = {
  id: string;
  row: string;
  rowIndex: number;
  number: number;
  x: number;
  z: number;
};
```

Função de posicionamento:

``` ts
import { getRowHeight } from "./rowGeometry";

export function getSeatPosition(seat: SeatGeometry) {
  return {
    x: seat.x,
    y: getRowHeight(seat.rowIndex),
    z: seat.z,
  };
}
```

No componente React Three Fiber:

``` tsx
function SeatModel({ seat }: { seat: SeatGeometry }) {
  const position = getSeatPosition(seat);

  return (
    <group position={[position.x, position.y, position.z]}>
      {/* Modelo 3D da poltrona */}
    </group>
  );
}
```

O grupo inteiro da poltrona deverá acompanhar a elevação da fileira.
Isso inclui assento, encosto, braços e demais partes do modelo.

Não alterar apenas a posição do assento visualmente, deixando o encosto
ou outros elementos na altura antiga.

------------------------------------------------------------------------

## 7. Inclinação e geometria do piso

Existem duas estratégias possíveis.

### Estratégia A --- Piso inclinado contínuo

Criar uma superfície inclinada única. Sua altura deverá corresponder à
elevação calculada para cada profundidade Z.

Uma função genérica para a altura do piso:

``` ts
export function getFloorHeight(z: number, frontZ: number) {
  const angle =
    cinemaConfig.floor.angleDegrees * (Math.PI / 180);

  return Math.tan(angle) * (z - frontZ);
}
```

Essa estratégia é indicada quando o piso será representado como uma
rampa contínua.

### Estratégia B --- Plataformas por fileira

Criar uma plataforma ou degrau para cada fileira, com elevação
crescente.

Essa estratégia pode ser visualmente mais apropriada para uma sala com
fileiras em patamares.

Nesse caso:

-   Cada fileira terá uma altura própria.
-   As poltronas serão posicionadas sobre o patamar correspondente.
-   O piso deverá conectar os patamares de forma visualmente coerente.
-   A altura de cada patamar deverá continuar sendo calculada pela mesma
    regra central.

**Recomendação para o CineVista:** começar com plataformas por fileira
caso o modelo de referência apresente degraus. Caso a intenção seja uma
rampa contínua, utilizar a Estratégia A. Não aplicar as duas estratégias
simultaneamente, pois isso poderia duplicar a elevação.

------------------------------------------------------------------------

## 8. Inclinar corretamente as poltronas

É importante distinguir duas coisas:

1.  A **posição da poltrona**, que sobe conforme a fileira.
2.  A **orientação da poltrona**, que depende da superfície onde ela
    está apoiada.

Se todas as fileiras estiverem sobre plataformas horizontais, as
poltronas poderão manter a orientação vertical normal, apenas em alturas
diferentes.

Se o piso for uma rampa contínua, decidir se o modelo das poltronas
deverá acompanhar a inclinação local ou permanecer vertical. Para uma
simulação de cinema, não inclinar automaticamente toda a poltrona em 10°
sem verificar o modelo de referência.

A posição e a orientação devem ser parâmetros separados no código.

------------------------------------------------------------------------

## 9. Sincronizar a câmera com a altura da fileira

Esta etapa é obrigatória. A câmera deverá acompanhar a elevação da
poltrona selecionada.

A posição da câmera deve considerar:

-   Coordenada X do assento.
-   Coordenada Z do assento.
-   Elevação da fileira.
-   Altura dos olhos acima do piso ou da poltrona.

Exemplo:

``` ts
export function getViewerCameraPosition(seat: SeatGeometry) {
  const seatFloorHeight = getRowHeight(seat.rowIndex);

  return {
    x: seat.x,
    y:
      seatFloorHeight +
      cinemaConfig.viewer.eyeHeightAboveFloor,
    z: seat.z,
  };
}
```

O valor de `eyeHeightAboveFloor` é uma referência inicial. Se a origem
da poltrona estiver no piso e o modelo tiver altura própria, ajustar a
altura para evitar que a câmera fique dentro do encosto ou acima da
posição esperada dos olhos.

A câmera deverá olhar para um ponto de referência da tela:

``` ts
camera.lookAt(
  screenCenter.x,
  screenCenter.y,
  screenCenter.z
);
```

O ponto de referência deverá ser consistente para todos os assentos. A
perspectiva lateral surgirá naturalmente porque a câmera estará
deslocada horizontalmente em relação ao centro da tela.

------------------------------------------------------------------------

## 10. Atualizar a transição suave da câmera

A transição entre assentos deverá animar a posição completa da câmera,
incluindo a nova altura.

Ao selecionar um assento em uma fileira posterior:

-   A câmera deverá subir.
-   A câmera deverá mudar sua profundidade.
-   A câmera deverá ajustar a orientação para a tela.

Ao selecionar um assento em uma fileira dianteira:

-   A câmera deverá descer.
-   A câmera deverá aproximar-se da tela.
-   A orientação deverá ser atualizada.

A animação deverá interpolar posição e rotação. Para a rotação, utilizar
quaternion slerp ou outra interpolação adequada.

Evitar atualizar somente o eixo X e Z, pois isso faria a câmera
permanecer na altura da fileira anterior.

### Critérios da animação

-   Duração inicial: 600 a 1.000 ms.
-   Movimento sem saltos.
-   Interpolação suave.
-   Nova seleção deverá substituir ou atualizar a animação em andamento.
-   A câmera deverá terminar exatamente na posição calculada para o
    assento escolhido.

------------------------------------------------------------------------

## 11. Atualizar o cálculo da distância até a tela

A distância deverá ser calculada utilizando a posição 3D do assento e um
ponto de referência da tela.

Exemplo com Three.js:

``` ts
import { Vector3 } from "three";

export function calculateSeatScreenDistance(
  seatPosition: Vector3,
  screenPosition: Vector3
) {
  return seatPosition.distanceTo(screenPosition);
}
```

É necessário decidir qual distância será exibida:

-   **Distância em linha reta:** entre a posição dos olhos e o centro da
    tela.
-   **Distância horizontal:** distância no plano do piso, ignorando a
    diferença de altura.
-   **Distância até o plano da tela:** distância perpendicular à
    superfície da tela.

Para a informação principal da interface, recomenda-se exibir a
distância em linha reta entre os olhos simulados e o centro da tela,
identificando-a como aproximada.

Não utilizar apenas o índice da fileira para estimar a distância, porque
os assentos laterais também possuem deslocamento horizontal.

------------------------------------------------------------------------

## 12. Sincronizar o mapa 2D

O mapa de assentos deverá continuar representando a organização vista de
cima. A elevação vertical das fileiras não deverá deslocar os assentos
no mapa de maneira que altere artificialmente os corredores.

O mapa e o ambiente 3D devem compartilhar:

-   Identificador do assento.
-   Fileira.
-   Número.
-   Coordenadas X e Z.
-   Índice da fileira.

O mapa não precisa representar o valor Y como deslocamento visual. A
altura será utilizada na cena 3D e na câmera.

Ao selecionar um assento no mapa:

1.  Obter o identificador.
2.  Localizar a geometria correspondente.
3.  Calcular a posição elevada da poltrona.
4.  Calcular a posição dos olhos.
5.  Animar a câmera até o destino.
6.  Atualizar distância e informações na interface.

------------------------------------------------------------------------

## 13. Ajustes necessários no modelo Blender

O modelo Blender deverá respeitar a mesma convenção de coordenadas
utilizada no frontend.

Antes de exportar:

-   Confirmar a orientação da tela e das fileiras.
-   Confirmar a escala do modelo.
-   Verificar se a primeira fileira está na região mais baixa.
-   Verificar se as fileiras traseiras sobem progressivamente.
-   Conferir se as poltronas estão apoiadas corretamente no piso ou nos
    patamares.
-   Conferir se os corredores acompanham a geometria do piso.
-   Aplicar ou verificar transformações necessárias.
-   Exportar em GLB/GLTF.

**Escolher uma única fonte para a inclinação:** ou o modelo Blender já
contém a inclinação, ou o frontend constrói a inclinação por código. Se
o modelo já estiver inclinado, não aplicar novamente a mesma elevação
aos objetos importados.

Uma alternativa é manter o modelo da sala nivelado no Blender e
posicionar poltronas e plataformas dinamicamente pelo código. Essa
abordagem facilita a geração de salas diferentes, mas exige que todos os
elementos da cena sejam posicionados de forma consistente.

------------------------------------------------------------------------

## 14. Testes obrigatórios

### 14.1. Testes geométricos

  Teste                       Resultado esperado
  --------------------------- -----------------------------------------------
  Fileira A                   Elevação igual a zero em relação à referência
  Fileira B                   Mais alta que A
  Fileira C                   Mais alta que B
  Última fileira              Maior elevação da sala
  Assentos da mesma fileira   Mesma elevação-base
  Assentos laterais           Mantêm sua coordenada X
  Piso e poltronas            Permanecem alinhados

### 14.2. Testes da câmera

  -----------------------------------------------------------------------
  Teste                               Resultado esperado
  ----------------------------------- -----------------------------------
  Selecionar fileira A                Câmera na menor altura

  Selecionar fileira traseira         Câmera mais alta

  Trocar entre fileiras               Transição vertical suave

  Selecionar assento lateral          Câmera deslocada horizontalmente

  Selecionar assento central          Câmera alinhada ao centro

  Selecionar rapidamente vários       Câmera termina no último
  assentos                            selecionado
  -----------------------------------------------------------------------

### 14.3. Testes visuais

-   Verificar se a tela não fica escondida por encostos.
-   Verificar se a câmera não atravessa poltronas.
-   Verificar se a altura dos olhos é plausível.
-   Verificar se a inclinação não cria fileiras excessivamente altas.
-   Verificar se a perspectiva da primeira e da última fileira é
    coerente.
-   Comparar a cena 3D com a referência visual do projeto.

------------------------------------------------------------------------

## 15. Ordem recomendada de implementação

Executar nesta ordem:

1.  Criar `cinemaConfig.ts` com ângulo e espaçamento.
2.  Criar a função `getRowHeight`.
3.  Garantir que cada assento possua `rowIndex`.
4.  Aplicar a elevação às poltronas.
5.  Construir ou ajustar o piso inclinado ou as plataformas.
6.  Atualizar o cálculo da posição da câmera.
7.  Atualizar a animação para interpolar também o eixo Y.
8.  Atualizar o cálculo da distância até a tela.
9.  Verificar a sincronização entre mapa e cena 3D.
10. Executar os testes geométricos e visuais.

------------------------------------------------------------------------

## 16. Critérios de conclusão

A implementação será considerada concluída quando:

-   A primeira fileira estiver na região mais baixa, próxima à tela.
-   Cada fileira posterior estiver mais alta que a anterior.
-   A elevação for calculada por uma configuração central.
-   As poltronas estiverem corretamente apoiadas no piso ou nos
    patamares.
-   A câmera acompanhar a altura do assento selecionado.
-   A transição de câmera animar os três eixos.
-   A distância até a tela utilizar coordenadas 3D.
-   Assentos laterais e centrais apresentarem perspectivas coerentes.
-   O mapa 2D continuar sincronizado com o ambiente 3D.
-   Não houver dupla aplicação da inclinação no modelo e no código.

------------------------------------------------------------------------

## 17. Resumo da decisão técnica

Para a primeira versão do CineVista, utilizar:

-   Inclinação inicial: 10°.
-   Espaçamento horizontal inicial entre fileiras: 1,00 m.
-   Elevação aproximada por fileira: 17,63 cm.
-   Primeira fileira: A, próxima à tela e na região mais baixa.
-   Elevação calculada por `rowIndex * rowSpacing * tan(angle)`.
-   Câmera na altura aproximada dos olhos, somada à elevação da fileira.
-   Distância calculada com coordenadas 3D.
-   Mapa 2D mantendo a disposição horizontal dos assentos.
-   Um único sistema de coordenadas compartilhado entre mapa, poltronas
    e câmeras.

**Diretriz principal:** a elevação da fileira deve ser calculada uma
única vez e reutilizada para posicionar o piso, as poltronas e a câmera.
Isso evita divergências entre o que o usuário seleciona no mapa e o que
ele visualiza na prévia 3D.
