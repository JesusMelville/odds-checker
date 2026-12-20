const { SurebetDetector, getDetector } = require('../surebet-detector');

describe('SurebetDetector', () => {
  let detector;

  beforeEach(() => {
    detector = new SurebetDetector();
  });

  test('detects a 1X2 cross-house surebet', () => {
    // Best odds across 3 different houses summing below 1.0
    detector.registrarOportunidad({
      evento: 'Real Madrid vs Barcelona',
      casa: 'Casa A',
      mercado: 'Resultado 1X2',
      seleccion: '1',
      cuota: 3.5,
      liga: 'La Liga',
      deporte: 'Futbol',
    });
    detector.registrarOportunidad({
      evento: 'Real Madrid vs Barcelona',
      casa: 'Casa B',
      mercado: 'Resultado 1X2',
      seleccion: 'X',
      cuota: 3.9,
      liga: 'La Liga',
      deporte: 'Futbol',
    });
    detector.registrarOportunidad({
      evento: 'Real Madrid vs Barcelona',
      casa: 'Casa C',
      mercado: 'Resultado 1X2',
      seleccion: '2',
      cuota: 4.2,
      liga: 'La Liga',
      deporte: 'Futbol',
    });

    // 1/3.5 + 1/3.9 + 1/4.2 ~= 0.779 < 1 -> surebet
    const sb = detector.registrarOportunidad({
      evento: 'Real Madrid vs Barcelona',
      casa: 'Casa C',
      mercado: 'Resultado 1X2',
      seleccion: '2',
      cuota: 4.2,
      liga: 'La Liga',
      deporte: 'Futbol',
    });
    const stats = detector.getStats();
    expect(stats.mercados).toBe(1);
    expect(stats.mercados_multi_casa).toBe(1);
    expect(sb).toBeDefined();
    expect(sb.es_surebet).toBe(true);
    expect(sb.roi_porcentaje).toBeGreaterThan(20);
    expect(sb.stake_a).toBeGreaterThan(0);
    expect(sb.stake_b).toBeGreaterThan(0);
    expect(sb.stake_c).toBeGreaterThan(0);
    expect(sb.evento_key).toBe('real madrid __vs__ barcelona');
    expect(sb.es_virtual).toBe(0);
  });

  test('detects virtual/esports events correctly', () => {
    detector.registrarOportunidad({
      evento: 'Juventus (Nightxx) vs Sporting CP (Kavviro)',
      casa: 'OlimpoBet',
      mercado: 'Goles - Mas/Menos',
      seleccion: 'Menos 2.5',
      cuota: 2.1,
    });
    const sb = detector.registrarOportunidad({
      evento: 'Juventus (Nightxx) vs Sporting CP (Kavviro)',
      casa: 'Atlantic',
      mercado: 'Goles - Mas/Menos',
      seleccion: 'Mas 2.5',
      cuota: 2.2,
    });
    expect(sb).toBeDefined();
    expect(sb.es_surebet).toBe(true);
    expect(sb.es_virtual).toBe(1);
  });

  test('ignores odds missing required fields', () => {
    detector.registrarOportunidad({ casa: 'Casa A' });
    expect(detector.getStats().eventos).toBe(0);
  });

  test('detects a 2-way surebet across houses', () => {
    detector.registrarOportunidad({
      evento: 'Equipo 1 vs Equipo 2',
      casa: 'Casa A',
      mercado: 'Goles',
      seleccion: 'Mas 2.5',
      cuota: 2.1,
    });
    const sb = detector.registrarOportunidad({
      evento: 'Equipo 1 vs Equipo 2',
      casa: 'Casa B',
      mercado: 'Goles',
      seleccion: 'Menos 2.5',
      cuota: 1.95,
    });

    // 1/2.1 + 1/1.95 ~ 0.988 < 1 -> surebet
    const stats = detector.getStats();
    expect(stats.mercados_multi_casa).toBe(1);
    expect(sb).toBeDefined();
    expect(sb.es_surebet).toBe(true);
    expect(sb.roi_porcentaje).toBeGreaterThan(1.0);
    expect(sb.stake_a).toBeGreaterThan(0);
    expect(sb.stake_b).toBeGreaterThan(0);
    expect(sb.stake_c).toBeNull();
  });

  test('NEVER pairs general match market with team-specific selection (e.g. Lincoln vs Larne FC)', () => {
    detector.registrarOportunidad({
      evento: 'Lincoln Red Imps FC vs Larne FC',
      casa: 'DoradoBet',
      mercado: 'Goles 1er Tiempo - Mas/Menos',
      seleccion: 'MENOS DE 0.5GOLES',
      cuota: 1.90,
    });
    // OlimpoBet sends Larne FC specific Over 0.5
    const sb = detector.registrarOportunidad({
      evento: 'Lincoln Red Imps FC vs Larne FC',
      casa: 'OlimpoBet',
      mercado: 'Goles 1er Tiempo - Mas/Menos',
      seleccion: 'MÁS DE 0.5 GOLES (LARNE FC)',
      cuota: 2.23,
    });

    // Should NOT create a surebet because scopes are different (general vs Larne FC)
    expect(sb).toBeNull();
  });

  test('pairs team-specific selections when both houses match the same team', () => {
    detector.registrarOportunidad({
      evento: 'Lincoln Red Imps FC vs Larne FC',
      casa: 'DoradoBet',
      mercado: 'Goles 1er Tiempo - Mas/Menos',
      seleccion: 'MENOS DE 0.5 GOLES (LARNE FC)',
      cuota: 1.90,
    });
    const sb = detector.registrarOportunidad({
      evento: 'Lincoln Red Imps FC vs Larne FC',
      casa: 'OlimpoBet',
      mercado: 'Goles 1er Tiempo - Mas/Menos',
      seleccion: 'MÁS DE 0.5 GOLES (LARNE FC)',
      cuota: 2.23,
    });

    // Should create a valid surebet for Larne FC
    expect(sb).toBeDefined();
    expect(sb.es_surebet).toBe(true);
    expect(sb.roi_porcentaje).toBeGreaterThan(2.0);
  });
});