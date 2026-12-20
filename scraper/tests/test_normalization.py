"""Tests unitarios para normalization.py"""
import pytest
from core.normalization import (
    clean_evento, clean_mercado, normalize_text, remove_accents,
    canonical_mercado, es_side_a, es_side_b, extraer_linea,
    es_mercado_valido, validar_odd, es_cuota_sospechosa,
    eventos_similares, levenshtein,
)


class TestRemoveAccents:
    def test_basic(self):
        assert remove_accents("Madrid") == "Madrid"

    def test_spanish_accents(self):
        assert remove_accents("fútbol") == "futbol"
        assert remove_accents("niño") == "nino"
        assert remove_accents("año") == "ano"

    def test_portuguese_accents(self):
        assert remove_accents("São Paulo") == "Sao Paulo"
        assert remove_accents("Fluminense") == "Fluminense"


class TestNormalizeText:
    def test_lowercase(self):
        assert normalize_text("REAL MADRID") == "real madrid"

    def test_strip(self):
        assert normalize_text("  hello  ") == "hello"

    def test_accents(self):
        assert normalize_text("Fútbol") == "futbol"

    def test_whitespace(self):
        assert normalize_text("hello   world") == "hello world"

    def test_combined(self):
        assert normalize_text("  Real Madrid CF  ") == "real madrid cf"


class TestCleanEvento:
    def test_basic(self):
        assert clean_evento("Real Madrid vs Barcelona") == "real madrid __vs__ barcelona"

    def test_with_tag(self):
        assert clean_evento("Real Madrid vs Barcelona [F]") == "real madrid __vs__ barcelona__fem"

    def test_abbreviations(self):
        result = clean_evento("R. Madrid vs Atl. Madrid")
        assert "r." not in result
        assert "atl." not in result

    def test_stop_words(self):
        result = clean_evento("FC Barcelona vs CD Real Madrid")
        assert "fc" not in result
        assert "cd" not in result

    def test_respeta_orden_local_visitante(self):
        # Ida y vuelta son partidos distintos (ej. Ayr vs Morton / Morton vs Ayr)
        assert clean_evento("Ayr vs Morton") != clean_evento("Morton vs Ayr")
        assert clean_evento("Ayr vs. Morton") == clean_evento("Ayr vs Morton")


class TestCleanMercado:
    def test_basic(self):
        result = clean_mercado("Goles - Mas/Menos")
        assert "goles" in result

    def test_accents(self):
        result = clean_mercado("Hándicap Asiático")
        assert "handicap" in result

    def test_empty(self):
        assert clean_mercado("") == "MERCADO"

    def test_none(self):
        assert clean_mercado(None) == "MERCADO"


class TestCanonicalMercado:
    def test_goles(self):
        assert canonical_mercado("Total de goles") == "Goles - Mas/Menos"

    def test_goles_1er_tiempo(self):
        assert canonical_mercado("Total de goles 1er tiempo") == "Goles 1er Tiempo - Mas/Menos"

    def test_tarjetas(self):
        assert canonical_mercado("Total de tarjetas") == "Tarjetas - Mas/Menos"

    def test_esquinas(self):
        assert canonical_mercado("Total de tiros de esquina") == "Tiros de Esquina - Mas/Menos"

    def test_faltas(self):
        assert canonical_mercado("Faltas") == "Faltas - Mas/Menos"

    def test_btts(self):
        assert canonical_mercado("BTTS") == "Ambos Equipos Anotan"

    def test_unknown(self):
        assert canonical_mercado("unknown market") is None


class TestEsSideA:
    def test_mas(self):
        assert es_side_a("Mas 2.5") is True

    def test_over(self):
        assert es_side_a("Over 2.5") is True

    def test_home(self):
        assert es_side_a("Home") is True

    def test_local(self):
        assert es_side_a("Local") is True

    def test_menos(self):
        assert es_side_a("Menos 2.5") is False

    def test_empty(self):
        assert es_side_a("") is False


