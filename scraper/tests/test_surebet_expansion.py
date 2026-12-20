import pytest
from core.surebet_detector import SurebetDetector
from core.normalization import clean_evento, clean_team
from core.market_mapping import detectar

def test_event_normalization_symmetry():
    d = SurebetDetector()
    k1 = d._normalizar_evento("Juventus vs Frosinone")
    k2 = d._normalizar_evento("Frosinone vs Juventus")
    k3 = d._normalizar_evento("Juventus FC vs Frosinone Calcio")
    assert k1 == k3          # mismas variantes de nombre, mismo orden -> mismo partido
    assert k1 != k2          # local/visitante invertido -> OTRO partido (ida y vuelta)

def test_strict_cross_market_blocking():
    d = SurebetDetector()
    # Cards vs Goals -> MUST BE BLOCKED
    assert not d._son_complementarias("MENOS 2.5 TARJETAS", "MÁS DE 2.5 GOLES", "Tarjetas - Mas/Menos", "Goles - Mas/Menos")
    assert not d._son_complementarias("MENOS 2.5 TARJETAS", "MÁS DE 2.5GOLES", "Goles 1er Tiempo - Mas/Menos", "Goles 1er Tiempo - Mas/Menos")
    # Corners vs Cards -> MUST BE BLOCKED
    assert not d._son_complementarias("Más de 9.5 córners", "Menos de 9.5 tarjetas", "Tiros de Esquina - Mas/Menos", "Tarjetas - Mas/Menos")
    # Corners vs Goals -> MUST BE BLOCKED
    assert not d._son_complementarias("Más de 9.5 córners", "Menos de 9.5 goles", "Tiros de Esquina - Mas/Menos", "Goles - Mas/Menos")
    # 1er Tiempo vs FT -> MUST BE BLOCKED
    assert not d._son_complementarias("Menos de 2.5 goles", "Más de 2.5 goles", "Goles 1er Tiempo - Mas/Menos", "Goles - Mas/Menos")
    # Local vs Visitante -> MUST BE BLOCKED
    assert not d._son_complementarias("Más de 1.5 goles (Local)", "Menos de 1.5 goles (Visitante)", "Goles Local - Mas/Menos", "Goles Visitante - Mas/Menos")

def test_valid_2way_markets_matching():
    d = SurebetDetector()
    # Total Goles O/U
    assert d._son_complementarias("Más de 2.5 goles", "Menos de 2.5 goles", "Goles - Mas/Menos", "Goles - Mas/Menos")
    # Total Tarjetas O/U
    assert d._son_complementarias("Más de 3.5 tarjetas", "Menos de 3.5 tarjetas", "Tarjetas - Mas/Menos", "Tarjetas - Mas/Menos")
    # Total Córners O/U
    assert d._son_complementarias("Más de 9.5 córners", "Menos de 9.5 córners", "Tiros de Esquina - Mas/Menos", "Tiros de Esquina - Mas/Menos")
    # Ambos Equipos Anotan (BTTS)
    assert d._son_complementarias("SI", "NO", "Ambos Equipos Anotan", "Ambos Equipos Anotan")
    # Apuesta Sin Empate (DNB)
    assert d._son_complementarias("1", "2", "Apuesta Sin Empate", "Apuesta Sin Empate")

def test_surebet_detection_across_peru_casas():
    d = SurebetDetector()
    detected = []
    d._reportar_surebet = lambda ev, mkt, ca, qa, sa, cb, qb, sb, inv, pre: detected.append({
        "evento": ev, "mercado": mkt, "casa_a": ca, "cuota_a": qa, "sel_a": sa,
        "casa_b": cb, "cuota_b": qb, "sel_b": sb, "inv": inv
    })

    # Betano Más 3.5 Tarjetas @ 1.53
    d.registrar_oportunidad({
        "evento": "Frosinone vs Juventus",
        "casa": "Betano",
        "mercado": "Tarjetas - Mas/Menos",
        "seleccion": "Más 3.5 tarjetas",
        "cuota": 1.53,
        "deporte": "Futbol"
    })
    # Inkabet Menos 3.5 Tarjetas @ 2.90
    d.registrar_oportunidad({
        "evento": "Frosinone Calcio vs Juventus FC",
        "casa": "Inkabet",
        "mercado": "Tarjetas - Mas/Menos",
        "seleccion": "Menos 3.5 tarjetas",
        "cuota": 2.90,
        "deporte": "Futbol"
    })

    assert len(detected) == 1
    sb = detected[0]
    assert sb["casa_a"] in ("Betano", "Inkabet")
    assert sb["casa_b"] in ("Betano", "Inkabet")
    assert sb["inv"] < 1.0

def test_overlapping_team_names_isolation():
    d = SurebetDetector()
    detected = []
    d._reportar_surebet = lambda ev, mkt, ca, qa, sa, cb, qb, sb, inv, pre: detected.append({
        "evento": ev, "mercado": mkt, "casa_a": ca, "cuota_a": qa, "sel_a": sa,
        "casa_b": cb, "cuota_b": qb, "sel_b": sb, "inv": inv
    })

    participantes = ["CA Independiente", "Independiente Rivadavia"]

    # Atlantic: Más 4.5 córners for Independiente Rivadavia @ 2.55
    d.registrar_oportunidad({
        "evento": "CA Independiente vs Independiente Rivadavia",
        "casa": "Atlantic",
        "mercado": "Tiros de Esquina - Mas/Menos (Independiente Rivadavia)",
        "seleccion": "Más de 4.5 córners (Independiente Rivadavia)",
        "cuota": 2.55,
        "deporte": "Futbol",
        "participantes": participantes
    })

    # DoradoBet: Menos 4.5 córners for CA Independiente (Local) @ 2.14
    d.registrar_oportunidad({
        "evento": "CA Independiente vs Independiente Rivadavia",
        "casa": "DoradoBet",
        "mercado": "Tiros de Esquina - Mas/Menos (CA Independiente)",
        "seleccion": "Menos de 4.5 córners (CA Independiente)",
        "cuota": 2.14,
        "deporte": "Futbol",
        "participantes": participantes
    })

    # MUST NOT PAIR because one is CA Independiente and the other is Independiente Rivadavia!
    assert len(detected) == 0

    # But when DoradoBet sends for Independiente Rivadavia @ 2.14, it should match
    d.registrar_oportunidad({
        "evento": "CA Independiente vs Independiente Rivadavia",
        "casa": "DoradoBet",
        "mercado": "Tiros de Esquina - Mas/Menos (Independiente Rivadavia)",
        "seleccion": "Menos de 4.5 córners (Independiente Rivadavia)",
        "cuota": 2.14,
        "deporte": "Futbol",
        "participantes": participantes
    })

    assert len(detected) == 1
    assert "Independiente Rivadavia" in detected[0]["mercado"]
