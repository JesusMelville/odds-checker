/**
 * Normalización unificada para eventos y mercados.
 * Reemplaza las implementaciones separadas en Python y JS.
 * Fuente única de verdad para todo el sistema.
 */

const TEAM_MAP = {
  'r.': 'real', 'atl.': 'atletico', 'athl.': 'atletico', 'd.': 'deportivo',
  'n.': 'nacional', 'u.': 'universidad', 'ind.': 'independiente', 'sp.': 'sporting',
  'sport.': 'sporting', 'belg.': 'belgrano', 'gim.': 'gimnasia', 'inst.': 'instituto',
  'est.': 'estudiantes', 'col.': 'colon', 'arg.': 'argentinos', 's.': 'san',
  'sa.': 'santa', 'c.': 'club', 'j.': 'juan', 'l.': 'los', 'la.': 'las',
  'p.': 'puerto', 'sao': 'sao', 'pal.': 'palmeiras', 'fla.': 'flamengo',
  'flu.': 'fluminense', 'san.': 'santos', 'cor.': 'corinthians', 'cru.': 'cruzeiro',
  'gre.': 'gremio', 'int.': 'internacional', 'vasc.': 'vasco', 'bot.': 'botafogo',
  'fort.': 'fortaleza', 'bah.': 'bahia', 'brag.': 'bragantino', 'cui.': 'cuiaba',
  'juv.': 'juventude', 'bay.': 'bayern', 'lev.': 'leverkusen', 'bor.': 'borussia',
  'glad.': 'gladbach', 'chel.': 'chelsea', 'ars.': 'arsenal', 'liv.': 'liverpool',
  'manc.': 'manchester', 'tott.': 'tottenham', 'spurs': 'tottenham', 'wolf.': 'wolves',
  'newc.': 'newcastle', 'leic.': 'leicester', 'ful.': 'fulham', 'brent.': 'brentford',
  'bour.': 'bournemouth', 'nott.': 'nottingham',
};

const STOP_WORDS = [
  'fc', 'cf', 'cd', 'sc', 'ac', 'ad', 'fbc', 'ec', 'ud', 'ca', 'csd',
  'fk', 'sk', 'bk', 'sv', 'ff', 'if', 'afc', 'ssc', 'as', 'rb', 'bsc',
  'kv', 'ks', 'hsv', 'vfl', 'vfb', 'tsv', 'krc', 'club'
];

