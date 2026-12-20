const https = require('https');

const API_FOOTBALL_KEY = process.env.API_FOOTBALL_KEY;
const API_BASE = 'https://v3.football.api-sports.io';

const cache = new Map();
const CACHE_TTL = 30 * 60 * 1000;
const CACHE_MAX_SIZE = 500;
const apiStats = { total: 0, cached: 0, fresh: 0, errors: 0, byEndpoint: {} };

function cacheEvict() {
  if (cache.size <= CACHE_MAX_SIZE) return;
  const now = Date.now();
  for (const [key, val] of cache) {
    if (now - val.ts > CACHE_TTL) cache.delete(key);
  }
  if (cache.size > CACHE_MAX_SIZE) {
    const keys = [...cache.keys()];
    for (let i = 0; i < cache.size - CACHE_MAX_SIZE; i++) cache.delete(keys[i]);
  }
}

function apiGet(endpoint, params) {
  const key = endpoint + JSON.stringify(params);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    apiStats.cached++;
    return Promise.resolve(cached.data);
  }

  apiStats.total++;
  apiStats.byEndpoint[endpoint] = (apiStats.byEndpoint[endpoint] || 0) + 1;

  const qs = new URLSearchParams(params).toString();
  const url = `${API_BASE}${endpoint}?${qs}`;

  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'x-apisports-key': API_FOOTBALL_KEY } }, (res) => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.errors && Object.keys(json.errors).length > 0) {
            return resolve([]);
          }
          const data = json.response || [];
          apiStats.fresh++;
          cacheEvict();
          cache.set(key, { data, ts: Date.now() });
          resolve(data);
        } catch (e) { apiStats.errors++; resolve([]); }
      });
    });
    req.on('error', () => { apiStats.errors++; resolve([]); });
    req.setTimeout(10000, () => { req.destroy(); apiStats.errors++; resolve([]); });
  });
}

function poissonPMF(k, lambda) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i++) logP -= Math.log(i);
  return Math.exp(logP);
}

function poissonCDF(k, lambda) {
  let sum = 0;
  for (let i = 0; i <= k; i++) sum += poissonPMF(i, lambda);
  return Math.min(sum, 1);
}

function expectedValue(attack, defense, homeAdv = 1.0, adjust = 1.0) {
  const lam = (attack + defense) / 2;
  return Math.max(lam * homeAdv * adjust, 0.05);
}

function overUnderProbs(lambdaTotal, lines) {
  const result = {};
  for (const line of lines) {
    const threshold = Math.floor(line);
    const pOver = 1 - poissonCDF(threshold, lambdaTotal);
    result[`over_${line}`] = round(pOver * 100, 1);
    result[`under_${line}`] = round((1 - pOver) * 100, 1);
  }
  return result;
}

function scorelineMatrix(lam1, lam2, maxGoals = 6) {
  const matrix = [];
  for (let i = 0; i <= maxGoals; i++) {
    matrix[i] = [];
    for (let j = 0; j <= maxGoals; j++) {
      matrix[i][j] = poissonPMF(i, lam1) * poissonPMF(j, lam2);
    }
  }
  return matrix;
}

function topScorelines(matrix, topN = 3) {
  const flat = [];
  for (let i = 0; i < matrix.length; i++) {
    for (let j = 0; j < matrix[i].length; j++) {
      flat.push({ i, j, p: matrix[i][j] });
    }
  }
  flat.sort((a, b) => b.p - a.p);
  return flat.slice(0, topN).map(f => ({
    score: `${f.i}-${f.j}`,
    prob: round(f.p * 100, 1)
  }));
}

function round(v, d) { return Math.round(v * Math.pow(10, d)) / Math.pow(10, d); }

function extractStat(statsResponse, teamId, statType) {
  for (const block of statsResponse) {
    if (block.team && block.team.id === teamId) {
      for (const s of (block.statistics || [])) {
        if (s.type === statType) {
          const val = s.value;
          return val != null ? parseFloat(val) || 0 : 0;
        }
      }
    }
  }
  return 0;
}

function goalsForAgainst(matches, teamId) {
  const gf = [], gc = [];
  for (const m of matches) {
    const homeId = m.teams.home.id;
    const gh = m.goals.home || 0;
    const ga = m.goals.away || 0;
    if (homeId === teamId) { gf.push(gh); gc.push(ga); }
    else { gf.push(ga); gc.push(gh); }
  }
  if (!gf.length) return { f: 1, a: 1 };
  return { f: gf.reduce((a, b) => a + b, 0) / gf.length, a: gc.reduce((a, b) => a + b, 0) / gc.length };
}

