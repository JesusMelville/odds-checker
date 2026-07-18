const TEAM_MAP = {
  'r.': 'real', 'atl.': 'atletico', 'athl.': 'atletico', 'd.': 'deportivo', 'n.': 'nacional',
  'u.': 'universidad', 'ind.': 'independiente', 'sp.': 'sporting', 'sport.': 'sporting',
  'belg.': 'belgrano', 'gim.': 'gimnasia', 'inst.': 'instituto', 'est.': 'estudiantes',
  'col.': 'colon', 'arg.': 'argentinos', 's.': 'san', 'sa.': 'santa', 'c.': 'club',
  'j.': 'juan', 'l.': 'los', 'la.': 'las', 'p.': 'puerto', 'sao': 'sao',
  'pal.': 'palmeiras', 'fla.': 'flamengo', 'flu.': 'fluminense', 'san.': 'santos',
  'cor.': 'corinthians', 'cru.': 'cruzeiro', 'gre.': 'gremio', 'int.': 'internacional',
  'vasc.': 'vasco', 'bot.': 'botafogo', 'fort.': 'fortaleza', 'bah.': 'bahia',
  'brag.': 'bragantino', 'cui.': 'cuiaba', 'juv.': 'juventude', 'bay.': 'bayern',
  'lev.': 'leverkusen', 'bor.': 'borussia', 'glad.': 'gladbach', 'chel.': 'chelsea',
  'ars.': 'arsenal', 'liv.': 'liverpool', 'manc.': 'manchester', 'tott.': 'tottenham',
  'spurs': 'tottenham', 'wolf.': 'wolves', 'newc.': 'newcastle', 'leic.': 'leicester',
  'ful.': 'fulham', 'brent.': 'brentford', 'bour.': 'bournemouth', 'nott.': 'nottingham',
};

function normalizarEvento(n) {
  let s = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [abbr, full] of Object.entries(TEAM_MAP)) {
    const re = new RegExp('\\b' + abbr.replace('.', '\\.') + '\\b', 'gi');
    s = s.replace(re, full);
  }
  return s.replace(/\b(ud|fc|cf|cd|sc|ac|ad|fbc|ec|club|sociedad|asociacion|deportivo|athletic|atletico|sporting|real|union|universidad|nacional|independiente|sport|sao)\b/gi, '')
    .replace(/\[f\]|\[m\]/g, '').replace(/vs/gi, '').replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

function normalizarMercado(m, tipo_mercado) {
  const raw = (m || tipo_mercado || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let s = raw.replace(/[^a-z0-9\s/]/g, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/ - (uefa|conmebol|concacaf|fifa|liga|primera|segunda|tercera|copa|champions|europa|sudamericana|libertadores|premier|serie|bundesliga|ligue|eredivisie|primeira|superliga|championship|league|cup|trophy|challenge|qualifiers|playoffs|clausura|apertura|final|regular|season|torneo|campeonato|division|grupo|fase|ronda|jornada|fecha|temporada)[^a-z0-9]*.*$/i, '');
  return s || 'MERCADO';
}

function es1X2(odd) {
  const m = (odd.mercado || odd.tipo_mercado || '').toUpperCase();
  return m.includes('1X2') || m.includes('1 X 2');
}

function esSideA(s) {
  if (!s) return false;
  const key = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/)[0] || '';
  return /^(M|MAS|MS|OVER|OV|SI|HOME|LOCAL|1)$/.test(key);
}

function esSideB(s) {
  if (!s) return false;
  const key = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/)[0] || '';
  return /^(MENOS|MNOS|UNDER|UND|NO|AWAY|VISITANTE|2)$/.test(key);
}

function extraerLinea(s) {
  if (!s) return null;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? m[1] : null;
}

const IGNORED_MARKETS = ['1er tiempo', '2do tiempo', 'asiatico', 'asian', 'exacto', 'exact',
  'intervalo de goles', 'multigoles', 'goles exactos', 'handicap'];

function agruparPorLinea(items) {
  const grupos = new Map();
  for (const o of items) {
    const linea = extraerLinea(o.seleccion || '');
    const key = linea || '_';
    if (!grupos.has(key)) grupos.set(key, []);
    grupos.get(key).push(o);
  }
  return grupos;
}

