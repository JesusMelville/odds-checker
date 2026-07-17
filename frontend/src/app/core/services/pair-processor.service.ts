import { Injectable } from '@angular/core';

const TEAM_MAP: Record<string, string> = {
  'r.': 'real', 'atl.': 'atletico', 'athl.': 'atletico', 'd.': 'deportivo', 'n.': 'nacional',
  'u.': 'universidad', 'ind.': 'independiente', 'sp.': 'sporting', 'sport.': 'sporting',
  'belg.': 'belgrano', 'gim.': 'gimnasia', 'inst.': 'instituto', 'est.': 'estudiantes',
  'col.': 'colon', 'arg.': 'argentinos', 'newells': 'newells', 'velez': 'velez',
  'lanus': 'lanus', 'boca': 'boca', 'river': 'river', 'racing': 'racing',
  'independiente': 'independiente', 's.': 'san', 'sa.': 'santa', 'c.': 'club',
  'j.': 'juan', 'l.': 'los', 'la.': 'las', 'p.': 'puerto', 'sao': 'sao',
  'pal.': 'palmeiras', 'fla.': 'flamengo', 'flu.': 'fluminense', 'san.': 'santos',
  'cor.': 'corinthians', 'cru.': 'cruzeiro', 'gre.': 'gremio', 'int.': 'internacional',
  'vasc.': 'vasco', 'bot.': 'botafogo', 'atlético-mg': 'atletico mineiro',
  'atlético-pr': 'atletico paranaense', 'fort.': 'fortaleza', 'bah.': 'bahia',
  'spaulo': 'sao paulo', 'brag.': 'bragantino', 'cui.': 'cuiaba', 'juv.': 'juventude',
  'vito.': 'vitoria', 'colocolo': 'colo colo', 'u. de chile': 'universidad de chile',
  'u. catolica': 'universidad catolica', 'palest.': 'palestino', 'coq.': 'coquimbo',
  'huach.': 'huachipato', 'ohig.': 'ohiggins', 'eve.': 'everton',
  'bay.': 'bayern', 'lev.': 'leverkusen', 'bor.': 'borussia', 'glad.': 'gladbach',
  'wolfs.': 'wolfsburg', 'main.': 'mainz', 'stutt.': 'stuttgart', 'frei.': 'freiburg',
  'aug.': 'augsburg', 'hoffen.': 'hoffenheim', 'chel.': 'chelsea', 'ars.': 'arsenal',
  'liv.': 'liverpool', 'manc.': 'manchester', 'tott.': 'tottenham', 'spurs': 'tottenham',
  'wolf.': 'wolves', 'newc.': 'newcastle', 'leic.': 'leicester', 'evert.': 'everton',
  'ful.': 'fulham', 'brent.': 'brentford', 'bour.': 'bournemouth', 'nott.': 'nottingham',
  'cry.': 'crystal palace', 'bright.': 'brighton', 'south.': 'southampton',
};

@Injectable({ providedIn: 'root' })
export class PairProcessorService {
  private _surebetsTemp: any[] = [];
  private _gruposConSurebet = new Set<string>();

  clearTemp() {
    this._surebetsTemp = [];
    this._gruposConSurebet = new Set();
  }

  get surebetsTemp(): any[] { return this._surebetsTemp; }
  get gruposConSurebet(): Set<string> { return this._gruposConSurebet; }

  normalizarEvento(n: string): string {
    let s = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    for (const [abbr, full] of Object.entries(TEAM_MAP)) {
      const re = new RegExp('\\b' + abbr.replace('.', '\\.') + '\\b', 'gi');
      s = s.replace(re, full);
    }
    return s.replace(/\b(ud|fc|cf|cd|sc|ac|ad|fbc|ec|club|sociedad|asociacion|deportivo|athletic|atletico|sporting|real|union|universidad|nacional|independiente|sport|sao)\b/gi, '')
      .replace(/\[f\]|\[m\]/g, '').replace(/vs/gi, '').replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  }