async function statForAgainst(matches, teamId, statType) {
  const forVals = [], againstVals = [];
  const sliced = matches.slice(0, 8);
  const statPromises = sliced.map(async (m) => {
    const fixtureId = m.fixture.id;
    const homeId = m.teams.home.id;
    const awayId = m.teams.away.id;
    const opponentId = homeId === teamId ? awayId : homeId;
    const stats = await apiGet('/fixtures/statistics', { fixture: fixtureId });
    if (!stats || stats.length < 2) return null;
    return {
      f: extractStat(stats, teamId, statType),
      a: extractStat(stats, opponentId, statType)
    };
  });
  const results = await Promise.all(statPromises);
  for (const r of results) {
    if (!r) continue;
    if (r.f === 0 && r.a === 0) continue;
    forVals.push(r.f);
    againstVals.push(r.a);
  }

  const defaults = {
    'Corner Kicks': 4.5, 'Fouls': 11, 'Offsides': 1.5,
    'Total Shots': 10, 'Shots on Goal': 5, 'Yellow Cards': 1.5, 'Red Cards': 0.2
  };
  const def = defaults[statType] || 1;
  return {
    f: forVals.length ? forVals.reduce((a, b) => a + b, 0) / forVals.length : def,
    a: againstVals.length ? againstVals.reduce((a, b) => a + b, 0) / againstVals.length : def
  };
}

async function buildFeatures(team1Id, team2Id) {
  const [h2h, last1, last2] = await Promise.all([
    apiGet('/fixtures/headtohead', { h2h: `${team1Id}-${team2Id}`, last: 5 }),
    apiGet('/fixtures', { team: team1Id, last: 5 }),
    apiGet('/fixtures', { team: team2Id, last: 5 })
  ]);

  function combine(recentFn, teamId) {
    const recent = teamId === team1Id ? last1 : last2;
    const recentStats = recentFn(recent, teamId);
    const h2hStats = recentFn(h2h, teamId);
    return {
      f: 0.6 * recentStats.f + 0.4 * h2hStats.f,
      a: 0.6 * recentStats.a + 0.4 * h2hStats.a
    };
  }

  const g1 = goalsForAgainst(last1, team1Id);
  const g1h = goalsForAgainst(h2h, team1Id);
  const g2 = goalsForAgainst(last2, team2Id);
  const g2h = goalsForAgainst(h2h, team2Id);

  const f = {};
  f.team1_attack = 0.6 * g1.f + 0.4 * g1h.f;
  f.team1_defense = 0.6 * g1.a + 0.4 * g1h.a;
  f.team2_attack = 0.6 * g2.f + 0.4 * g2h.f;
  f.team2_defense = 0.6 * g2.a + 0.4 * g2h.a;

  const statsToLoad = [
    { key: 'corners', stat: 'Corner Kicks' },
    { key: 'cards', stat: 'Yellow Cards' },
    { key: 'shots', stat: 'Total Shots' },
    { key: 'shots_on', stat: 'Shots on Goal' },
    { key: 'fouls', stat: 'Fouls' },
    { key: 'offsides', stat: 'Offsides' }
  ];

  const statResults = await Promise.all(statsToLoad.map(async (s) => {
    const [r1, r2, h1, h2] = await Promise.all([
      statForAgainst(last1, team1Id, s.stat),
      statForAgainst(last2, team2Id, s.stat),
      statForAgainst(h2h, team1Id, s.stat),
      statForAgainst(h2h, team2Id, s.stat)
    ]);
    return { key: s.key, r1, r2, h1, h2 };
  }));
  for (const { key, r1, r2, h1, h2 } of statResults) {
    f[`team1_${key}_for`] = 0.6 * r1.f + 0.4 * h1.f;
    f[`team1_${key}_against`] = 0.6 * r1.a + 0.4 * h1.a;
    f[`team2_${key}_for`] = 0.6 * r2.f + 0.4 * h2.f;
    f[`team2_${key}_against`] = 0.6 * r2.a + 0.4 * h2.a;
  }

  return f;
}

