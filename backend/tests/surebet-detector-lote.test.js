const { SurebetDetector } = require('../surebet-detector');

describe('SurebetDetector.registrarLote', () => {
  const base = {
    evento: 'Alianza Lima vs Universitario',
    mercado: 'Goles - Mas/Menos',
    tipo_mercado: '18',
    liga: 'Liga 1',
    deporte: 'Futbol',
    es_pre_live: 1,
  };

  test('no lanza error con un lote valido (regresion: cMercado is not defined)', () => {
    const detector = new SurebetDetector();
    const lote = [
      { ...base, casa: 'Betano', seleccion: 'Más de 2.5 goles', cuota: 1.9 },
      { ...base, casa: 'Betano', seleccion: 'Menos de 2.5 goles', cuota: 1.9 },
    ];
    expect(() => detector.registrarLote(lote)).not.toThrow();
    expect(Array.isArray(detector.registrarLote(lote))).toBe(true);
  });

  test('detecta surebet Over/Under entre dos casas en un lote', () => {
    const detector = new SurebetDetector();
    const lote = [
      { ...base, casa: 'Stake', seleccion: 'Más de 2.5 goles', cuota: 2.2 },
      { ...base, casa: 'Betano', seleccion: 'Menos de 2.5 goles', cuota: 2.2 },
    ];
    const surebets = detector.registrarLote(lote);
    expect(surebets.length).toBe(1);
  });

  test('ignora cuotas invalidas sin romper el lote', () => {
    const detector = new SurebetDetector();
    const lote = [
      { ...base, casa: 'Stake', seleccion: 'Más de 2.5 goles', cuota: 0.5 },
      { ...base, casa: 'Betano', seleccion: 'Menos de 2.5 goles', cuota: 'abc' },
    ];
    expect(detector.registrarLote(lote)).toEqual([]);
  });
});
