const { normalizarEvento, normalizarMercado, esSideA, esSideB, extraerLinea, crearPares } = require('../odds-processor');

describe('odds-processor helpers', () => {
  test('normalizarEvento strips accents and abbreviations', () => {
    expect(normalizarEvento('R. Madrid vs FC Barcelona')).toBe('r madrid __vs__ barcelona');
  });

  test('normalizarEvento removes [F] and [M] markers', () => {
    expect(normalizarEvento('[F] Boca Juniors - River Plate')).toBe('boca juniors __vs__ river plate__fem');
  });

  test('normalizarMercado normalizes and keeps text after hyphen removal', () => {
    expect(normalizarMercado('Goles - Premier League', '')).toBe('goles premier league');
    expect(normalizarMercado('Resultado 1X2', '')).toBe('resultado 1x2');
  });

  test('esSideA / esSideB classification', () => {
    expect(esSideA('Más 2.5')).toBe(true);
    expect(esSideB('Menos 2.5')).toBe(true);
    expect(esSideA('Under 2.5')).toBe(false);
    expect(esSideB('Over 2.5')).toBe(false);
  });

  test('extraerLinea extracts decimal line', () => {
    expect(extraerLinea('Más 2.5')).toBe(2.5);
    expect(extraerLinea('sin numero')).toBe(null);
  });
});