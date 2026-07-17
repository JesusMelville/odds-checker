# Mercados por Casa — Nombres Canónicos

## OlimpoBet (API Kambi)

- **Goles - Mas/Menos** (unidad: goles)
- **Goles 1er Tiempo - Mas/Menos**
- **Goles 2do Tiempo - Mas/Menos**
- **Goles Asiatico - Mas/Menos**
- **Tarjetas - Mas/Menos** (unidad: tarjetas)
- **Tarjetas 1er Tiempo - Mas/Menos**
- **Tarjetas 2do Tiempo - Mas/Menos**
- **Tarjetas Asiatico - Mas/Menos**
- **Tiros de Esquina - Mas/Menos** (unidad: córners)
- **Tiros de Esquina 1er Tiempo - Mas/Menos**
- **Tiros de Esquina 2do Tiempo - Mas/Menos**
- **Tiros de Esquina Asiatico - Mas/Menos**
- **Faltas - Mas/Menos** (unidad: faltas)
- **Tiros al Arco - Mas/Menos** (unidad: tiros)
- **Tiros al Arco 1er Tiempo - Mas/Menos**
- **Tiros al Arco 2do Tiempo - Mas/Menos**
- **Tiros al Arco Asiatico - Mas/Menos**
- Versiones por equipo: se añade ` (Equipo)` al nombre

## RushBet (API Kambi)

Mismos nombres que OlimpoBet (Kambi). Sin Asiático.

- **Goles - Mas/Menos**
- **Goles 1er Tiempo - Mas/Menos**
- **Goles 2do Tiempo - Mas/Menos**
- **Tarjetas - Mas/Menos**
- **Tarjetas 1er Tiempo - Mas/Menos**
- **Tarjetas 2do Tiempo - Mas/Menos**
- **Tiros de Esquina - Mas/Menos**
- **Tiros de Esquina 1er Tiempo - Mas/Menos**
- **Tiros de Esquina 2do Tiempo - Mas/Menos**
- **Faltas - Mas/Menos**
- **Tiros al Arco - Mas/Menos**
- Versiones por equipo: se añade ` (Equipo)` al nombre

## Apuesta Total (API Kambi vía cookies, con OU codes)

- **Goles - Mas/Menos** (OU200, OU249, OU39, OU6001, OU1697)
- **Goles - Mas/Menos** por equipo (OU7)
- **Goles 1er Tiempo - Mas/Menos** (OU201)
- **Goles 1er Tiempo - Mas/Menos** por equipo (OU257)
- **Goles 2do Tiempo - Mas/Menos**
- **Goles Asiatico - Mas/Menos** (OU0)
- **Goles 1er Tiempo Asiatico - Mas/Menos** (OU1)
- **Tarjetas - Mas/Menos** (OU630, OU631)
- **Tarjetas - Mas/Menos** por equipo (OU632, OU633)
- **Tarjetas 1er Tiempo - Mas/Menos**
- **Tarjetas 2do Tiempo - Mas/Menos**
- **Tarjetas Asiatico - Mas/Menos**
- **Tiros de Esquina - Mas/Menos** (OU615, OU616)
- **Tiros de Esquina 1er Tiempo - Mas/Menos**
- **Tiros de Esquina 2do Tiempo - Mas/Menos**
- **Tiros de Esquina Asiatico - Mas/Menos** (OU619, OU620)
- **Faltas - Mas/Menos** (OU650, OU651)
- **Faltas - Mas/Menos** por equipo (OU652, OU653)
- **Tiros al Arco - Mas/Menos** (OU640, OU641)
- **Tiros al Arco - Mas/Menos** por equipo (OU642, OU643)
- **Tiros al Arco 1er Tiempo - Mas/Menos**
- **Tiros al Arco 2do Tiempo - Mas/Menos**
- **Tiros al Arco Asiatico - Mas/Menos**
- Versiones por equipo: se extrae del nombre `"Equipo: ..."` en la API

## Betano (API BetBuilder + DOM)

Nombres RAW de la API Betano (el scraper los normaliza a canónicos internamente):