function procesarParLinea(sideA, sideB) {
  let mejorPar = null;
  for (const oa of sideA) {
    for (const ob of sideB) {
      if (oa.casa === ob.casa) continue;
      const ca = parseFloat(oa.cuota) || 0;
      const cb = parseFloat(ob.cuota) || 0;
      if (ca <= 0 || cb <= 0) continue;
      const si = (1 / ca) + (1 / cb);
      if (si >= 1.0) continue;
      const roi = Math.round((1 / si - 1) * 10000) / 100;
      if (!mejorPar || roi > mejorPar.roi) mejorPar = { odd1: oa, odd2: ob, sumaInv: si, roi };
    }
  }
  if (mejorPar) {
    return { ...mejorPar, esSurebet: true };
  }
  let mejorNo = null;
  for (const oa of sideA) {
    for (const ob of sideB) {
      if (oa.casa === ob.casa) continue;
      const ca = parseFloat(oa.cuota) || 0;
      const cb = parseFloat(ob.cuota) || 0;
      if (ca <= 0 || cb <= 0) continue;
      const si = (1 / ca) + (1 / cb);
      if (!mejorNo || si < mejorNo.sumaInv) mejorNo = { odd1: oa, odd2: ob, sumaInv: si, roi: 0, esSurebet: false };
    }
  }
  return mejorNo;
}

function procesarPares2Way(oddsList, key) {
  const sideA = oddsList.filter(o => esSideA(o.seleccion || ''));
  const sideB = oddsList.filter(o => esSideB(o.seleccion || ''));
  if (!sideA.length || !sideB.length) return [];

  const aPorLinea = agruparPorLinea(sideA);
  const bPorLinea = agruparPorLinea(sideB);
  const lineasComunes = [...aPorLinea.keys()].filter(k => k !== '_' && bPorLinea.has(k));

  const results = [];
  for (const linea of lineasComunes) {
    const r = procesarParLinea(aPorLinea.get(linea), bPorLinea.get(linea));
    if (r) results.push(r);
  }
  if (aPorLinea.has('_') && bPorLinea.has('_')) {
    const r = procesarParLinea(aPorLinea.get('_'), bPorLinea.get('_'));
    if (r) results.push(r);
  }
  return results;
}

function crearPares(odds) {
  const gruposOU = new Map();
  for (const odd of odds) {
    const mOriginal = (odd.mercado || odd.tipo_mercado || '').toLowerCase();
    if (IGNORED_MARKETS.some(k => mOriginal.includes(k))) continue;
    if (es1X2(odd)) continue;
    const sel = (odd.seleccion || '').toUpperCase();
    if (!esSideA(sel) && !esSideB(sel)) continue;
    const nEvento = normalizarEvento(odd.evento);
    const nMercado = normalizarMercado(odd.mercado || '', odd.tipo_mercado);
    const key = `${nEvento}__${nMercado}`;
    if (!gruposOU.has(key)) gruposOU.set(key, []);
    gruposOU.get(key).push(odd);
  }

  const pares = [];
  const surebetKeys = new Set();
  gruposOU.forEach((list, key) => {
    const results = procesarPares2Way(list, key);
    for (const r of results) {
      if (r.esSurebet) surebetKeys.add(key);
      const par = {
        evento: r.odd1.evento,
        deporte: r.odd1.deporte || 'Futbol',
        mercado: r.odd1.mercado || '',
        seleccion1: r.odd1.seleccion || '',
        seleccion2: r.odd2.seleccion || '',
        casaA: r.odd1.casa, cuotaA: r.odd1.cuota,
        casaB: r.odd2.casa, cuotaB: r.odd2.cuota,
        roi: r.roi, esSurebet: r.esSurebet,
        suma_inversas: r.sumaInv
      };
      pares.push(par);
    }
  });

  pares.sort((a, b) => {
    if (a.esSurebet !== b.esSurebet) return a.esSurebet ? -1 : 1;
    return (b.roi || 0) - (a.roi || 0);
  });

  return { pares, surebetKeys };
}