class TestEsSideB:
    def test_menos(self):
        assert es_side_b("Menos 2.5") is True

    def test_under(self):
        assert es_side_b("Under 2.5") is True

    def test_away(self):
        assert es_side_b("Away") is True

    def test_mas(self):
        assert es_side_b("Mas 2.5") is False

    def test_empty(self):
        assert es_side_b("") is False


class TestExtraerLinea:
    def test_decimal(self):
        assert extraer_linea("Mas 2.5") == 2.5

    def test_integer(self):
        assert extraer_linea("Mas 3") == 3.0

    def test_comma(self):
        # extraer_linea only matches digits and dots, not commas
        assert extraer_linea("Mas 2,5") == 2.0

    def test_no_number(self):
        assert extraer_linea("Empate") is None

    def test_empty(self):
        assert extraer_linea("") is None


class TestEsMercadoValido:
    def test_valid(self):
        assert es_mercado_valido("Goles - Mas/Menos") is True

    def test_1x2(self):
        assert es_mercado_valido("1x2") is True

    def test_doble_oportunidad(self):
        assert es_mercado_valido("Doble Oportunidad") is False

    def test_short_invalid(self):
        assert es_mercado_valido("abc") is False

    def test_empty(self):
        assert es_mercado_valido("") is False


class TestValidarOdd:
    def test_valid(self):
        odd = {"evento": "A vs B", "casa": "Test", "seleccion": "Mas 2.5", "cuota": 2.0}
        assert validar_odd(odd) == []

    def test_missing_evento(self):
        odd = {"casa": "Test", "seleccion": "Mas 2.5", "cuota": 2.0}
        errors = validar_odd(odd)
        assert any("evento" in e for e in errors)

    def test_missing_casa(self):
        odd = {"evento": "A vs B", "seleccion": "Mas 2.5", "cuota": 2.0}
        errors = validar_odd(odd)
        assert any("casa" in e for e in errors)

    def test_cuota_too_low(self):
        odd = {"evento": "A vs B", "casa": "Test", "seleccion": "Mas 2.5", "cuota": 0.5}
        errors = validar_odd(odd)
        assert any("cuota" in e for e in errors)

    def test_cuota_too_high(self):
        odd = {"evento": "A vs B", "casa": "Test", "seleccion": "Mas 2.5", "cuota": 150}
        errors = validar_odd(odd)
        assert any("cuota" in e for e in errors)

    def test_doble_oportunidad(self):
        odd = {"evento": "A vs B", "casa": "Test", "seleccion": "1", "cuota": 2.0, "mercado": "Doble Oportunidad"}
        errors = validar_odd(odd)
        assert any("Doble Oportunidad" in e for e in errors)


class TestEsCuotaSospechosa:
    def test_normal(self):
        assert es_cuota_sospechosa(2.0) is False

    def test_too_low(self):
        assert es_cuota_sospechosa(0.5) is True

    def test_too_high(self):
        assert es_cuota_sospechosa(100) is True

    def test_invalid(self):
        assert es_cuota_sospechosa("abc") is True

    def test_none(self):
        assert es_cuota_sospechosa(None) is True


class TestLevenshtein:
    def test_same(self):
        assert levenshtein("abc", "abc") == 0

    def test_one_edit(self):
        assert levenshtein("abc", "abd") == 1

    def test_different(self):
        assert levenshtein("abc", "xyz") == 3

    def test_empty(self):
        assert levenshtein("", "abc") == 3


class TestEventosSimilares:
    def test_same(self):
        assert eventos_similares("Real Madrid vs Barcelona", "Real Madrid vs Barcelona") is True

    def test_different_order(self):
        # Local/visitante invertido = otro partido (no deben cruzarse sus cuotas)
        assert eventos_similares("Real Madrid vs Barcelona", "Barcelona vs Real Madrid") is False
        assert eventos_similares("A vs B", "B vs A") is False

    def test_similar(self):
        assert eventos_similares("Real Madrid vs Barcelona", "Real Madrid - Barcelona") is True

    def test_different(self):
        assert eventos_similares("Real Madrid vs Barcelona", "Bayern Munich vs PSG") is False