| Nombre raw (API) | Unidad |
|---|---|
| **Total de Goles (Más/Menos)** / **Goles totales Más/Menos** | goles |
| **Más/Menos Goles en Primer Tiempo** | goles |
| **Más/Menos Goles en Segundo Tiempo** | goles |
| **Total de Tarjetas (Más/Menos)** / **Tarjetas Totales Más/Menos** / **Más/Menos Tarjetas** | tarjetas |
| **Total de tarjetas rojas** | tarjetas rojas |
| **Más/Menos Tarjetas en el Primer Tiempo** / **Total de Tarjetas (Más/Menos) Primer Tiempo** | tarjetas |
| **Más/Menos Tarjetas en el Segundo Tiempo** | tarjetas |
| **Total de Tiros de Esquina (Más/Menos)** / **Más/Menos Córners** | córners |
| **Córners en Primer Tiempo Más/Menos** / **Más/Menos Córners en Primer Tiempo** | córners |
| **Córners en Segundo Tiempo Más/Menos** / **Más/Menos Córners en el Segundo Tiempo** | córners |
| **Asiático (Más/Menos) Total de Córners** | córners |
| **Total de Tiros al Arco (Más/Menos)** / **Más/Menos Tiros al Arco** / **Tiros al Arco Más/Menos** | tiros |
| **Total de Faltas (Más/Menos)** / **Más/Menos Faltas** / **Faltas Más/Menos** | faltas |
| **Ambos equipos anotan** | — |
| **Ambos Equipos Anotan en el Primer Tiempo** | — |
| **Ambos Equipos Anotan en el Segundo Tiempo** | — |
| **Apuesta sin empate** | — |
| **1X2** (se envía como `1X2 - {liga}`) | — |

NOTA: Betano filtra mercados por equipo vía el campo `type` de la API (tipos con X/Y + dígito). No añade sufijo de equipo.

## Inkabet (API Direct)

- **Goles - Mas/Menos** (marketTemplateId: MTG2W, ESFMTOTAL, ESFMATOTAL)
- **1er Tiempo - Goles Mas/Menos** (1HTG)
- **2do Tiempo - Goles Mas/Menos** (MTHT2W)
- **Tarjetas - Mas/Menos** (COU en accordion)
- **Tiros de Esquina - Mas/Menos** (MTC en accordion)
- **Tiros de Esquina - Hándicap**
- **Tiros de Esquina - Más (3)**
- **Tiros de Esquina - Más**
- **Tiros de Esquina - Rango**
- **Tiros de Esquina - Par/Impar**
- **Tiros de Esquina - Número Exacto**
- **Carrera 2 Tiros de Esquina**
- **Carrera 3 Tiros de Esquina**
- **Equipo 1er Tiro de Esquina**
- **Tiempo 1er Tiro de Esquina**
- **1er Tiempo - Ambos Tiro de Esquina**
- **Faltas - Mas/Menos**
- **Tiros al Arco - Mas/Menos**
- **Ambos Equipos Anotan**
- Versiones por equipo: se añade ` (Equipo)` al nombre

## DoradoBet (API Altenar)

SOLO 4 mercados (la API no expone más):

- **Goles - Mas/Menos** (typeId: 18)
- **Goles 1er Tiempo - Mas/Menos** (typeId: 68)
- **Goles 2do Tiempo - Mas/Menos** (typeId: 90)
- **Ambos Equipos Anotan** (typeId: 29)
- Versiones por equipo en typeIds 19/20, 69/70, 91/92: se añade ` (Equipo)`

## Atlantic (API Altenar)

Mismos 4 que DoradoBet:

- **Goles - Mas/Menos** (typeId: 18)
- **Goles 1er Tiempo - Mas/Menos** (typeId: 68)
- **Goles 2do Tiempo - Mas/Menos** (typeId: 90)
- **Ambos Equipos Anotan** (typeId: 29)
- Versiones por equipo en typeIds 19/20, 69/70, 91/92: se añade ` (Equipo)`

## Stake (Browser API + DOM fallback)