async function getTopPlayers(teamId, seasons, teamExpectedGoals, topN = 5) {
  const playerStats = {};
  let totalTeamGoals = 0;

  const pagePromises = [];
  for (const season of seasons) {
    for (let page = 1; page <= 5; page++) {
      pagePromises.push(apiGet('/players', { team: teamId, season, page }));
    }
  }
  const allPages = await Promise.all(pagePromises);

  for (const pageData of allPages) {
    if (!pageData || !pageData.length) continue;
    for (const p of pageData) {
      const pid = p.player.id;
      if (!playerStats[pid]) {
        playerStats[pid] = { nombre: p.player.name, apariciones: 0, goles: 0, remates: 0, remates_a_puerta: 0 };
      }
      for (const stat of (p.statistics || [])) {
        if (stat.team && stat.team.id === teamId) {
          playerStats[pid].apariciones += (stat.games || {}).appearences || 0;
          playerStats[pid].goles += (stat.goals || {}).total || 0;
          playerStats[pid].remates += (stat.shots || {}).total || 0;
          playerStats[pid].remates_a_puerta += (stat.shots || {}).on || 0;
          totalTeamGoals += (stat.goals || {}).total || 0;
          }
      }
    }
  }

  if (totalTeamGoals === 0) totalTeamGoals = 1;

  const rows = [];
  for (const [pid, data] of Object.entries(playerStats)) {
    if (data.apariciones === 0) continue;
    const goalShare = data.goles / totalTeamGoals;
    const lambdaPlayer = teamExpectedGoals * goalShare;
    rows.push({
      nombre: data.nombre,
      apariciones: data.apariciones,
      goles: data.goles,
      remates_por_partido: round(data.remates / data.apariciones, 2),
      remates_a_puerta_por_partido: round(data.remates_a_puerta / data.apariciones, 2),
      prob_anota: round((1 - poissonPMF(0, lambdaPlayer)) * 100, 1)
    });
  }

  rows.sort((a, b) => b.prob_anota - a.prob_anota);
  return rows.slice(0, topN);
}

