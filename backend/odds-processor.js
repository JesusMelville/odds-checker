const {
  cleanEvento, cleanMercado, canonicalMercado, cleanTeam,
  es1X2, esSideA, esSideB, extraerLinea,
  esMercadoValido, esMercadoEquipo, sonComplementarias,
  eventosSimilares, esCuotaSospechosa, extraerScopeEquipo,
} = require('./normalization');

function normalizarEvento(n) {
  return cleanEvento(n);
}

function normalizarMercado(m, tipo_mercado) {
  return cleanMercado(m || tipo_mercado || '');
}

const IGNORED_MARKETS = ['1er tiempo', '2do tiempo', 'asiatico', 'asian', 'exacto', 'exact',
  'intervalo de goles', 'multigoles', 'goles exactos', 'handicap'];

function agruparPorLinea(items) {
  const grupos = new Map();
  for (const o of items) {
    const linea = extraerLinea(o.seleccion || '');
    const scope = extraerScopeEquipo(o.seleccion || '', o.mercado || '');
    const key = linea ? `${linea}__${scope}` : `___${scope}`;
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
      const aPre = oa.es_pre_live !== false && oa.es_pre_live !== 0 && oa.es_pre_live !== '0';
      const bPre = ob.es_pre_live !== false && ob.es_pre_live !== 0 && ob.es_pre_live !== '0';
      if (aPre !== bPre) continue;
      if (!sonComplementarias(oa.seleccion, ob.seleccion, oa.mercado, ob.mercado)) continue;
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
      const aPre = oa.es_pre_live !== false && oa.es_pre_live !== 0 && oa.es_pre_live !== '0';
      const bPre = ob.es_pre_live !== false && ob.es_pre_live !== 0 && ob.es_pre_live !== '0';
      if (aPre !== bPre) continue;
      if (!sonComplementarias(oa.seleccion, ob.seleccion, oa.mercado, ob.mercado)) continue;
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

function extractTeams(eventoStr) {
  const parts = (eventoStr || '').split(/\s+vs\.?\s+|\s+-\s+|\s+v\s+/i);
  if (parts.length >= 2) {
    return {
      t1: cleanTeam(parts[0]),
      t2: cleanTeam(parts[1]),
      raw1: parts[0].trim(),
      raw2: parts[1].trim()
    };
  }
  return null;
}

function normalizarSeleccion1X2(seleccion, oddEvento, canonicalTeams) {
  const s = (seleccion || '').toUpperCase().trim();
  if (/^X$/.test(s) || s === 'EMPATE' || s === 'DRAW' || s === 'TIE') return 'EMPATE';

  const selClean = cleanTeam(seleccion);

  if (canonicalTeams && canonicalTeams.t1 && canonicalTeams.t2) {
    if (selClean === canonicalTeams.t1 || (canonicalTeams.t1 && selClean.includes(canonicalTeams.t1)) || (canonicalTeams.t1 && canonicalTeams.t1.includes(selClean))) {
      return 'LOCAL';
    }
    if (selClean === canonicalTeams.t2 || (canonicalTeams.t2 && selClean.includes(canonicalTeams.t2)) || (canonicalTeams.t2 && canonicalTeams.t2.includes(selClean))) {
      return 'VISITANTE';
    }
  }

  // Check numeric 1 / 2 based on odd's own event orientation
  const oddTeams = extractTeams(oddEvento);
  if (oddTeams && canonicalTeams && oddTeams.t1 && oddTeams.t2) {
    const isFlipped = oddTeams.t1 === canonicalTeams.t2 && oddTeams.t2 === canonicalTeams.t1;
    if (/^1$/.test(s) || s === 'LOCAL' || s === 'HOME') {
      return isFlipped ? 'VISITANTE' : 'LOCAL';
    }
    if (/^2$/.test(s) || s === 'VISITANTE' || s === 'AWAY') {
      return isFlipped ? 'LOCAL' : 'VISITANTE';
    }
  }

  if (/^1$/.test(s) || s === 'LOCAL' || s === 'HOME') return 'LOCAL';
  if (/^2$/.test(s) || s === 'VISITANTE' || s === 'AWAY') return 'VISITANTE';
  return null;
}

function procesarTrios1X2(allOdds) {
  const odds1X2 = allOdds.filter(o => es1X2(o));
  if (!odds1X2.length) return [];

  const porEvento = new Map();
  for (const odd of odds1X2) {
    const isPreLive = odd.es_pre_live !== false && odd.es_pre_live !== 0 && odd.es_pre_live !== '0';
    const nEv = `${normalizarEvento(odd.evento)}__${isPreLive ? 'pre' : 'live'}`;
    if (!porEvento.has(nEv)) {
      const teams = extractTeams(odd.evento);
      porEvento.set(nEv, { 
        evento: odd.evento, 
        canonicalTeams: teams,
        liga: odd.liga || '', 
        deporte: odd.deporte || 'Futbol', 
        es_pre_live: isPreLive, 
        casas: new Map() 
      });
    }
    const ev = porEvento.get(nEv);
    if (!ev.casas.has(odd.casa)) ev.casas.set(odd.casa, { LOCAL: null, EMPATE: null, VISITANTE: null, raw: [] });
    const casa = ev.casas.get(odd.casa);
    const sel = normalizarSeleccion1X2(odd.seleccion, odd.evento, ev.canonicalTeams);
    const cuota = parseFloat(odd.cuota) || 0;
    if (cuota <= 0) continue;
    if (sel === 'LOCAL' && (!casa.LOCAL || cuota > casa.LOCAL.cuota)) casa.LOCAL = { cuota, seleccion: odd.seleccion, casa: odd.casa, es_pre_live: isPreLive };
    if (sel === 'EMPATE' && (!casa.EMPATE || cuota > casa.EMPATE.cuota)) casa.EMPATE = { cuota, seleccion: odd.seleccion, casa: odd.casa, es_pre_live: isPreLive };
    if (sel === 'VISITANTE' && (!casa.VISITANTE || cuota > casa.VISITANTE.cuota)) casa.VISITANTE = { cuota, seleccion: odd.seleccion, casa: odd.casa, es_pre_live: isPreLive };
    casa.raw.push({ seleccion: odd.seleccion, cuota, casa: odd.casa, sel, es_pre_live: isPreLive });
  }

  const trios = [];
  for (const ev of porEvento.values()) {
    const casasArr = Array.from(ev.casas.entries());

    const casasCompletas = casasArr.filter(([, c]) => c.LOCAL && c.EMPATE && c.VISITANTE);

    let bestSingleHouse = null;
    for (const [casaName, c] of casasCompletas) {
      const suma = (1 / c.LOCAL.cuota) + (1 / c.EMPATE.cuota) + (1 / c.VISITANTE.cuota);
      const roi = Math.round((1 / suma - 1) * 10000) / 100;
      if (!bestSingleHouse || suma < bestSingleHouse.suma) {
        bestSingleHouse = {
          casa: casaName,
          local: { cuota: c.LOCAL.cuota, seleccion: c.LOCAL.seleccion },
          empate: { cuota: c.EMPATE.cuota, seleccion: c.EMPATE.seleccion },
          visitante: { cuota: c.VISITANTE.cuota, seleccion: c.VISITANTE.seleccion },
          suma: Math.round(suma * 10000) / 10000,
          roi, esSurebet: suma < 1.0
        };
      }
    }

    const allLocal = [], allEmpate = [], allVisitante = [];
    for (const [casaName, c] of casasArr) {
      if (c.LOCAL) allLocal.push({ ...c.LOCAL, casa: casaName });
      if (c.EMPATE) allEmpate.push({ ...c.EMPATE, casa: casaName });
      if (c.VISITANTE) allVisitante.push({ ...c.VISITANTE, casa: casaName });
    }
    allLocal.sort((a, b) => b.cuota - a.cuota);
    allEmpate.sort((a, b) => b.cuota - a.cuota);
    allVisitante.sort((a, b) => b.cuota - a.cuota);

    let bestCrossHouse = null;
    if (allLocal.length && allEmpate.length && allVisitante.length) {
      let bestSuma = Infinity;
      let bestCombo = null;

      for (let i = 0; i < allLocal.length; i++) {
        for (let j = 0; j < allEmpate.length; j++) {
          for (let k = 0; k < allVisitante.length; k++) {
            const altCasas = new Set([allLocal[i].casa, allEmpate[j].casa, allVisitante[k].casa]);
            if (altCasas.size < 3) continue;
            const altSuma = (1 / allLocal[i].cuota) + (1 / allEmpate[j].cuota) + (1 / allVisitante[k].cuota);
            if (altSuma < bestSuma) {
              bestSuma = altSuma;
              bestCombo = { local: allLocal[i], empate: allEmpate[j], visitante: allVisitante[k], casas: altCasas };
            }
          }
        }
      }

      if (bestCombo) {
        const roi = Math.round((1 / bestSuma - 1) * 10000) / 100;
        bestCrossHouse = {
          local: { cuota: bestCombo.local.cuota, seleccion: bestCombo.local.seleccion, casa: bestCombo.local.casa },
          empate: { cuota: bestCombo.empate.cuota, seleccion: bestCombo.empate.seleccion, casa: bestCombo.empate.casa },
          visitante: { cuota: bestCombo.visitante.cuota, seleccion: bestCombo.visitante.seleccion, casa: bestCombo.visitante.casa },
          suma: Math.round(bestSuma * 10000) / 10000,
          roi, esSurebet: bestSuma < 1.0,
          casasDistintas: 3
        };
      }
    }

    const mejorCross = bestCrossHouse;
    if (!mejorCross) continue;

    trios.push({
      evento: ev.evento,
      liga: ev.liga,
      deporte: ev.deporte,
      es_pre_live: ev.es_pre_live,
      bestSingleHouse,
      bestCrossHouse: mejorCross,
      totalCasas: casasArr.length
    });
  }

  trios.sort((a, b) => {
    const roiA = a.bestCrossHouse?.roi ?? a.bestSingleHouse?.roi ?? -999;
    const roiB = b.bestCrossHouse?.roi ?? b.bestSingleHouse?.roi ?? -999;
    return roiB - roiA;
  });

  return trios;
}

function processAllOdds(allOdds) {
  const preLiveOdds = allOdds.filter(o => o.es_pre_live !== false);
  const liveOdds = allOdds.filter(o => o.es_pre_live === false);

  const preLiveEventNames = new Set(preLiveOdds.map(o => normalizarEvento(o.evento)));
  const liveEventNames = new Set(liveOdds.map(o => normalizarEvento(o.evento)));

  const { pares: allPares } = crearPares(allOdds);

  const allTrios1X2 = procesarTrios1X2(allOdds);
  const trios1X2PreLive = allTrios1X2.filter(t => t.es_pre_live);
  const trios1X2Live = allTrios1X2.filter(t => !t.es_pre_live);

  const allGrouped = crearGruposPorMercado(allOdds);
  const groupedMarkets = allGrouped.slice(0, 2000);
  const countCasas = new Set(allOdds.map(o => o.casa)).size;
  const maxRoi = allPares.length > 0 ? Math.max(...allPares.map(p => p.roi || 0)) : 0;

  const MAX_NORMAL_PAIRS = 500;

  const preLiveSurebets = [];
  const preLiveNormal = [];
  const liveSurebets = [];
  const liveNormal = [];

  for (const p of allPares) {
    const nEv = normalizarEvento(p.evento);
    const isPre = preLiveEventNames.has(nEv);
    if (p.esSurebet) {
      if (isPre) preLiveSurebets.push(p); else liveSurebets.push(p);
    } else if (preLiveNormal.length + liveNormal.length < MAX_NORMAL_PAIRS) {
      if (isPre) preLiveNormal.push(p); else liveNormal.push(p);
    }
  }

  const oddsPorCasa = {};
  for (const o of allOdds) {
    oddsPorCasa[o.casa] = (oddsPorCasa[o.casa] || 0) + 1;
  }

  const pairs = [...preLiveSurebets, ...liveSurebets, ...preLiveNormal, ...liveNormal];

  return {
    groupedMarkets, pairs,
    pairsPreLive: [...preLiveSurebets, ...preLiveNormal],
    pairsPreLiveSurebets: preLiveSurebets,
    pairsPreLiveNormal: preLiveNormal,
    pairsLive: [...liveSurebets, ...liveNormal],
    pairsLiveSurebets: liveSurebets,
    pairsLiveNormal: liveNormal,
    trios1X2: allTrios1X2,
    trios1X2PreLive,
    trios1X2Live,
    totalTrios1X2: allTrios1X2.length,
    maxRoi, countCasas, totalOdds: allOdds.length,
    oddsPorCasa,
    totalPairsFound: allPares.length,
    totalGroupedMarkets: allGrouped.length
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
  procesarTrios1X2, processAllOdds, matchOddsForBets, esSideA, esSideB, extraerLinea
};
