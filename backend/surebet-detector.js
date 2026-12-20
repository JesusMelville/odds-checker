/**
 * Surebet Detector - Node.js version
 * Ported from Python surebet_detector.py
 * Runs in-process in backend for zero-latency detection
 */

const {
  cleanEvento, cleanMercado, canonicalMercado,
  es1X2, esSideA, esSideB, extraerLinea,
  esMercadoValido, esMercadoEquipo, sonComplementarias,
  eventosSimilares, esCuotaSospechosa, esEventoVirtual, extraerScopeEquipo,
} = require('./normalization');

class SurebetDetector {
  constructor() {
    // Buffer: evento_key -> mercado -> casa -> { odds: [...], _ts: timestamp }
    this.buffer = new Map();
    this.maxPreLiveAge = 8 * 60 * 1000; // 8 minutes for pre-live
    this.maxLiveAge = 45 * 1000;        // 45 seconds for live
    this.maxEvents = 5000;
    // Map of active surebets by marketKey: `${eventoKey}:::${cMercado}` -> pair_key
    this.activeSurebetsByMarket = new Map();
  }

  /**
   * Registra una oportunidad y detecta surebets en tiempo real
   */
  registrarOportunidad(odd) {
    if (!odd || !odd.evento || !odd.casa || !odd.seleccion || !odd.cuota) return null;

    // Validate odd value
    const cuota = parseFloat(odd.cuota);
    if (isNaN(cuota) || cuota < 1.01 || cuota > 100) return null;

    // Validate market
    const mercadoRaw = odd.mercado || odd.tipo_mercado || '';
    if (!esMercadoValido(mercadoRaw)) return null;

    const nEvento = cleanEvento(odd.evento);
    const cMercado = canonicalMercado(mercadoRaw) || cleanMercado(mercadoRaw);
    const isPreLive = odd.es_pre_live !== false && odd.es_pre_live !== 0 && odd.es_pre_live !== '0';
    const eventoKey = `${nEvento}__${isPreLive ? 'pre' : 'live'}`;
    const mKey = `${eventoKey}:::${cMercado}`;

    // Cleanup old entries periodically
    if (this.buffer.size > this.maxEvents) {
      this._cleanup();
    }

    if (!this.buffer.has(eventoKey)) {
      this.buffer.set(eventoKey, { mercados: new Map(), _ts: Date.now(), eventoOriginal: odd.evento, isPreLive });
    }
    const ev = this.buffer.get(eventoKey);
    ev._ts = Date.now();

    if (!ev.mercados.has(cMercado)) {
      ev.mercados.set(cMercado, new Map());
    }
    const mercadoMap = ev.mercados.get(cMercado);

    // Store newest odd per casa per selection
    const casaKey = odd.casa;
    if (!mercadoMap.has(casaKey)) {
      mercadoMap.set(casaKey, { odds: [], _ts: Date.now() });
    }
    const casaData = mercadoMap.get(casaKey);
    casaData._ts = Date.now();

    // STRICT: Always update to the latest odd from scraper to prevent phantom/stale odds
    const existingIdx = casaData.odds.findIndex(o => o.seleccion === odd.seleccion);
    const oddItem = { ...odd, cuota, mercado: cMercado, _received: Date.now() };
    if (existingIdx >= 0) {
      casaData.odds[existingIdx] = oddItem;
    } else {
      casaData.odds.push(oddItem);
    }

    // Try to detect surebets for this mercado
    const sb = this._detectForMercado(ev.eventoOriginal || odd.evento, cMercado, odd.tipo_mercado, odd.liga, odd.deporte, isPreLive, mercadoMap);
    if (sb) {
      this.activeSurebetsByMarket.set(mKey, sb.pair_key);
      return sb;
    } else if (this.activeSurebetsByMarket.has(mKey)) {
      const prevKey = this.activeSurebetsByMarket.get(mKey);
      this.activeSurebetsByMarket.delete(mKey);
      if (this.onSurebetRemoved) this.onSurebetRemoved(prevKey);
      return null;
    }

    return null;
  }