function removeAccents(str) {
  return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function removeTeamAbbrevs(str) {
  let s = str || '';
  for (const [abbr, full] of Object.entries(TEAM_MAP)) {
    const re = new RegExp('\\b' + abbr.replace('.', '\\.') + '\\b', 'gi');
    s = s.replace(re, full);
  }
  return s;
}

function removeStopWords(str) {
  const pattern = new RegExp('\\b(' + STOP_WORDS.join('|') + ')\\b', 'gi');
  return (str || '').replace(pattern, '');
}

function extractCategory(str) {
  const s = (str || '').toLowerCase();
  if (/\[f\]|\(f\)|\bf\b|femenin|women|ladies|dames|femmes/i.test(s)) return 'fem';
  if (/reserves|reserva|reserve/i.test(s)) return 'res';
  if (/u23|sub\s*23/i.test(s)) return 'u23';
  if (/u21|sub\s*21/i.test(s)) return 'u21';
  if (/u20|sub\s*20/i.test(s)) return 'u20';
  if (/u19|sub\s*19/i.test(s)) return 'u19';
  if (/u18|sub\s*18/i.test(s)) return 'u18';
  return '';
}

function cleanTeam(name) {
  let s = (name || '').toLowerCase();
  s = removeAccents(s);
  s = removeTeamAbbrevs(s);
  s = s.replace(/\b(fc|cf|cd|sc|ac|ad|fbc|ec|ud|ca|csd|fk|sk|bk|sv|ff|if|afc|ssc|club|de|la|el|los|las|rj|sp|mg|rs|pr|ba|pe|ce|go)\b/gi, ' ');
  s = s.replace(/\[f\]|\[m\]|\(f\)|\(m\)|\bf\b|wom(en)?|fem(enino)?|u\d+|sub\s*\d+/gi, ' ');
  s = s.replace(/[^a-z0-9\s]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function cleanEvento(str) {
  if (!str) return '';
  const cat = extractCategory(str);
  const parts = str.split(/\s+vs\.?\s+|\s+-\s+|\s+v\s+/i);
  if (parts.length >= 2) {
    const t1 = cleanTeam(parts[0]);
    const t2 = cleanTeam(parts[1]);
    // Se respeta el orden local/visitante: "Ayr vs Morton" y "Morton vs Ayr" son partidos distintos
    // (ida y vuelta). Ordenar los nombres cruzaba cuotas de partidos diferentes (falsos surebets).
    const evKey = `${t1} __vs__ ${t2}`;
    return cat ? `${evKey}__${cat}` : evKey;
  }
  const clean = cleanTeam(str);
  return cat ? `${clean}__${cat}` : clean;
}

const MARKET_CANONICAL = {
  // Goles
  'goles': 'Goles - Mas/Menos',
  'goles total': 'Goles - Mas/Menos',
  'goles totales': 'Goles - Mas/Menos',
  'total goles': 'Goles - Mas/Menos',
  'total de goles': 'Goles - Mas/Menos',
  'total goals': 'Goles - Mas/Menos',
  'mas/menos goles': 'Goles - Mas/Menos',
  'gol del partido': 'Goles - Mas/Menos',
  'total': 'Goles - Mas/Menos',
  'over/under': 'Goles - Mas/Menos',
  'puntaje total': 'Goles - Mas/Menos',

  // Goles 1er tiempo
  '1er tiempo goles': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo total goles': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo total de goles': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo mas menos': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo goles mas menos': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo mas/menos': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo total': 'Goles 1er Tiempo - Mas/Menos',
  '1er tiempo over under': 'Goles 1er Tiempo - Mas/Menos',
  '1ra mitad goles': 'Goles 1er Tiempo - Mas/Menos',
  '1a mitad goles': 'Goles 1er Tiempo - Mas/Menos',
  'primer tiempo goles': 'Goles 1er Tiempo - Mas/Menos',
  'primer tiempo total goles': 'Goles 1er Tiempo - Mas/Menos',
  'primer tiempo total de goles': 'Goles 1er Tiempo - Mas/Menos',
  'primer tiempo mas menos': 'Goles 1er Tiempo - Mas/Menos',
  'primer tiempo goles mas menos': 'Goles 1er Tiempo - Mas/Menos',
  'goles 1er tiempo': 'Goles 1er Tiempo - Mas/Menos',
  'goles 1er t': 'Goles 1er Tiempo - Mas/Menos',
  'goles primer tiempo': 'Goles 1er Tiempo - Mas/Menos',
  'total de goles 1er tiempo': 'Goles 1er Tiempo - Mas/Menos',
  '1st half total goals': 'Goles 1er Tiempo - Mas/Menos',
  '1st half goals': 'Goles 1er Tiempo - Mas/Menos',
  'first half goals': 'Goles 1er Tiempo - Mas/Menos',
  'mitad - total de goles': 'Goles 1er Tiempo - Mas/Menos',
  'total asiatico 1er tiempo': 'Goles 1er Tiempo - Mas/Menos',
  'total asiatico 1ra parte': 'Goles 1er Tiempo - Mas/Menos',
  'total asiatico 1a parte': 'Goles 1er Tiempo - Mas/Menos',
  'total asiatico 1 mitad': 'Goles 1er Tiempo - Mas/Menos',
  'total asiatico primer tiempo': 'Goles 1er Tiempo - Mas/Menos',
  'asian total 1st half': 'Goles 1er Tiempo - Mas/Menos',
  'asian total first half': 'Goles 1er Tiempo - Mas/Menos',
  '1st half asian total': 'Goles 1er Tiempo - Mas/Menos',
  'goles 1er tiempo asiatico': 'Goles 1er Tiempo - Mas/Menos',
  'goles asiatico 1er tiempo': 'Goles 1er Tiempo - Mas/Menos',

  // Goles 2do tiempo
  '2do tiempo goles': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo total goles': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo total de goles': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo mas menos': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo goles mas menos': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo mas/menos': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo total': 'Goles 2do Tiempo - Mas/Menos',
  '2do tiempo over under': 'Goles 2do Tiempo - Mas/Menos',
  '2da mitad goles': 'Goles 2do Tiempo - Mas/Menos',
  '2a mitad goles': 'Goles 2do Tiempo - Mas/Menos',
  'segundo tiempo goles': 'Goles 2do Tiempo - Mas/Menos',
  'segundo tiempo total goles': 'Goles 2do Tiempo - Mas/Menos',
  'segundo tiempo total de goles': 'Goles 2do Tiempo - Mas/Menos',
  'segundo tiempo mas menos': 'Goles 2do Tiempo - Mas/Menos',
  'segundo tiempo goles mas menos': 'Goles 2do Tiempo - Mas/Menos',
  'goles 2do tiempo': 'Goles 2do Tiempo - Mas/Menos',
  'goles 2do t': 'Goles 2do Tiempo - Mas/Menos',
  'goles segundo tiempo': 'Goles 2do Tiempo - Mas/Menos',
  'total de goles 2do tiempo': 'Goles 2do Tiempo - Mas/Menos',
  '2nd half total goals': 'Goles 2do Tiempo - Mas/Menos',
  'second half goals': 'Goles 2do Tiempo - Mas/Menos',
  'total asiatico 2do tiempo': 'Goles 2do Tiempo - Mas/Menos',
  'total asiatico 2da parte': 'Goles 2do Tiempo - Mas/Menos',
  'total asiatico 2a parte': 'Goles 2do Tiempo - Mas/Menos',
  'total asiatico 2 mitad': 'Goles 2do Tiempo - Mas/Menos',
  'total asiatico segundo tiempo': 'Goles 2do Tiempo - Mas/Menos',
  'asian total 2nd half': 'Goles 2do Tiempo - Mas/Menos',
  'asian total second half': 'Goles 2do Tiempo - Mas/Menos',
  '2nd half asian total': 'Goles 2do Tiempo - Mas/Menos',
  'goles 2do tiempo asiatico': 'Goles 2do Tiempo - Mas/Menos',
  'goles asiatico 2do tiempo': 'Goles 2do Tiempo - Mas/Menos',

  // Goles Asiatico (Partido Completo)
  'goles asiatico': 'Goles - Mas/Menos',
  'total asiatico goles': 'Goles - Mas/Menos',
  'total asiatico': 'Goles - Mas/Menos',
  'asian total': 'Goles - Mas/Menos',
  'asian total goals': 'Goles - Mas/Menos',

  // Tarjetas
  'tarjetas': 'Tarjetas - Mas/Menos',
  'tarjetas total': 'Tarjetas - Mas/Menos',
  'tarjetas totales': 'Tarjetas - Mas/Menos',
  'total de tarjetas': 'Tarjetas - Mas/Menos',
  'total tarjetas': 'Tarjetas - Mas/Menos',
  'total cards': 'Tarjetas - Mas/Menos',
  'cards total': 'Tarjetas - Mas/Menos',

  // Tarjetas 1er tiempo
  'tarjetas 1er tiempo': 'Tarjetas 1er Tiempo - Mas/Menos',
  'tarjetas primer tiempo': 'Tarjetas 1er Tiempo - Mas/Menos',

  // Tarjetas 2do tiempo
  'tarjetas 2do tiempo': 'Tarjetas 2do Tiempo - Mas/Menos',
  'tarjetas segundo tiempo': 'Tarjetas 2do Tiempo - Mas/Menos',

  // Tarjetas Asiatico
  'tarjetas asiatico': 'Tarjetas Asiatico - Mas/Menos',

  // Tarjetas Rojas
  'tarjetas rojas': 'Tarjetas Rojas - Mas/Menos',
  'red cards': 'Tarjetas Rojas - Mas/Menos',

  // Tiros de Esquina
  'tiros de esquina': 'Tiros de Esquina - Mas/Menos',
  'esquinas': 'Tiros de Esquina - Mas/Menos',
  'corners': 'Tiros de Esquina - Mas/Menos',
  'corner total': 'Tiros de Esquina - Mas/Menos',
  'total corners': 'Tiros de Esquina - Mas/Menos',
  'total de tiros de esquina': 'Tiros de Esquina - Mas/Menos',

  // Tiros de Esquina 1er tiempo
  'tiros de esquina 1er tiempo': 'Tiros de Esquina 1er Tiempo - Mas/Menos',
  'corners 1st half': 'Tiros de Esquina 1er Tiempo - Mas/Menos',
  '1st half corners': 'Tiros de Esquina 1er Tiempo - Mas/Menos',

  // Tiros de Esquina 2do tiempo
  'tiros de esquina 2do tiempo': 'Tiros de Esquina 2do Tiempo - Mas/Menos',
  'corners 2nd half': 'Tiros de Esquina 2do Tiempo - Mas/Menos',
  '2nd half corners': 'Tiros de Esquina 2do Tiempo - Mas/Menos',

  // Tiros de Esquina Asiatico
  'tiros de esquina asiatico': 'Tiros de Esquina Asiatico - Mas/Menos',
  'asian corners': 'Tiros de Esquina Asiatico - Mas/Menos',

  // Tiros al Arco
  'tiros al arco': 'Tiros al Arco - Mas/Menos',
  'shots on target': 'Tiros al Arco - Mas/Menos',
  'shots total': 'Tiros al Arco - Mas/Menos',
  'total shots': 'Tiros al Arco - Mas/Menos',

  // Faltas
  'faltas': 'Faltas - Mas/Menos',
  'fouls': 'Faltas - Mas/Menos',
  'total faltas': 'Faltas - Mas/Menos',
  'total de faltas': 'Faltas - Mas/Menos',

  // Faltas 1er tiempo
  'faltas 1er tiempo': 'Faltas 1er Tiempo - Mas/Menos',
  'faltas primer tiempo': 'Faltas 1er Tiempo - Mas/Menos',
  '1st half fouls': 'Faltas 1er Tiempo - Mas/Menos',

  // Faltas 2do tiempo
  'faltas 2do tiempo': 'Faltas 2do Tiempo - Mas/Menos',
  'faltas segundo tiempo': 'Faltas 2do Tiempo - Mas/Menos',
  '2nd half fouls': 'Faltas 2do Tiempo - Mas/Menos',

  // Ambos Equipos Anotan
  'ambos equipos anotan': 'Ambos Equipos Anotan',
  'ambos equipos anotaran': 'Ambos Equipos Anotan',
  'ambos equipos marcan': 'Ambos Equipos Anotan',
  'ambos equipos marcaran': 'Ambos Equipos Anotan',
  'ambos anotan': 'Ambos Equipos Anotan',
  'btts': 'Ambos Equipos Anotan',
  'both teams score': 'Ambos Equipos Anotan',
  'both teams to score': 'Ambos Equipos Anotan',
  'both to score': 'Ambos Equipos Anotan',

  // Ambos Equipos Anotan 1er tiempo
  'ambos equipos anotan 1er tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotaran 1er tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcan 1er tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcaran 1er tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotaran en el 1er tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcaran en el 1er tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotan primer tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotaran primer tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcan primer tiempo': '1er Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcaran primer tiempo': '1er Tiempo - Ambos Equipos Anotan',
  '1er tiempo ambos equipos anotan': '1er Tiempo - Ambos Equipos Anotan',
  'primer tiempo ambos equipos anotan': '1er Tiempo - Ambos Equipos Anotan',
  '1a mitad ambos equipos anotan': '1er Tiempo - Ambos Equipos Anotan',
  '1ra mitad ambos equipos anotan': '1er Tiempo - Ambos Equipos Anotan',
  'btts 1st half': '1er Tiempo - Ambos Equipos Anotan',
  '1st half btts': '1er Tiempo - Ambos Equipos Anotan',
  '1st half both teams to score': '1er Tiempo - Ambos Equipos Anotan',

  // Ambos Equipos Anotan 2do tiempo
  'ambos equipos anotan 2do tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotaran 2do tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcan 2do tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcaran 2do tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotaran en el 2do tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcaran en el 2do tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotan segundo tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos anotaran segundo tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcan segundo tiempo': '2do Tiempo - Ambos Equipos Anotan',
  'ambos equipos marcaran segundo tiempo': '2do Tiempo - Ambos Equipos Anotan',
  '2do tiempo ambos equipos anotan': '2do Tiempo - Ambos Equipos Anotan',
  'segundo tiempo ambos equipos anotan': '2do Tiempo - Ambos Equipos Anotan',
  '2a mitad ambos equipos anotan': '2do Tiempo - Ambos Equipos Anotan',
  '2da mitad ambos equipos anotan': '2do Tiempo - Ambos Equipos Anotan',
  'btts 2nd half': '2do Tiempo - Ambos Equipos Anotan',
  '2nd half btts': '2do Tiempo - Ambos Equipos Anotan',
  '2nd half both teams to score': '2do Tiempo - Ambos Equipos Anotan',

  // Par/Impar
  'goles par/impar': 'Goles - Par/Impar',
  'odd/even goals': 'Goles - Par/Impar',

  // Handicap
  'handicap': 'Handicap',
  'spread': 'Handicap',

  // Handicap Asiatico
  'handicap asiatico': 'Handicap Asiatico',
  'asian handicap': 'Handicap Asiatico',

  // Apuesta Sin Empate
  'apuesta sin empate': 'Apuesta Sin Empate',
  'draw no bet': 'Apuesta Sin Empate',
  'dnb': 'Apuesta Sin Empate',

  // Puntos
  'puntos': 'Puntos - Mas/Menos',
  'points': 'Puntos - Mas/Menos',
  'point totals': 'Puntos - Mas/Menos',

  // 1X2 / Ganador
  '1x2': '1X2',
  '1 x 2': '1X2',
  'resultado final': '1X2',
  'resultado del partido': '1X2',
  'ganador del partido': '1X2',
  'match result': '1X2',
  'match winner': '1X2',
  'tres vias': '1X2',

  // Resultado 1er tiempo / 2do tiempo
  'resultado del 1er tiempo': 'Resultado 1er Tiempo',
  'resultado del primer tiempo': 'Resultado 1er Tiempo',
  'resultado 1er tiempo': 'Resultado 1er Tiempo',
  'resultado primer tiempo': 'Resultado 1er Tiempo',
  '1er tiempo resultado': 'Resultado 1er Tiempo',
  'primer tiempo resultado': 'Resultado 1er Tiempo',
  'resultado del 2do tiempo': 'Resultado 2do Tiempo',
  'resultado del segundo tiempo': 'Resultado 2do Tiempo',
  'resultado 2do tiempo': 'Resultado 2do Tiempo',
  'resultado segundo tiempo': 'Resultado 2do Tiempo',
  '2do tiempo resultado': 'Resultado 2do Tiempo',
  'segundo tiempo resultado': 'Resultado 2do Tiempo',
};

function cleanMercado(str) {
  let s = (str || '').toLowerCase();
  s = removeAccents(s);
  s = s.replace(/[-_/]+/g, ' ');
  s = s.replace(/[^a-z0-9\s]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  // Remove league/cup suffixes
  s = s.replace(/ - (uefa|conmebol|concacaf|fifa|liga|primera|segunda|tercera|copa|champions|europa|sudamericana|libertadores|premier|serie|bundesliga|ligue|eredivisie|primeira|superliga|championship|league|cup|trophy|challenge|qualifiers|playoffs|clausura|apertura|final|regular|season|torneo|campeonato|division|grupo|fase|ronda|jornada|fecha|temporada)[^a-z0-9]*.*$/i, '');
  return s || 'MERCADO';
}

function canonicalMercado(rawName, casa) {
  const n = cleanMercado(rawName);
  // Try exact match first
  let best = MARKET_CANONICAL[n] || null;
  // Try substring match (longest first)
  if (!best) {
    let bestLen = 0;
    for (const [pattern, canonical] of Object.entries(MARKET_CANONICAL)) {
      if (n.includes(pattern) && pattern.length > bestLen) {
        best = canonical;
        bestLen = pattern.length;
      }
    }
  }  // Categorías de mercado ordenadas por especificidad estricta
  if (/tarjeta|card|roja|amarilla/.test(n)) {
    if (/\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b/.test(n)) {
      best = 'Tarjetas 1er Tiempo - Mas/Menos';
    } else if (/\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b/.test(n)) {
      best = 'Tarjetas 2do Tiempo - Mas/Menos';
    } else if (/roja|red/.test(n)) {
      best = 'Tarjetas Rojas - Mas/Menos';
    } else {
      best = 'Tarjetas - Mas/Menos';
    }
  } else if (/esquina|corner/.test(n)) {
    if (/\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b/.test(n)) {
      best = 'Tiros de Esquina 1er Tiempo - Mas/Menos';
    } else if (/\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b/.test(n)) {
      best = 'Tiros de Esquina 2do Tiempo - Mas/Menos';
    } else {
      best = 'Tiros de Esquina - Mas/Menos';
    }
  } else if (/empate|dnb/.test(n)) {
    if (/\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b/.test(n)) {
      best = '1er Tiempo - Apuesta Sin Empate';
    } else if (/\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b/.test(n)) {
      best = '2do Tiempo - Apuesta Sin Empate';
    } else {
      best = 'Apuesta Sin Empate';
    }
  } else if (/falta|foul/.test(n)) {
    if (/\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b/.test(n)) {
      best = 'Faltas 1er Tiempo - Mas/Menos';
    } else if (/\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b/.test(n)) {
      best = 'Faltas 2do Tiempo - Mas/Menos';
    } else {
      best = 'Faltas - Mas/Menos';
    }
  } else if (/gol|goal|over|under|total|puntaje|mas menos/.test(n)) {
    if (/\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b/.test(n)) {
      best = 'Goles 1er Tiempo - Mas/Menos';
    } else if (/\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b/.test(n)) {
      best = 'Goles 2do Tiempo - Mas/Menos';
    } else if (best === 'Goles - Mas/Menos' || !best) {
      best = 'Goles - Mas/Menos';
    }
  }

  // If rawName had a team suffix in parentheses, preserve it in the canonical name
  const m = (rawName || '').match(/\(([^)]+)\)/);
  if (best && m) {
    const teamContent = m[1].trim();
    if (!best.includes(`(${teamContent})`) && !/^(goles|corners|tarjetas|tiros|1er|2do|\d+)/i.test(teamContent)) {
      best = `${best} (${teamContent})`;
    }
  }
  // Distinguish Betano point-based card rules
  if (best && best.includes('Tarjetas') && !best.includes('Tarjetas Rojas')) {
    if (casa && casa.toLowerCase().includes('betano')) {
      best = best.replace('Tarjetas', 'Tarjetas Puntos');
    }
  }
  return best;
}

function es1X2(odd) {
  const m = ((odd.mercado || '') + ' ' + (odd.tipo_mercado || '')).toLowerCase();
  return (/1x2|resultado|ganador|tres\s*vias|match\s*result/i.test(m)) && !/primer|1er|segund|2do|doble|dnb|anotan|mas\/menos|goles/i.test(m);
}

function esSideA(seleccion) {
  if (!seleccion) return false;
  const s = removeAccents(seleccion).toUpperCase().trim();
  const sNoNums = s.replace(/\d+(?:[.,]\d+)?/g, ' ');
  const hasA = /\b(MAS|OVER|SI|YES|LOCAL|HOME)\b/.test(sNoNums) || /^\s*1\s*$/.test(s);
  const hasB = /\b(MENOS|UNDER|NO|VISITANTE|AWAY)\b/.test(sNoNums) || /^\s*2\s*$/.test(s);
  return hasA && !hasB;
}

function esSideB(seleccion) {
  if (!seleccion) return false;
  const s = removeAccents(seleccion).toUpperCase().trim();
  const sNoNums = s.replace(/\d+(?:[.,]\d+)?/g, ' ');
  const hasB = /\b(MENOS|UNDER|NO|VISITANTE|AWAY)\b/.test(sNoNums) || /^\s*2\s*$/.test(s);
  const hasA = /\b(MAS|OVER|SI|YES|LOCAL|HOME)\b/.test(sNoNums) || /^\s*1\s*$/.test(s);
  return hasB && !hasA;
}

function extraerLinea(seleccion) {
  if (!seleccion) return null;
  const m = seleccion.match(/(\d+(?:[.,]\d+)?)/);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

function extraerUnidadSeleccion(sel) {
  const s = removeAccents(sel || '').toLowerCase();
  if (/\b(gol|goles|goal|goals)\b/.test(s)) return 'goles';
  if (/\b(tarjeta|tarjetas|card|cards)\b/.test(s)) return 'tarjetas';
  if (/\b(corner|corners|esquina|esquinas|tiros de esquina)\b/.test(s)) return 'corners';
  if (/\b(falta|faltas|foul|fouls)\b/.test(s)) return 'faltas';
  if (/\b(punto|puntos|point|points)\b/.test(s)) return 'puntos';
  return '';
}

function esMercadoValido(mercado) {
  const m = mercado.toLowerCase().trim();
  if (!m || (m.length < 5 && m !== '1x2')) return false;
  if (/doble\s*oportunidad/.test(m)) return false;
  if (/proximos?\s*partidos/.test(m)) return false;
  return true;
}

function esMercadoGoles(mercado) {
  const m = mercado.toLowerCase();
  if (!m.includes('gol') || !m.includes('mas/menos')) return false;
  if (/1er|2do|primer|segundo|asiatico|asian/.test(m)) return false;
  return true;
}

function esMercadoEquipo(mercado, participantes = []) {
  const m = mercado.toLowerCase();
  for (const team of participantes) {
    if (!team || team.length < 2) continue;
    const t = removeAccents(team.toLowerCase());
    if (t && m.includes(t)) return true;
  }
  return false;
}

function extraerScopeEquipo(seleccion, mercado) {
  const combined = `${mercado || ''} ${seleccion || ''}`;
  const cNorm = removeAccents(combined.toLowerCase());

  // Check explicit parenthesized team / scope
  const m = combined.match(/\(([^)]+)\)/);
  if (m) {
    const content = removeAccents(m[1].toLowerCase()).trim();
    if (content && !/^(goles|corners|córners|tarjetas|tiros|faltas|1er|2do|\d+(\.\d+)?$)/i.test(content)) {
      if (/\b(local|home|equipo 1|equipo local)\b/i.test(content)) return 'local';
      if (/\b(visitante|away|visita|equipo 2|equipo visitante)\b/i.test(content)) return 'visitante';
      return content;
    }
  }

  // Check dash separated or inline team qualifiers
  if (/\b(local|home|equipo 1|equipo local)\b/i.test(cNorm)) return 'local';
  if (/\b(visitante|away|visita|equipo 2|equipo visitante)\b/i.test(cNorm)) return 'visitante';
  return 'general';
}

function sonComplementarias(a, b, mercadoA = '', mercadoB = '') {
  const aN = removeAccents(a || '').toUpperCase().trim();
  const bN = removeAccents(b || '').toUpperCase().trim();
  if (aN === bN) return false;

  // STRICT: Units in selections MUST match (NEVER pair GOLES with TARJETAS or CORNERS)
  const unitA = extraerUnidadSeleccion(a);
  const unitB = extraerUnidadSeleccion(b);
  if (unitA && unitB && unitA !== unitB) return false;

  // If both have numeric lines, they MUST have the exact same numeric line (e.g. 2.5 vs 2.5)
  const lineA = extraerLinea(aN);
  const lineB = extraerLinea(bN);
  if (lineA && lineB && lineA !== lineB) return false;

  const scopeA = extraerScopeEquipo(a, mercadoA);
  const scopeB = extraerScopeEquipo(b, mercadoB);
  if (scopeA !== scopeB) return false;

  const pairs = [
    ['1', '2'], ['OVER', 'UNDER'], ['SI', 'NO'], ['YES', 'NO'],
    ['MAS', 'MENOS'], ['HOME', 'AWAY'], ['PAR', 'IMPAR'],
    ['LOCAL', 'VISITANTE']
  ];

  for (const [p1, p2] of pairs) {
    const match1 = new RegExp('\\b' + p1 + '\\b').test(aN);
    const match2 = new RegExp('\\b' + p2 + '\\b').test(bN);
    const match1r = new RegExp('\\b' + p2 + '\\b').test(aN);
    const match2r = new RegExp('\\b' + p1 + '\\b').test(bN);
    if ((match1 && match2) || (match1r && match2r)) return true;
  }
  return false;
}

// Fuzzy matching for events (Levenshtein-based)
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

// "a __vs__ b__fem" -> "b __vs__ a__fem"
function invertirClaveEvento(k) {
  const m = /^(.*?) __vs__ (.*?)(__[a-z0-9]+)?$/.exec(k || '');
  return m ? `${m[2]} __vs__ ${m[1]}${m[3] || ''}` : k;
}

function eventosSimilares(ev1, ev2) {
  const cat1 = extractCategory(ev1);
  const cat2 = extractCategory(ev2);
  if (cat1 !== cat2) return false;

  const n1 = cleanEvento(ev1);
  const n2 = cleanEvento(ev2);
  if (n1 === n2) return true;
  if (invertirClaveEvento(n1) === n2) return false; // mismos equipos con local/visitante invertido = otro partido
  const dist = levenshtein(n1, n2);
  const maxLen = Math.max(n1.length, n2.length);
  if (maxLen === 0) return false;
  return dist / maxLen < 0.25;
}

// Validation
function validarOdd(d) {
  const errors = [];
  if (!d.evento || typeof d.evento !== 'string') errors.push('evento requerido');
  if (!d.casa || typeof d.casa !== 'string') errors.push('casa requerida');
  if (!d.seleccion || typeof d.seleccion !== 'string') errors.push('seleccion requerida');
  const cuota = parseFloat(d.cuota);
  if (isNaN(cuota) || cuota < 1.01 || cuota > 100) errors.push(`cuota invalida: ${d.cuota}`);
  if (d.mercado && typeof d.mercado !== 'string') errors.push('mercado invalido');
  if (d.mercado && /doble\s*oportunidad/.test(d.mercado.toLowerCase())) errors.push('mercado Doble Oportunidad no permitido');
  return errors;
}

function esCuotaSospechosa(cuota) {
  const c = parseFloat(cuota);
  if (isNaN(c)) return true;
  if (c < 1.01 || c > 50) return true;
  return false;
}

function esEventoVirtual(texto) {
  if (!texto || typeof texto !== 'string') return false;
  const t = removeAccents(texto.toLowerCase());
  const patrones = [
    /\be[- ]?football\b/, /\be[- ]?soccer\b/, /\be[- ]?basketball\b/, /\be[- ]?tennis\b/,
    /\be[- ]?sports?\b/, /\besports?\b/, /\bsimulac/i, /\bvirtual\b/i, /\bgt sports\b/i,
    /\bfifa\b/i, /\bpes\b/i, /\bvolta\b/i, /\bcyber\b/i, /\be-league\b/i,
    /\([a-z0-9_]{3,}\)/i, // Player nickname in parentheses e.g. Juventus (Nightxx)
  ];
  return patrones.some(p => p.test(t));
}

module.exports = {
  TEAM_MAP, STOP_WORDS, MARKET_CANONICAL,
  removeAccents, removeTeamAbbrevs, removeStopWords,
  cleanTeam, extractCategory,
  cleanEvento, normalizarEvento: cleanEvento, cleanMercado, canonicalMercado,
  es1X2, esSideA, esSideB, extraerLinea,
  esMercadoValido, esMercadoGoles, esMercadoEquipo,
  sonComplementarias, eventosSimilares, levenshtein,
  validarOdd, esCuotaSospechosa, esEventoVirtual, extraerScopeEquipo,
};