- **Goles - Mas/Menos** (keys: total, goles, gol del partido)
- **Tarjetas - Mas/Menos** (keys: tarjetas, cards)
- **Tiros de Esquina - Mas/Menos** (keys: esquina, corners, corner)
- **Faltas - Mas/Menos** (keys: falta, fouls)
- **Tiros al Arco - Mas/Menos** (keys: tiro_al_arco, shots_on_target)
- **Ambos Equipos Anotan** (keys: bothscore)
- **Puntos - Mas/Menos** (keys: point_totals, unidad: puntos)

Sin versiones por equipo.

---

## Matriz de Cobertura

| Mercado | OlimpoBet | RushBet | Betano | Inkabet | ApuestaTotal | DoradoBet | Atlantic | Stake |
|---|---|---|---|---|---|---|---|---|
| Goles - Mas/Menos | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Goles 1er Tiempo | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | - |
| Goles 2do Tiempo | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | - |
| Goles Asiático | ✓ | - | - | - | ✓ | - | - | - |
| Goles 1er T Asiático | - | - | - | - | ✓ | - | - | - |
| Tarjetas - Mas/Menos | ✓ | ✓ | ✓ | ✓ | ✓ | - | - | ✓ |
| Tarjetas 1er Tiempo | ✓ | ✓ | ✓ | - | ✓ | - | - | - |
| Tarjetas 2do Tiempo | ✓ | ✓ | ✓ | - | ✓ | - | - | - |
| Tarjetas Asiático | ✓ | - | - | - | ✓ | - | - | - |
| Tarjetas Rojas | - | - | ✓ | - | - | - | - | - |
| Esquina - Mas/Menos | ✓ | ✓ | ✓ | ✓ | ✓ | - | - | ✓ |
| Esquina 1er Tiempo | ✓ | ✓ | ✓ | - | ✓ | - | - | - |
| Esquina 2do Tiempo | ✓ | ✓ | ✓ | - | ✓ | - | - | - |
| Esquina Asiático | ✓ | - | ✓ | - | ✓ | - | - | - |
| Esquina Hándicap | - | - | - | ✓ | - | - | - | - |
| Esquina Más(3)/Rango | - | - | - | ✓ | - | - | - | - |
| Esquina Par/Impar | - | - | - | ✓ | - | - | - | - |
| Esquina N° Exacto | - | - | - | ✓ | - | - | - | - |
| Carrera 2/3 Esq. | - | - | - | ✓ | - | - | - | - |
| 1er Tiro de Esq. | - | - | - | ✓ | - | - | - | - |
| Faltas - Mas/Menos | ✓ | ✓ | ✓ | ✓ | ✓ | - | - | ✓ |
| Tiros al Arco | ✓ | ✓ | ✓ | ✓ | ✓ | - | - | ✓ |
| Tiros al Arco 1er/2do | ✓ | ✓ | - | - | ✓ | - | - | - |
| Tiros al Arco Asiático | ✓ | - | - | - | ✓ | - | - | - |
| Ambos Equipos Anotan | - | - | ✓ | ✓ | - | ✓ | ✓ | ✓ |
| 1er/2do T - Ambos Anotan | - | - | ✓ | - | - | - | - | - |
| Puntos - Mas/Menos | - | - | - | - | - | - | - | ✓ |
| Apuesta Sin Empate | - | - | ✓ | - | - | - | - | - |
| 1X2 | - | - | ✓ | - | - | - | - | -

---

## Diferencias de Formato Entre Casas

**Kambi** (OlimpoBet, RushBet, ApuestaTotal):
`<Tipo> <Variante> - Mas/Menos`
Ej: `Goles 1er Tiempo - Mas/Menos`

**Betano**:
`<Variante> - <Tipo> Mas/Menos`
Ej: `1er Tiempo - Goles Mas/Menos`

**Inkabet**:
Usa formato Betano-style para medios tiempos, y nombres descriptivos para especiales de esquina.

**Altenar** (DoradoBet, Atlantic):
Solo typeIds, mapeo fijo a nombres Kambi-style.

**Stake**:
Nombres Kambi-style simples, sin variantes de medio tiempo ni asiático.