  normalizarMercado(m: string, odd?: any): string {
    const raw = (m || odd?.tipo_mercado || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let s = raw.replace(/[^a-z0-9\s/]/g, '').replace(/\s+/g, ' ').trim();
    s = s.replace(/ - (uefa|conmebol|concacaf|fifa|liga|primera|segunda|tercera|copa|champions|europa|sudamericana|libertadores|premier|serie|bundesliga|ligue|eredivisie|primeira|superliga|championship|league|cup|trophy|challenge|qualifiers|playoffs|clausura|apertura|final|regular|season|torneo|campeonato|division|grupo|fase|ronda|jornada|fecha|temporada)[^a-z0-9]*.*$/i, '');
    return s || 'MERCADO';
  }

  private _esSideA(s: string): boolean {
    if (!s) return false;
    const key = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/)[0] || '';
    return /^(M|MAS|MS|OVER|OV|SI|HOME|LOCAL|1)$/.test(key);
  }

  private _esSideB(s: string): boolean {
    if (!s) return false;
    const key = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/)[0] || '';
    return /^(MENOS|MNOS|UNDER|UND|NO|AWAY|VISITANTE|2)$/.test(key);
  }

  private _es1X2(odd: any): boolean {
    const m = (odd.mercado || odd.tipo_mercado || '').toUpperCase();
    return m.includes('1X2') || m.includes('1 X 2');
  }

  private _extraerLinea(s: string): string | null {
    if (!s) return null;
    const m = s.match(/(\d+(?:\.\d+)?)/);
    return m ? m[1] : null;
  }

  private _agruparPorLinea(items: any[]): Map<string, any[]> {
    const grupos = new Map<string, any[]>();
    items.forEach(o => {
      const linea = this._extraerLinea(o.seleccion || '');
      const key = linea ?? '_';
      if (!grupos.has(key)) grupos.set(key, []);
      grupos.get(key)!.push(o);
    });
    return grupos;
  }

  private _crearPar(odd1: any, odd2: any, sumaInv: number, roi: number, esSurebet: boolean, key: string, surebetKeys: Set<string>, onObserveVariant?: (original: string, casa: string) => void): any {
    if (odd1.evento !== odd2.evento && onObserveVariant) {
      onObserveVariant(odd1.evento, odd1.casa);
      onObserveVariant(odd2.evento, odd2.casa);
    }
    if (esSurebet) {
      surebetKeys.add(key);
      this._surebetsTemp.push({
        evento: odd1.evento, evento_key: key, mercado: odd1.mercado,
        casa_a: odd1.casa, cuota_a: parseFloat(odd1.cuota) || 0, seleccion_a: odd1.seleccion || '',
        casa_b: odd2.casa, cuota_b: parseFloat(odd2.cuota) || 0, seleccion_b: odd2.seleccion || '',
        suma_inversas: sumaInv, roi_porcentaje: roi, estado: 'activo', timestamp: new Date().toISOString(),
      });
    }
    return {
      evento: odd1.evento, eventoDisplay: odd1.eventoDisplay || odd1.evento,
      deporte: odd1.deporte, mercado: odd1.mercado,
      seleccion1: odd1.seleccion || `${odd1.casa}`, seleccion2: odd2.seleccion || `${odd2.casa}`,
      casaA: odd1.casa, cuotaA: parseFloat(odd1.cuota) || 0,
      casaB: odd2.casa, cuotaB: parseFloat(odd2.cuota) || 0,
      roi, valor: roi, esSurebet, suma_inversas: sumaInv, data1: odd1, data2: odd2,
    };
  }

  crearPares(odds: any[], onObserveVariant?: (original: string, casa: string) => void): any[] {
    this._surebetsTemp = [];
    const gruposOU = new Map<string, any[]>();
    odds.forEach(odd => {
      const sel = (odd.seleccion || '').toUpperCase();
      const mOriginal = (odd.mercado || odd.tipo_mercado || '').toLowerCase();
      if (['1er tiempo', '2do tiempo', 'asiatico', 'asian', 'exacto', 'exact', 'intervalo de goles', 'multigoles', 'goles exactos', 'handicap'].some(k => mOriginal.includes(k))) return;
      if (this._es1X2(odd)) return;
      const key = `${this.normalizarEvento(odd.evento)}__${this.normalizarMercado(odd.mercado || '', odd)}`;
      if (this._esSideA(sel) || this._esSideB(sel)) {
        if (!gruposOU.has(key)) gruposOU.set(key, []);
        gruposOU.get(key)!.push(odd);
      }
    });

    const pares: any[] = [];
    const surebetKeys = new Set<string>();
    gruposOU.forEach((oddsList, key) => this._procesarPares2Way(oddsList, key, pares, surebetKeys, onObserveVariant));
    this._gruposConSurebet = surebetKeys;
    pares.sort((a, b) => {
      if (a.esSurebet !== b.esSurebet) return a.esSurebet ? -1 : 1;
      return (b.roi || 0) - (a.roi || 0);
    });
    return pares;
  }

  private _procesarPares2Way(oddsList: any[], key: string, pares: any[], surebetKeys: Set<string>, onObserveVariant?: (original: string, casa: string) => void): void {
    const sideA = oddsList.filter(o => this._esSideA(o.seleccion || ''));
    const sideB = oddsList.filter(o => this._esSideB(o.seleccion || ''));
    if (sideA.length === 0 || sideB.length === 0) return;
    const aPorLinea = this._agruparPorLinea(sideA);
    const bPorLinea = this._agruparPorLinea(sideB);
    const lineasComunes = new Set([...aPorLinea.keys()].filter(k => k !== '_' && bPorLinea.has(k)));
    for (const lineaKey of lineasComunes) this._procesarParLinea(aPorLinea.get(lineaKey)!, bPorLinea.get(lineaKey)!, key, pares, surebetKeys, onObserveVariant);
    const aSinLinea = aPorLinea.get('_');
    const bSinLinea = bPorLinea.get('_');
    if (aSinLinea && bSinLinea) this._procesarParLinea(aSinLinea, bSinLinea, key, pares, surebetKeys, onObserveVariant);
  }

  private _procesarParLinea(sideAodds: any[], sideBodds: any[], key: string, pares: any[], surebetKeys: Set<string>, onObserveVariant?: (original: string, casa: string) => void): void {
    let mejorPar: any = null;
    for (const oa of sideAodds) {
      for (const ob of sideBodds) {
        if (oa.casa === ob.casa) continue;
        const ca = parseFloat(oa.cuota) || 0;
        const cb = parseFloat(ob.cuota) || 0;
        if (ca <= 0 || cb <= 0) continue;
        const si = (1 / ca) + (1 / cb);
        if (si >= 1.0) continue;
        const roi = Math.round((1 / si - 1) * 10000) / 100;
        if (!mejorPar || roi > mejorPar.roi) mejorPar = { odd1: oa, odd2: ob, cuota1: ca, cuota2: cb, sumaInv: si, roi, esSurebet: true };
      }
    }
    if (mejorPar) {
      pares.push(this._crearPar(mejorPar.odd1, mejorPar.odd2, mejorPar.sumaInv, mejorPar.roi, true, key, surebetKeys, onObserveVariant));
    } else {
      let mejorNoSurebet: any = null;
      for (const oa of sideAodds) {
        for (const ob of sideBodds) {
          if (oa.casa === ob.casa) continue;
          const ca = parseFloat(oa.cuota) || 0;
          const cb = parseFloat(ob.cuota) || 0;
          if (ca <= 0 || cb <= 0) continue;
          const si = (1 / ca) + (1 / cb);
          if (!mejorNoSurebet || si < mejorNoSurebet.sumaInv) mejorNoSurebet = { odd1: oa, odd2: ob, cuota1: ca, cuota2: cb, sumaInv: si, roi: 0, esSurebet: false };
        }
      }
      if (mejorNoSurebet) pares.push(this._crearPar(mejorNoSurebet.odd1, mejorNoSurebet.odd2, mejorNoSurebet.sumaInv, 0, false, key, surebetKeys, onObserveVariant));
    }
  }

  tieneSurebet(g: any): boolean {
    const key = `${this.normalizarEvento(g.evento)}__${this.normalizarMercado(g.mercado || '', g)}`;
    return this._gruposConSurebet.has(key);
  }

  crearGruposPorMercado(odds: any[]): any[] {
    const grupos = new Map<string, any>();
    odds.forEach(odd => {
      const key = `${this.normalizarEvento(odd.evento)}__${this.normalizarMercado(odd.mercado || '', odd)}`;
      if (!grupos.has(key)) grupos.set(key, { evento: odd.evento, eventoDisplay: odd.eventoDisplay || odd.evento, mercado: odd.mercado || '', liga: odd.liga || '', tipo: odd.tipo_mercado || '', casas: {} as { [casa: string]: any[] } });
      const grupo = grupos.get(key)!;
      if (!grupo.casas[odd.casa]) grupo.casas[odd.casa] = [];
      grupo.casas[odd.casa].push({ seleccion: odd.seleccion || odd.nombre, cuota: parseFloat(odd.cuota) || 0, _raw: odd });
    });
    return Array.from(grupos.values()).filter(g => Object.keys(g.casas).length >= 1).sort((a, b) => {
      const ecmp = a.evento.localeCompare(b.evento);
      return ecmp !== 0 ? ecmp : (a.mercado || '').localeCompare(b.mercado || '');
    });
  }

  transformarOdd(odd: any, nombreCanonico?: (original: string) => string | null): any {
    const display = nombreCanonico
      ? (nombreCanonico(odd.evento) || odd.evento.replace(/([A-Z])/g, (m: string) => ' ' + m).trim().replace(/VS/g, ' vs '))
      : odd.evento.replace(/([A-Z])/g, (m: string) => ' ' + m).trim().replace(/VS/g, ' vs ');
    return { ...odd, eventoDisplay: display, valor: Number(odd.roi || odd.valor || 0).toFixed(2), roi: Number(odd.roi || odd.valor || 0).toFixed(2) };
  }

  processOdds(allOdds: any[], onObserveVariant?: (original: string, casa: string) => void) {
    const preLiveOdds = allOdds.filter(o => o.es_pre_live !== false);
    const liveOdds = allOdds.filter(o => o.es_pre_live === false);
    const groupedMarkets = this.crearGruposPorMercado(allOdds);
    const filteredOdds = this.crearPares(allOdds, onObserveVariant);
    const surebets = filteredOdds.filter(p => p.esSurebet);
    const normales = filteredOdds.filter(p => !p.esSurebet);
    const pairs = [...surebets, ...normales.slice(0, 200)];
    const pairsPreLive = this.crearPares(preLiveOdds, onObserveVariant);
    const pairsPreLiveSurebets = pairsPreLive.filter(p => p.esSurebet);
    const pairsPreLiveNormal = pairsPreLive.filter(p => !p.esSurebet);
    const pairsLive = this.crearPares(liveOdds, onObserveVariant);
    const pairsLiveSurebets = pairsLive.filter(p => p.esSurebet);
    const pairsLiveNormal = pairsLive.filter(p => !p.esSurebet);
    const maxRoi = allOdds.length > 0 ? Math.max(...filteredOdds.map(o => Number(o.roi || 0))) : 0;
    const countCasas = new Set(allOdds.map(o => o.casa)).size;
    return { groupedMarkets, filteredOdds, pairs, pairsPreLive, pairsPreLiveSurebets, pairsPreLiveNormal, pairsLive, pairsLiveSurebets, pairsLiveNormal, maxRoi, countCasas };
  }
}