function crearGruposPorMercado(odds) {
  const grupos = new Map();
  for (const odd of odds) {
    const nEvento = normalizarEvento(odd.evento);
    const nMercado = normalizarMercado(odd.mercado || '', odd.tipo_mercado);
    const key = `${nEvento}__${nMercado}`;
    if (!grupos.has(key)) {
      grupos.set(key, {
        evento: odd.evento, mercado: odd.mercado || '',
        liga: odd.liga || '', tipo: odd.tipo_mercado || '', casas: {}
      });
    }
    const g = grupos.get(key);
    if (!g.casas[odd.casa]) g.casas[odd.casa] = [];
    g.casas[odd.casa].push({ seleccion: odd.seleccion || '', cuota: parseFloat(odd.cuota) || 0 });
  }
  return Array.from(grupos.values()).filter(g => Object.keys(g.casas).length >= 1)
    .sort((a, b) => a.evento.localeCompare(b.evento) || (a.mercado || '').localeCompare(b.mercado || ''));
}

function processAllOdds(allOdds) {
  const preLiveOdds = allOdds.filter(o => o.es_pre_live !== false);
  const liveOdds = allOdds.filter(o => o.es_pre_live === false);

  const { pares: allPares } = crearPares(allOdds);
  const { pares: preLivePares } = crearPares(preLiveOdds);
  const { pares: livePares } = crearPares(liveOdds);

  const groupedMarkets = crearGruposPorMercado(allOdds);
  const countCasas = new Set(allOdds.map(o => o.casa)).size;
  const maxRoi = allPares.length > 0 ? Math.max(...allPares.map(p => p.roi || 0)) : 0;

  const preLiveSurebets = preLivePares.filter(p => p.esSurebet);
  const preLiveNormal = preLivePares.filter(p => !p.esSurebet);
  const liveSurebets = livePares.filter(p => p.esSurebet);
  const liveNormal = livePares.filter(p => !p.esSurebet);
  const allSurebets = allPares.filter(p => p.esSurebet);
  const allNormal = allPares.filter(p => !p.esSurebet);
  const pairs = [...allSurebets, ...allNormal.slice(0, 200)];

  return {
    groupedMarkets, pairs,
    pairsPreLive: preLivePares,
    pairsPreLiveSurebets: preLiveSurebets,
    pairsPreLiveNormal: preLiveNormal,
    pairsLive: livePares,
    pairsLiveSurebets: liveSurebets,
    pairsLiveNormal: liveNormal,
    maxRoi, countCasas, totalOdds: allOdds.length
  };
}

function matchOddsForBets(bets, matchOdds) {
  if (!matchOdds) return bets;

  const keywordMap = {
    'goles': ['goles'],
    'corners': ['corners', 'esquinas', 'tiros de esquina'],
    'tarjetas': ['tarjetas', 'yellow', 'red'],
    'faltas': ['faltas', 'fouls'],
    'offsides': ['offsides', 'fueras'],
    'remates': ['remates', 'shots', 'tiros'],
    'remates_puerta': ['remates a puerta', 'shots on', 'remates puerta', 'tiros a puerta']
  };

  for (const bet of bets) {
    const keywords = keywordMap[bet.tipo] || [bet.tipo];
    const casaOdds = [];

    for (const [casa, mercados] of Object.entries(matchOdds)) {
      for (const m of mercados) {
        const mk = m.mercado.toLowerCase();
        if (!keywords.some(kw => mk.includes(kw))) continue;

        if (mk.includes('1er tiempo') || mk.includes('2do tiempo') || mk.includes('primer tiempo') || mk.includes('primer') || mk.includes('1°')) {
          continue;
        }

        for (const sel of m.selections) {
          const sl = sel.seleccion.toLowerCase();
          if (sl.includes('mas') || sl.includes('más') || sl.includes('over')) {
            if (sl.includes(bet.line)) {
              casaOdds.push({ casa, cuota: sel.cuota });
            }
          }
        }
      }
    }

    casaOdds.sort((a, b) => b.cuota - a.cuota);
    bet.bestOdds = casaOdds;

    if (casaOdds.length > 0) {
      const bestCuota = casaOdds[0].cuota;
      const probDecimal = bet.prob / 100;
      bet.ev = probDecimal * bestCuota - 1;
    } else {
      bet.ev = null;
    }
  }
  return bets;
}

module.exports = {
  normalizarEvento, normalizarMercado, crearPares, crearGruposPorMercado,
  processAllOdds, matchOddsForBets, esSideA, esSideB, extraerLinea
};