  registrarLote(oddsArray) {
    const updatedMarkets = new Map();
    for (const odd of oddsArray) {
      if (!odd.evento || !odd.casa || !odd.seleccion || !odd.cuota) continue;
      const cuota = parseFloat(odd.cuota);
      if (isNaN(cuota) || cuota < 1.01 || cuota > 100) continue;

      const nEvento = cleanEvento(odd.evento);
      if (!nEvento) continue;
      const mercadoRaw = odd.mercado || odd.tipo_mercado || '1X2';
      if (!esMercadoValido(mercadoRaw)) continue;
      const cMercado = canonicalMercado(mercadoRaw) || cleanMercado(mercadoRaw);

      const isPreLive = odd.es_pre_live !== false && odd.es_pre_live !== 0 && odd.es_pre_live !== '0';
      if (!isPreLive) {
        const preKey = `${nEvento}__pre`;
        if (this.buffer.has(preKey)) {
          const preEv = this.buffer.get(preKey);
          for (const cM of preEv.mercados.keys()) {
            const staleMKey = `${preKey}:::${cM}`;
            if (this.activeSurebetsByMarket.has(staleMKey)) {
              const prevPk = this.activeSurebetsByMarket.get(staleMKey);
              this.activeSurebetsByMarket.delete(staleMKey);
              if (this.onSurebetRemoved) this.onSurebetRemoved(prevPk);
            }
          }
          this.buffer.delete(preKey);
        }
      }

      const eventoKey = `${nEvento}__${isPreLive ? 'pre' : 'live'}`;

      if (!this.buffer.has(eventoKey)) {
        this.buffer.set(eventoKey, {
          eventoOriginal: odd.evento,
          mercados: new Map(),
          _ts: Date.now(),
          isPreLive,
        });
      }
      const ev = this.buffer.get(eventoKey);
      ev._ts = Date.now();

      if (!ev.mercados.has(cMercado)) {
        ev.mercados.set(cMercado, new Map());
      }
      const mercadoMap = ev.mercados.get(cMercado);
      const casaKey = odd.casa;
      if (!mercadoMap.has(casaKey)) {
        mercadoMap.set(casaKey, { odds: [], _ts: Date.now() });
      }
      const casaData = mercadoMap.get(casaKey);
      casaData._ts = Date.now();

      const existingIdx = casaData.odds.findIndex(o => o.seleccion === odd.seleccion);
      const oddItem = { ...odd, cuota, mercado: cMercado, _received: Date.now() };
      if (existingIdx >= 0) {
        casaData.odds[existingIdx] = oddItem;
      } else {
        casaData.odds.push(oddItem);
      }

      const mKey = `${eventoKey}:::${cMercado}`;
      if (!updatedMarkets.has(mKey)) {
        updatedMarkets.set(mKey, {
          mKey,
          evento: ev.eventoOriginal || odd.evento,
          mercado: cMercado,
          tipo_mercado: odd.tipo_mercado,
          liga: odd.liga,
          deporte: odd.deporte,
          isPreLive,
          mercadoMap,
        });
      }
    }

    const surebets = [];
    for (const [mKey, info] of updatedMarkets.entries()) {
      const sb = this._detectForMercado(
        info.evento, info.mercado, info.tipo_mercado, info.liga, info.deporte, info.isPreLive, info.mercadoMap
      );
      if (sb) {
        this.activeSurebetsByMarket.set(mKey, sb.pair_key);
        surebets.push(sb);
      } else if (this.activeSurebetsByMarket.has(mKey)) {
        const prevKey = this.activeSurebetsByMarket.get(mKey);
        this.activeSurebetsByMarket.delete(mKey);
        if (this.onSurebetRemoved) this.onSurebetRemoved(prevKey);
      }
    }
    return surebets;
  }

  _cleanup() {
    const now = Date.now();
    for (const [key, ev] of this.buffer.entries()) {
      const maxAge = ev.isPreLive ? this.maxPreLiveAge : this.maxLiveAge;
      if (now - ev._ts > maxAge) {
        // Clean any active surebets
        for (const cMercado of ev.mercados.keys()) {
          const mKey = `${key}:::${cMercado}`;
          this.activeSurebetsByMarket.delete(mKey);
        }
        this.buffer.delete(key);
        continue;
      }
      for (const [mercado, casas] of ev.mercados.entries()) {
        const mKey = `${key}:::${mercado}`;
        for (const [casa, data] of casas.entries()) {
          if (now - data._ts > maxAge) {
            casas.delete(casa);
          }
        }
        if (casas.size < 2) {
          this.activeSurebetsByMarket.delete(mKey);
        }
        if (casas.size === 0) {
          ev.mercados.delete(mercado);
        }
      }
      if (ev.mercados.size === 0) {
        this.buffer.delete(key);
      }
    }
  }

  purgeAll() {
    this.buffer.clear();
    this.activeSurebetsByMarket.clear();
  }

  _detectForMercado(evento, mercado, tipo_mercado, liga, deporte, es_pre_live, casasMap) {
    const casas = Array.from(casasMap.entries()).filter(([, data]) => data.odds.length > 0);
    if (casas.length < 2) return null;

    const mCombined = `${mercado || ''} ${tipo_mercado || ''}`.toLowerCase();
    const is1X2 = /1x2|resultado|ganador|tres\s*vias|match\s*result|final/i.test(mCombined) && !/primer|1er|segund|2do|doble|dnb|anotan|mas\/menos|goles|tarjetas|corners|tiros/i.test(mCombined);

    if (is1X2) {
      return this._detect1X2(evento, mercado, liga, deporte, es_pre_live, casas);
    }

    return this._detect2Way(evento, mercado, liga, deporte, es_pre_live, casas);
  }

