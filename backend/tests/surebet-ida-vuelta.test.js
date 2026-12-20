const { SurebetDetector } = require('../surebet-detector');
const { cleanEvento, eventosSimilares } = require('../normalization');

// Caso real (dic 2026): Atlantic tiene "Ayr vs. Morton" (Ayr Mas de 1.5 = 1.70) y
// "Morton vs. Ayr" (Ayr Mas de 1.5 = 2.20). DoradoBet solo "Ayr vs. Morton" (Menos de 1.5 = 2.05).
// Cruzar el 2.20 de OTRO partido con el 2.05 daba un falso surebet de 6.12%.
describe('partidos de ida y vuelta (local/visitante invertido)', () => {
  const base = { deporte: 'Futbol', liga: 'Scottish Championship', es_pre_live: 1, tipo_mercado: '19' };
  const lote = [
    // DoradoBet: Ayr vs. Morton (Ayr local)
    { ...base, evento: 'Ayr vs. Morton', casa: 'DoradoBet', mercado: 'Goles Local - Mas/Menos (Ayr)',
      seleccion: 'Más de 1.5 goles (Ayr)', cuota: 1.7 },
    { ...base, evento: 'Ayr vs. Morton', casa: 'DoradoBet', mercado: 'Goles Local - Mas/Menos (Ayr)',
      seleccion: 'Menos de 1.5 goles (Ayr)', cuota: 2.05 },
    // Atlantic: Morton vs. Ayr (Ayr visitante) -> OTRO partido
    { ...base, evento: 'Morton vs. Ayr', casa: 'Atlantic', mercado: 'Goles Visitante - Mas/Menos (Ayr)',
      seleccion: 'Más de 1.5 goles (Ayr)', cuota: 2.2 },
    { ...base, evento: 'Morton vs. Ayr', casa: 'Atlantic', mercado: 'Goles Visitante - Mas/Menos (Ayr)',
      seleccion: 'Menos de 1.5 goles (Ayr)', cuota: 1.6 },
  ];

  test('las claves de evento distinguen local y visitante', () => {
    expect(cleanEvento('Ayr vs. Morton')).not.toBe(cleanEvento('Morton vs. Ayr'));
    expect(eventosSimilares('Ayr vs. Morton', 'Morton vs. Ayr')).toBe(false);
  });

  test('no genera surebet cruzando cuotas de dos partidos distintos', () => {
    const detector = new SurebetDetector();
    expect(detector.registrarLote(lote)).toEqual([]);
  });

  test('si Atlantic tuviera el MISMO partido con esas cuotas, si se detecta', () => {
    const detector = new SurebetDetector();
    const mismoPartido = lote.map(o => (o.casa === 'Atlantic'
      ? { ...o, evento: 'Ayr vs. Morton', mercado: 'Goles Local - Mas/Menos (Ayr)' } : o));
    // 1/2.05 + 1/2.2 = 0.9424 -> surebet real si ambas cuotas fueran del mismo partido
    expect(detector.registrarLote(mismoPartido).length).toBe(1);
  });
});