async function runPrediction(team1Id, team2Id, seasons = [2023, 2024, 2025, 2026]) {
  const features = await buildFeatures(team1Id, team2Id);

  const lam1Goals = expectedValue(features.team1_attack, features.team2_defense, 1.15);
  const lam2Goals = expectedValue(features.team2_attack, features.team1_defense);

  const matrix = scorelineMatrix(lam1Goals, lam2Goals);
  const probLocal = round(sumLower(matrix) * 100, 1);
  const probEmpate = round(sumDiag(matrix) * 100, 1);
  const probVisitante = round(sumUpper(matrix) * 100, 1);
  const marcadores = topScorelines(matrix);

  const golesTotal = lam1Goals + lam2Goals;
  const goles = {
    esperado_local: round(lam1Goals, 2),
    esperado_visitante: round(lam2Goals, 2),
    esperado_total: round(golesTotal, 2),
    ...overUnderProbs(golesTotal, [1.5, 2.5, 3.5])
  };

  const lam1C = expectedValue(features.team1_corners_for || 4.5, features.team2_corners_against || 4.5);
  const lam2C = expectedValue(features.team2_corners_for || 4.5, features.team1_corners_against || 4.5);
  const cornersTotal = lam1C + lam2C;
  const corners = {
    esperado_local: round(lam1C, 2), esperado_visitante: round(lam2C, 2), esperado_total: round(cornersTotal, 2),
    ...overUnderProbs(cornersTotal, [6.5, 7.5, 8.5, 9.5])
  };

  const cardsDefault1 = (features.team1_cards_for || 1.5) + (features.team1_cards_against || 1.5);
  const cardsDefault2 = (features.team2_cards_for || 1.5) + (features.team2_cards_against || 1.5);
  const lam1T = expectedValue(features.team1_cards_for || cardsDefault1, features.team2_cards_against || cardsDefault2);
  const lam2T = expectedValue(features.team2_cards_for || cardsDefault2, features.team1_cards_against || cardsDefault1);
  const tarjetasTotal = lam1T + lam2T;
  const tarjetas = {
    esperado_local: round(lam1T, 2), esperado_visitante: round(lam2T, 2), esperado_total: round(tarjetasTotal, 2),
    ...overUnderProbs(tarjetasTotal, [3.5, 4.5, 5.5])
  };

  const lam1F = expectedValue(features.team1_fouls_for || 11, features.team2_fouls_against || 11);
  const lam2F = expectedValue(features.team2_fouls_for || 11, features.team1_fouls_against || 11);
  const faltasTotal = lam1F + lam2F;
  const faltas = {
    esperado_local: round(lam1F, 2), esperado_visitante: round(lam2F, 2), esperado_total: round(faltasTotal, 2),
    ...overUnderProbs(faltasTotal, [17.5, 18.5, 19.5])
  };

  const lam1Off = expectedValue(features.team1_offsides_for || 1.5, features.team2_offsides_against || 1.5);
  const lam2Off = expectedValue(features.team2_offsides_for || 1.5, features.team1_offsides_against || 1.5);
  const offsidesTotal = lam1Off + lam2Off;
  const fuerasJuego = {
    esperado_local: round(lam1Off, 2), esperado_visitante: round(lam2Off, 2), esperado_total: round(offsidesTotal, 2),
    ...overUnderProbs(offsidesTotal, [1.5, 2.5, 3.5])
  };

  const lam1S = expectedValue(features.team1_shots_for || 10, features.team2_shots_against || 10);
  const lam2S = expectedValue(features.team2_shots_for || 10, features.team1_shots_against || 10);
  const rematesTotal = lam1S + lam2S;
  const remates = {
    esperado_local: round(lam1S, 2), esperado_visitante: round(lam2S, 2), esperado_total: round(rematesTotal, 2),
    ...overUnderProbs(rematesTotal, [19.5, 20.5, 21.5, 22.5])
  };

  const lam1SO = expectedValue(features.team1_shots_on_for || 5, features.team2_shots_on_against || 5);
  const lam2SO = expectedValue(features.team2_shots_on_for || 5, features.team1_shots_on_against || 5);
  const rematesPuertaTotal = lam1SO + lam2SO;
  const rematesPuerta = {
    esperado_local: round(lam1SO, 2), esperado_visitante: round(lam2SO, 2), esperado_total: round(rematesPuertaTotal, 2),
    ...overUnderProbs(rematesPuertaTotal, [6.5, 7.5, 8.5])
  };

  let jugadoresLocal = [], jugadoresVisitante = [];
  try {
    jugadoresLocal = await getTopPlayers(team1Id, seasons, lam1Goals, 5);
    jugadoresVisitante = await getTopPlayers(team2Id, seasons, lam2Goals, 5);
  } catch (e) { /* continue without player stats */ }

  const combinada = [];
  const umbral = 75;

  function buscarMejor(dict, titulo, tipo) {
    let best = null, maxP = 0;
    for (const [k, v] of Object.entries(dict)) {
      if (k.startsWith('over_') && typeof v === 'number' && v >= umbral && v > maxP) {
        const line = k.replace('over_', '');
        best = { text: `Over ${line} ${titulo}`, prob: v, tipo, line, tipo_apuesta: 'OVER' };
        maxP = v;
      }
    }
    return best;
  }

  for (const [dict, titulo, tipo] of [
    [goles, 'goles', 'goles'], [corners, 'corners', 'corners'],
    [tarjetas, 'tarjetas', 'tarjetas'], [faltas, 'faltas', 'faltas'],
    [fuerasJuego, 'offsides', 'offsides'], [remates, 'remates', 'remates'],
    [rematesPuerta, 'remates a puerta', 'remates_puerta']
  ]) {
    const opt = buscarMejor(dict, titulo, tipo);
    if (opt) combinada.push(opt);
  }

  return {
    resultado: { prob_victoria_local: probLocal, prob_empate: probEmpate, prob_victoria_visitante: probVisitante },
    top_marcadores: marcadores,
    goles, corners, tarjetas, faltas, fueras_juego: fuerasJuego, remates, remates_a_puerta: rematesPuerta,
    jugadores_local: jugadoresLocal, jugadores_visitante: jugadoresVisitante,
    combinada_recomendada: combinada
  };
}

function sumLower(m) {
  let s = 0;
  for (let i = 0; i < m.length; i++) for (let j = 0; j < i; j++) s += m[i][j];
  return s;
}
function sumDiag(m) {
  let s = 0;
  for (let i = 0; i < m.length; i++) s += m[i][i];
  return s;
}
function sumUpper(m) {
  let s = 0;
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m[i].length; j++) s += m[i][j];
  return s;
}

async function searchTeams(query) {
  const data = await apiGet('/teams', { search: query });
  return data.map(e => ({
    id: e.team.id,
    name: e.team.name,
    country: e.team.country,
    national: e.team.national,
    logo: e.team.logo,
    type: e.team.national ? 'Seleccion' : 'Club'
  }));
}

module.exports = { runPrediction, searchTeams, apiStats };