  _detect1X2(evento, mercado, liga, deporte, es_pre_live, casas) {
    const outcomes = { LOCAL: [], EMPATE: [], VISITANTE: [] };
    
    // Parse team names from event
    const parts = (evento || '').split(/\s+vs\.?\s+|\s+-\s+/i);
    const team1 = parts[0] ? cleanEvento(parts[0]) : '';
    const team2 = parts[1] ? cleanEvento(parts[1]) : '';

    for (const [casa, data] of casas) {
      for (const odd of data.odds) {
        const rawSel = (odd.seleccion || '').trim();
        const selUpper = rawSel.toUpperCase();
        const selClean = cleanEvento(rawSel);

        if (selUpper === '1' || selUpper === 'LOCAL' || selUpper === 'HOME' || (team1 && selClean.includes(team1))) {
          outcomes.LOCAL.push({ ...odd, casa });
        } else if (selUpper === 'X' || selUpper === 'EMPATE' || selUpper === 'DRAW' || selUpper === 'TIE' || selUpper === 'E') {
          outcomes.EMPATE.push({ ...odd, casa });
        } else if (selUpper === '2' || selUpper === 'VISITANTE' || selUpper === 'AWAY' || (team2 && selClean.includes(team2))) {
          outcomes.VISITANTE.push({ ...odd, casa });
        }
      }
    }

    // STRICT: All 3 outcomes (1, X, 2) MUST be present across the bookmakers
    if (!outcomes.LOCAL.length || !outcomes.EMPATE.length || !outcomes.VISITANTE.length) return null;

    outcomes.LOCAL.sort((a, b) => b.cuota - a.cuota);
    outcomes.EMPATE.sort((a, b) => b.cuota - a.cuota);
    outcomes.VISITANTE.sort((a, b) => b.cuota - a.cuota);

    let bestCombo = null;
    let bestSuma = Infinity;

    for (const local of outcomes.LOCAL) {
      for (const empate of outcomes.EMPATE) {
        for (const visitante of outcomes.VISITANTE) {
          // At least two distinct houses involved
          if (local.casa === empate.casa && empate.casa === visitante.casa) continue;
          
          const suma = (1 / local.cuota) + (1 / empate.cuota) + (1 / visitante.cuota);
          if (suma < bestSuma) {
            bestSuma = suma;
            bestCombo = { local, empate, visitante };
          }
        }
      }
    }

    if (!bestCombo || bestSuma >= 0.999) return null;

    const roi = Math.round((1 / bestSuma - 1) * 10000) / 100;
    if (roi <= 0.05 || roi > 30.0) return null;

    return this._buildSurebetResult({
      evento, mercado, liga, deporte, es_pre_live,
      casa_a: bestCombo.local.casa, cuota_a: bestCombo.local.cuota, seleccion_a: bestCombo.local.seleccion,
      casa_b: bestCombo.empate.casa, cuota_b: bestCombo.empate.cuota, seleccion_b: bestCombo.empate.seleccion,
      casa_c: bestCombo.visitante.casa, cuota_c: bestCombo.visitante.cuota, seleccion_c: bestCombo.visitante.seleccion,
      suma_inversas: Math.round(bestSuma * 10000) / 10000,
      roi_porcentaje: roi,
      es_surebet: true,
      tipo: '1X2'
    });
  }

  _detect2Way(evento, mercado, liga, deporte, es_pre_live, casas) {
    // 1X2 / 3-way markets must NEVER be processed as 2-way surebets
    const mLower = (mercado || '').toLowerCase();
    if (mLower === '1x2' || /^(1x2|resultado final|resultado del partido|ganador del partido)$/i.test(mLower)) {
      return null;
    }

    const lineGroups = new Map();

    for (const [casa, data] of casas) {
      for (const odd of data.odds) {
        const linea = extraerLinea(odd.seleccion || '') || 'general';
        const sideA = esSideA(odd.seleccion || '');
        const sideB = esSideB(odd.seleccion || '');

        if (!sideA && !sideB) continue;

        const scope = extraerScopeEquipo(odd.seleccion || '', odd.mercado || '');
        const key = `${linea}__${scope}`;
        if (!lineGroups.has(key)) lineGroups.set(key, { sideA: [], sideB: [] });
        const group = lineGroups.get(key);

        if (sideA) group.sideA.push({ ...odd, casa });
        if (sideB) group.sideB.push({ ...odd, casa });
      }
    }

    let bestResult = null;
    let bestRoi = -Infinity;

    for (const [lineKey, group] of lineGroups.entries()) {
      if (!group.sideA.length || !group.sideB.length) continue;

      group.sideA.sort((a, b) => b.cuota - a.cuota);
      group.sideB.sort((a, b) => b.cuota - a.cuota);

      for (const a of group.sideA) {
        for (const b of group.sideB) {
          if (a.casa === b.casa) continue;
          if (!sonComplementarias(a.seleccion, b.seleccion, a.mercado, b.mercado)) continue;
          const ca = a.cuota;
          const cb = b.cuota;
          const suma = (1 / ca) + (1 / cb);
          if (suma >= 0.999) continue;
          const roi = Math.round((1 / suma - 1) * 10000) / 100;
          if (roi <= 0.05 || roi > 30.0) continue;
          if (roi > bestRoi) {
            bestRoi = roi;
            bestResult = {
              evento, mercado: (mercado || '').split('___')[0], liga, deporte, es_pre_live,
              casa_a: a.casa, cuota_a: a.cuota, seleccion_a: a.seleccion,
              casa_b: b.casa, cuota_b: b.cuota, seleccion_b: b.seleccion,
              suma_inversas: Math.round(suma * 10000) / 10000,
              roi_porcentaje: roi,
              es_surebet: true,
              tipo: '2WAY'
            };
          }
        }
      }
    }

    if (!bestResult) return null;
    return this._buildSurebetResult(bestResult);
  }

  _buildSurebetResult(data) {
    const pairKey = this._generatePairKey(data);
    const stakeTotal = 100; // Base stake for calculation
    const invA = 1 / data.cuota_a;
    const invB = 1 / data.cuota_b;
    const invC = data.cuota_c ? (1 / data.cuota_c) : 0;
    const sumInv = invA + invB + invC;

    const stakeA = (stakeTotal * invA) / sumInv;
    const stakeB = (stakeTotal * invB) / sumInv;
    const stakeC = data.cuota_c ? (stakeTotal * invC) / sumInv : null;

    let riesgoVoid = false;
    let razonRiesgo = null;

    if (data.roi_porcentaje > 25.0) {
      riesgoVoid = true;
      razonRiesgo = `ROI anómalo (${data.roi_porcentaje}%). Alto riesgo de cuota errónea o anulación por la casa (Palpable Error).`;
    }

    return {
      pair_key: pairKey,
      evento: data.evento,
      evento_key: cleanEvento(data.evento),
      mercado: data.mercado,
      casa_a: data.casa_a,
      cuota_a: data.cuota_a,
      seleccion_a: data.seleccion_a,
      casa_b: data.casa_b,
      cuota_b: data.cuota_b,
      seleccion_b: data.seleccion_b,
      casa_c: data.casa_c || null,
      cuota_c: data.cuota_c || null,
      seleccion_c: data.seleccion_c || null,
      suma_inversas: data.suma_inversas,
      roi_porcentaje: data.roi_porcentaje,
      es_surebet: data.es_surebet != null ? data.es_surebet : (data.suma_inversas < 1.0),
      stake_a: Math.round(stakeA * 100) / 100,
      stake_b: Math.round(stakeB * 100) / 100,
      stake_c: stakeC ? Math.round(stakeC * 100) / 100 : null,
      riesgo_void: riesgoVoid,
      razon_riesgo: razonRiesgo,
      alertas: razonRiesgo ? [razonRiesgo] : null,
      estado: data.roi_porcentaje >= -20.0 ? 'activo' : 'bajo-roi',
      es_pre_live: data.es_pre_live ? 1 : 0,
      es_virtual: esEventoVirtual(data.evento) ? 1 : 0,
      timestamp: new Date().toISOString()
    };
  }

  _generatePairKey(data) {
    const casas = [data.casa_a, data.casa_b, data.casa_c].filter(Boolean).sort();
    const sels = [data.seleccion_a, data.seleccion_b, data.seleccion_c].filter(Boolean);
    return `${cleanEvento(data.evento)}|${data.mercado}|${casas.join('|')}|${sels.join('|')}`;
  }

  getStats() {
    let totalMercados = 0;
    let totalCasas = 0;
    let multiCasa = 0;
    for (const ev of this.buffer.values()) {
      for (const casas of ev.mercados.values()) {
        totalMercados++;
        const c = Array.from(casas.keys()).filter(k => k !== '_ts');
        totalCasas += c.length;
        if (c.length >= 2) multiCasa++;
      }
    }
    return {
      eventos: this.buffer.size,
      mercados: totalMercados,
      casas_total: totalCasas,
      mercados_multi_casa: multiCasa
    };
  }
}

// Singleton instance
let detectorInstance = null;

function getDetector() {
  if (!detectorInstance) {
    detectorInstance = new SurebetDetector();
  }
  return detectorInstance;
}

module.exports = { SurebetDetector, getDetector };