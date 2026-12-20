"""
Variantes de nombres de mercados aprendidas de las diferentes casas.
Cada scraper puede nombrar un mismo mercado de forma distinta;
este modulo mapea todas las variantes conocidas al nombre canonico unificado.

Formato: clave = variante normalizada (sin acentos, lowercase, sin espacios extras)
         valor = (nombre_canonico, unidad)
"""

import re
import unicodedata

# Goles
# Tarjetas
# Tiros de Esquina
# Tiros al Arco
# Faltas
# Ambos Equipos Anotan
# Puntos

VARIANTES_MERCADOS = {
    # ─────────────── GOLES - NO OU (deben ir ANTES que "goles" para no caer en Mas/Menos) ───────────────
    "intervalo de goles":               ("Intervalo de Goles", ""),
    "intervalo con mas goles":          ("Intervalo con Mas Goles", ""),
    "goles exactos":                    ("Goles Exactos", ""),
    "multigoles":                       ("Multigoles", ""),
    "petrolul multigoles":              ("Petrolul Multigoles", ""),
    "din bucarest multigoles":          ("Din. Bucarest Multigoles", ""),

    # ──────────────────────────── GOLES ────────────────────────────
    "goles":                            ("Goles - Mas/Menos", "goles"),
    "goles total":                      ("Goles - Mas/Menos", "goles"),
    "goles totales":                    ("Goles - Mas/Menos", "goles"),
    "total goles":                      ("Goles - Mas/Menos", "goles"),
    "total de goles":                   ("Goles - Mas/Menos", "goles"),
    "total goals":                      ("Goles - Mas/Menos", "goles"),
    "goal total":                       ("Goles - Mas/Menos", "goles"),
    "goal totals":                      ("Goles - Mas/Menos", "goles"),
    "mas/menos goles":                  ("Goles - Mas/Menos", "goles"),
    "goles mas/menos":                  ("Goles - Mas/Menos", "goles"),
    "gol del partido":                  ("Goles - Mas/Menos", "goles"),
    "total":                            ("Goles - Mas/Menos", "goles"),
    "total_rounds":                     ("Goles - Mas/Menos", "goles"),
    "puntaje total":                    ("Goles - Mas/Menos", "goles"),
    "mas/menos":                        ("Goles - Mas/Menos", "goles"),
    "over/under":                       ("Goles - Mas/Menos", "goles"),

    # ─────────────── GOLES 1ER TIEMPO ───────────────
    "goles 1er tiempo":                 ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles 1er t":                      ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles 1er tiempo mas/menos":       ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles primer tiempo":              ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total de goles 1er tiempo":        ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total de goles primer tiempo":     ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1st half total goals":             ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1st half goals":                   ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "first half goals":                 ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "first half total goals":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "mas/menos goles en primer tiempo": ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "mas/menos goles en el primer tiempo": ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles totales 1er tiempo":         ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1er tiempo - goles mas/menos":     ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "mitad - total de goles":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1 mitad - total de goles":         ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total goals - 1st half":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total goals - 2nd half":           ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total de goles - 1":               ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "asian total - 1st half":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "asian total 1st half":             ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1st half asian total":             ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total asiatico - 1.a parte":       ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total asiatico - 1ra parte":       ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total asiatico - 1a parte":        ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total asiatico 1er tiempo":        ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total asiatico - 1er tiempo":      ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total asiatico primer tiempo":     ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles asiatico 1er tiempo":        ("Goles 1er Tiempo - Mas/Menos", "goles"),

    # ─────────────── GOLES 2DO TIEMPO ───────────────
    "goles 2do tiempo":                 ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "goles 2do t":                      ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "goles 2do tiempo mas/menos":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "goles segundo tiempo":             ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total de goles 2do tiempo":        ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total de goles segundo tiempo":    ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2nd half total goals":             ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2nd half goals":                   ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "second half goals":                ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "second half total goals":          ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total goals - 2nd half":           ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total de goles - 2":               ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "mas/menos goles en segundo tiempo": ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "mas/menos goles en el segundo tiempo": ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "goles totales 2do tiempo":         ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2do tiempo - goles mas/menos":     ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "asian total - 2nd half":           ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "asian total 2nd half":             ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2nd half asian total":             ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total asiatico - 2.a parte":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total asiatico - 2da parte":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total asiatico - 2a parte":        ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total asiatico 2do tiempo":        ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total asiatico - 2do tiempo":      ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total asiatico segundo tiempo":    ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "goles asiatico 2do tiempo":        ("Goles 2do Tiempo - Mas/Menos", "goles"),

    # ─────────────── GOLES ASIATICO ───────────────
    "goles asiatico":                   ("Goles - Mas/Menos", "goles"),
    "total asiatico goles":             ("Goles - Mas/Menos", "goles"),
    "asian total goals":                ("Goles - Mas/Menos", "goles"),
    "asian total":                      ("Goles - Mas/Menos", "goles"),
    "total asiatico":                   ("Goles - Mas/Menos", "goles"),
    "total de goles asiatico":          ("Goles Asiatico - Mas/Menos", "goles"),
    "asiatico mas/menos goles":         ("Goles Asiatico - Mas/Menos", "goles"),

    # ─────────────── GOLES 1ER TIEMPO ASIATICO ───────────────
    "goles 1er tiempo asiatico":        ("Goles 1er Tiempo Asiatico - Mas/Menos", "goles"),

    # ──────────────────────────── TARJETAS ────────────────────────────
    "tarjetas":                         ("Tarjetas - Mas/Menos", "tarjetas"),
    "tarjetas total":                   ("Tarjetas - Mas/Menos", "tarjetas"),
    "tarjetas totales":                ("Tarjetas - Mas/Menos", "tarjetas"),
    "total tarjetas":                   ("Tarjetas - Mas/Menos", "tarjetas"),
    "total de tarjetas":                ("Tarjetas - Mas/Menos", "tarjetas"),
    "total cards":                      ("Tarjetas - Mas/Menos", "tarjetas"),
    "mas/menos tarjetas":               ("Tarjetas - Mas/Menos", "tarjetas"),
    "tarjetas mas/menos":               ("Tarjetas - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS 1ER TIEMPO ───────────────
    "tarjetas 1er tiempo":              ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "tarjetas primer tiempo":           ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "total de tarjetas 1er tiempo":    ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "total de tarjetas primer tiempo":  ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "1st half cards":                   ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS 2DO TIEMPO ───────────────
    "tarjetas 2do tiempo":              ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "tarjetas segundo tiempo":          ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "total de tarjetas 2do tiempo":    ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "total de tarjetas segundo tiempo": ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "2nd half cards":                   ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS ASIATICO ───────────────
    "tarjetas asiatico":                ("Tarjetas Asiatico - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS ROJAS ───────────────
    "tarjetas rojas":                   ("Tarjetas Rojas - Mas/Menos", "tarjetas rojas"),
    "total de tarjetas rojas":          ("Tarjetas Rojas - Mas/Menos", "tarjetas rojas"),
    "red cards":                        ("Tarjetas Rojas - Mas/Menos", "tarjetas rojas"),

    # ──────────────────────────── TIROS DE ESQUINA ────────────────────────────
    "esquina":                          ("Tiros de Esquina - Mas/Menos", "corners"),
    "esquinas":                         ("Tiros de Esquina - Mas/Menos", "corners"),
    "corner":                           ("Tiros de Esquina - Mas/Menos", "corners"),
    "corners":                          ("Tiros de Esquina - Mas/Menos", "corners"),
    "corner total":                     ("Tiros de Esquina - Mas/Menos", "corners"),
    "esquina total":                    ("Tiros de Esquina - Mas/Menos", "corners"),
    "total esquina":                    ("Tiros de Esquina - Mas/Menos", "corners"),
    "total de esquina":                 ("Tiros de Esquina - Mas/Menos", "corners"),
    "total de corners":                 ("Tiros de Esquina - Mas/Menos", "corners"),
    "total de tiros de esquina":        ("Tiros de Esquina - Mas/Menos", "corners"),
    "total corners":                    ("Tiros de Esquina - Mas/Menos", "corners"),
    "tiros de esquina":                 ("Tiros de Esquina - Mas/Menos", "corners"),
    "mas/menos corners":                ("Tiros de Esquina - Mas/Menos", "corners"),
    "mas/menos esquina":                ("Tiros de Esquina - Mas/Menos", "corners"),
    "corners mas/menos":                ("Tiros de Esquina - Mas/Menos", "corners"),

    # ─────────────── ESQUINA 1ER TIEMPO ───────────────
    "esquina 1er tiempo":               ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "corner 1er tiempo":                ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "total esquina 1er tiempo":         ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "corners 1er tiempo":               ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "1st half total corners":           ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "1st half corners":                 ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "total corners - 1st half":         ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),

    # ─────────────── ESQUINA 2DO TIEMPO ───────────────
    "esquina 2do tiempo":               ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "corner 2do tiempo":                ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "total esquina 2do tiempo":         ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "corners 2do tiempo":               ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "2nd half corners":                 ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "total corners - 2nd half":         ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),

    # ─────────────── ESQUINA ASIATICO ───────────────
    "esquina asiatico":                 ("Tiros de Esquina Asiatico - Mas/Menos", "corners"),
    "corner asiatico":                  ("Tiros de Esquina Asiatico - Mas/Menos", "corners"),
    "asian corners":                    ("Tiros de Esquina Asiatico - Mas/Menos", "corners"),

    # ──────────────────────────── TIROS AL ARCO ────────────────────────────
    "tiros al arco":                    ("Tiros al Arco - Mas/Menos", "tiros"),
    "tiro al arco":                     ("Tiros al Arco - Mas/Menos", "tiros"),
    "tiros a puerta":                   ("Tiros al Arco - Mas/Menos", "tiros"),
    "total tiros al arco":              ("Tiros al Arco - Mas/Menos", "tiros"),
    "total de tiros al arco":           ("Tiros al Arco - Mas/Menos", "tiros"),
    "total de tiros a puerta":          ("Tiros al Arco - Mas/Menos", "tiros"),
    "total shots on target":            ("Tiros al Arco - Mas/Menos", "tiros"),
    "shots on target":                  ("Tiros al Arco - Mas/Menos", "tiros"),
    "mas/menos tiros al arco":          ("Tiros al Arco - Mas/Menos", "tiros"),

    # ─────────────── TIROS AL ARCO 1ER TIEMPO ───────────────
    "tiros al arco 1er tiempo":         ("Tiros al Arco 1er Tiempo - Mas/Menos", "tiros"),

    # ─────────────── TIROS AL ARCO 2DO TIEMPO ───────────────
    "tiros al arco 2do tiempo":         ("Tiros al Arco 2do Tiempo - Mas/Menos", "tiros"),

    # ─────────────── TIROS AL ARCO ASIATICO ───────────────
    "tiros al arco asiatico":           ("Tiros al Arco Asiatico - Mas/Menos", "tiros"),

    # ──────────────────────────── FALTAS ────────────────────────────
    "faltas":                           ("Faltas - Mas/Menos", "faltas"),
    "falta":                            ("Faltas - Mas/Menos", "faltas"),
    "total faltas":                     ("Faltas - Mas/Menos", "faltas"),
    "total de faltas":                  ("Faltas - Mas/Menos", "faltas"),
    "total fouls":                      ("Faltas - Mas/Menos", "faltas"),
    "mas/menos faltas":                 ("Faltas - Mas/Menos", "faltas"),
    "faltas mas/menos":                 ("Faltas - Mas/Menos", "faltas"),

    # ─────────────── AMBOS EQUIPOS ANOTAN 1ER TIEMPO ───────────────
    "ambos equipos anotan 1er tiempo":          ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcan 1er tiempo":          ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotaran 1er tiempo":        ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcaran 1er tiempo":        ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotaran en el 1er tiempo":  ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcaran en el 1er tiempo":  ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotan primer tiempo":       ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotaran primer tiempo":     ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcan primer tiempo":       ("1er Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcaran primer tiempo":     ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1a mitad - ambos equipos marcan":          ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1.a mitad - ambos equipos marcan":         ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1er tiempo - ambos equipos marcan":        ("1er Tiempo - Ambos Equipos Anotan", ""),
    "primera mitad - ambos equipos marcan":     ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1a mitad - ambos equipos anotan":          ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1.a mitad - ambos equipos anotan":         ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1er tiempo ambos equipos anotan":          ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1er t ambos equipos anotan":               ("1er Tiempo - Ambos Equipos Anotan", ""),
    "both teams to score 1st half":             ("1er Tiempo - Ambos Equipos Anotan", ""),
    "1st half both teams to score":             ("1er Tiempo - Ambos Equipos Anotan", ""),
    "both teams to score - 1st half":           ("1er Tiempo - Ambos Equipos Anotan", ""),
    "both teams to score - 2nd half":           ("2do Tiempo - Ambos Equipos Anotan", ""),

    # ─────────────── AMBOS EQUIPOS ANOTAN 2DO TIEMPO ───────────────
    "ambos equipos anotan 2do tiempo":          ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcan 2do tiempo":          ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotaran 2do tiempo":        ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcaran 2do tiempo":        ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotaran en el 2do tiempo":  ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcaran en el 2do tiempo":  ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotan segundo tiempo":      ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos anotaran segundo tiempo":    ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcan segundo tiempo":      ("2do Tiempo - Ambos Equipos Anotan", ""),
    "ambos equipos marcaran segundo tiempo":    ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2a mitad - ambos equipos marcan":          ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2.a mitad - ambos equipos marcan":         ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2do tiempo - ambos equipos marcan":        ("2do Tiempo - Ambos Equipos Anotan", ""),
    "segunda mitad - ambos equipos marcan":     ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2a mitad - ambos equipos anotan":          ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2.a mitad - ambos equipos anotan":         ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2do tiempo ambos equipos anotan":          ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2do t ambos equipos anotan":               ("2do Tiempo - Ambos Equipos Anotan", ""),
    "both teams to score 2nd half":             ("2do Tiempo - Ambos Equipos Anotan", ""),
    "2nd half both teams to score":             ("2do Tiempo - Ambos Equipos Anotan", ""),

    # ──────────────────────────── AMBOS EQUIPOS ANOTAN ────────────────────────────
    "ambos equipos anotan":             ("Ambos Equipos Anotan", ""),
    "ambos equipos marcan":             ("Ambos Equipos Anotan", ""),
    "ambos equipos anotaran":           ("Ambos Equipos Anotan", ""),
    "ambos equipos marcaran":           ("Ambos Equipos Anotan", ""),
    "both teams to score":              ("Ambos Equipos Anotan", ""),
    "bothscore":                        ("Ambos Equipos Anotan", ""),
    "both score":                       ("Ambos Equipos Anotan", ""),
    "btts":                             ("Ambos Equipos Anotan", ""),
    "gg":                               ("Ambos Equipos Anotan", ""),
    "ambos anotan":                     ("Ambos Equipos Anotan", ""),

    # ──────────────────────────── PUNTOS ────────────────────────────
    "puntos":                           ("Puntos - Mas/Menos", "puntos"),
    "puntos total":                     ("Puntos - Mas/Menos", "puntos"),
    "puntos totales":                   ("Puntos - Mas/Menos", "puntos"),
    "total puntos":                     ("Puntos - Mas/Menos", "puntos"),
    "total de puntos":                  ("Puntos - Mas/Menos", "puntos"),
    "point totals":                     ("Puntos - Mas/Menos", "puntos"),
    "total point":                      ("Puntos - Mas/Menos", "puntos"),
    "total points":                     ("Puntos - Mas/Menos", "puntos"),

    # ─────────────── GOLES — INVERSOS (Inkabet/Betano: "1er Tiempo - Goles Mas/Menos") ───────────────
    "1er tiempo goles mas/menos":       ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1er tiempo goles":                 ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "2do tiempo goles mas/menos":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2do tiempo goles":                 ("Goles 2do Tiempo - Mas/Menos", "goles"),

    # ─────────────── TARJETAS AMARILLAS ───────────────
    "tarjetas amarillas":               ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),
    "tarjeta amarilla":                 ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),
    "total tarjetas amarillas":         ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),
    "yellow cards":                     ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),
    "total yellow cards":               ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),
    "amonestacion":                     ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),
    "amonestaciones":                   ("Tarjetas Amarillas - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS AMARILLAS 1ER TIEMPO ───────────────
    "tarjetas amarillas 1er tiempo":    ("Tarjetas Amarillas 1er Tiempo - Mas/Menos", "tarjetas"),
    "tarjetas amarillas primer tiempo": ("Tarjetas Amarillas 1er Tiempo - Mas/Menos", "tarjetas"),
    "1st half yellow cards":            ("Tarjetas Amarillas 1er Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS AMARILLAS 2DO TIEMPO ───────────────
    "tarjetas amarillas 2do tiempo":    ("Tarjetas Amarillas 2do Tiempo - Mas/Menos", "tarjetas"),
    "tarjetas amarillas segundo tiempo": ("Tarjetas Amarillas 2do Tiempo - Mas/Menos", "tarjetas"),
    "2nd half yellow cards":            ("Tarjetas Amarillas 2do Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── AMBOS EQUIPOS RECIBEN TARJETA ───────────────
    "ambos equipos reciben tarjeta":     ("Ambos Equipos Reciben Tarjeta", ""),
    "both teams to receive a card":      ("Ambos Equipos Reciben Tarjeta", ""),
    "both teams receive card":           ("Ambos Equipos Reciben Tarjeta", ""),
    "ambos equipos reciben 2 tarjetas":  ("Ambos Equipos Reciben 2+ Tarjetas", ""),
    "ambos equipos reciben 2+ tarjetas": ("Ambos Equipos Reciben 2+ Tarjetas", ""),
    "both teams to receive 2 cards":     ("Ambos Equipos Reciben 2+ Tarjetas", ""),

    # ─────────────── TARJETAS — HANDICAP ───────────────
    "tarjetas handicap":                ("Tarjetas - Handicap", ""),
    "handicap tarjetas":                ("Tarjetas - Handicap", ""),
    "cards handicap":                   ("Tarjetas - Handicap", ""),

    # ─────────────── TARJETAS 1ER TIEMPO PAR/IMPAR ───────────────
    "tarjetas 1er tiempo par/impar":    ("Tarjetas 1er Tiempo - Par/Impar", ""),
    "tarjetas 1er tiempo par impar":    ("Tarjetas 1er Tiempo - Par/Impar", ""),

    # ─────────────── TARJETAS 2DO TIEMPO PAR/IMPAR ───────────────
    "tarjetas 2do tiempo par/impar":    ("Tarjetas 2do Tiempo - Par/Impar", ""),
    "tarjetas 2do tiempo par impar":    ("Tarjetas 2do Tiempo - Par/Impar", ""),

    # ─────────────── TARJETAS — INVERSOS (Betano: "1er Tiempo - Tarjetas Mas/Menos") ───────────────
    "1er tiempo tarjetas mas/menos":    ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "1er tiempo tarjetas":              ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "2do tiempo tarjetas mas/menos":    ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "2do tiempo tarjetas":              ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── ESQUINA — INVERSOS (Betano: "1er Tiempo - Tiros de Esquina Mas/Menos") ───────────────
    "1er tiempo tiros de esquina mas/menos":  ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "1er tiempo tiros de esquina":            ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "1er tiempo corners mas/menos":           ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "2do tiempo tiros de esquina mas/menos":  ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "2do tiempo tiros de esquina":            ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "2do tiempo corners mas/menos":           ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),

    # ─────────────── FALTAS — INVERSOS ───────────────
    "1er tiempo faltas mas/menos":      ("Faltas 1er Tiempo - Mas/Menos", "faltas"),
    "2do tiempo faltas mas/menos":      ("Faltas 2do Tiempo - Mas/Menos", "faltas"),

    # ─────────────── TIROS AL ARCO — INVERSOS ───────────────
    "1er tiempo tiros al arco mas/menos":  ("Tiros al Arco 1er Tiempo - Mas/Menos", "tiros"),
    "2do tiempo tiros al arco mas/menos":  ("Tiros al Arco 2do Tiempo - Mas/Menos", "tiros"),

    # ──────────────────────────── ESQUINA — ESPECIALES (Inkabet) ────────────────────────────
    "tiros de esquina handicap":        ("Tiros de Esquina - Handicap", ""),
    "esquina handicap":                 ("Tiros de Esquina - Handicap", ""),
    "corner handicap":                  ("Tiros de Esquina - Handicap", ""),

    # ─────────────── ESQUINA HANDICAP 1ER TIEMPO (DoradoBet) ───────────────
    "tiros de esquina 1er tiempo handicap":   ("Tiros de Esquina 1er Tiempo - Handicap", ""),
    "esquina 1er tiempo handicap":            ("Tiros de Esquina 1er Tiempo - Handicap", ""),

    # ─────────────── ESQUINA HANDICAP 2DO TIEMPO (DoradoBet) ───────────────
    "tiros de esquina 2do tiempo handicap":   ("Tiros de Esquina 2do Tiempo - Handicap", ""),
    "esquina 2do tiempo handicap":            ("Tiros de Esquina 2do Tiempo - Handicap", ""),
    "tiros de esquina mas 3":           ("Tiros de Esquina - Mas (3)", ""),
    "esquina mas 3":                    ("Tiros de Esquina - Mas (3)", ""),
    "corner mas 3":                     ("Tiros de Esquina - Mas (3)", ""),
    "tiros de esquina mas":             ("Tiros de Esquina - Mas", ""),
    "esquina mas":                      ("Tiros de Esquina - Mas", ""),
    "corner mas":                       ("Tiros de Esquina - Mas", ""),
    "tiros de esquina rango":           ("Tiros de Esquina - Rango", ""),
    "esquina rango":                    ("Tiros de Esquina - Rango", ""),
    "corner rango":                     ("Tiros de Esquina - Rango", ""),
    "tiros de esquina par impar":       ("Tiros de Esquina - Par/Impar", ""),
    "esquina par impar":                ("Tiros de Esquina - Par/Impar", ""),
    "corner par impar":                 ("Tiros de Esquina - Par/Impar", ""),
    "tiros de esquina par/impar":       ("Tiros de Esquina - Par/Impar", ""),
    "esquina par/impar":                ("Tiros de Esquina - Par/Impar", ""),

    # ─────────────── ESQUINA 1ER TIEMPO PAR/IMPAR (ApuestaTotal) ───────────────
    "tiros de esquina 1er tiempo par/impar":  ("Tiros de Esquina 1er Tiempo - Par/Impar", ""),
    "esquina 1er tiempo par/impar":           ("Tiros de Esquina 1er Tiempo - Par/Impar", ""),
    "tiros de esquina 1ra mitad par/impar":  ("Tiros de Esquina 1er Tiempo - Par/Impar", ""),
    "tiros de esquina numero exacto":   ("Tiros de Esquina - Numero Exacto", ""),
    "esquina numero exacto":            ("Tiros de Esquina - Numero Exacto", ""),
    "corner exacto":                    ("Tiros de Esquina - Numero Exacto", ""),
    "carrera 2 tiros de esquina":       ("Carrera 2 Tiros de Esquina", ""),
    "carrera 2 esquina":                ("Carrera 2 Tiros de Esquina", ""),
    "carrera 2 corners":                ("Carrera 2 Tiros de Esquina", ""),
    "race to 2 corners":                ("Carrera 2 Tiros de Esquina", ""),
    "carrera 3 tiros de esquina":       ("Carrera 3 Tiros de Esquina", ""),
    "carrera 3 esquina":                ("Carrera 3 Tiros de Esquina", ""),
    "carrera 3 corners":                ("Carrera 3 Tiros de Esquina", ""),
    "race to 3 corners":                ("Carrera 3 Tiros de Esquina", ""),
    "equipo 1er tiro de esquina":       ("Equipo 1er Tiro de Esquina", ""),
    "equipo primer tiro de esquina":    ("Equipo 1er Tiro de Esquina", ""),
    "team first corner":                ("Equipo 1er Tiro de Esquina", ""),
    "tiempo 1er tiro de esquina":       ("Tiempo 1er Tiro de Esquina", ""),
    "time first corner":                ("Tiempo 1er Tiro de Esquina", ""),
    "1er tiempo ambos tiro de esquina": ("1er Tiempo - Ambos Tiro de Esquina", ""),
    "1st half both corner":             ("1er Tiempo - Ambos Tiro de Esquina", ""),

    # ──────────────────────────── EQUIPO ANOTA 1ER GOL (Inkabet) ────────────────────────────
    "equipo que anota el gol 1":        ("Equipo que Anota el 1er Gol", ""),
    "equipo que anota el primer gol":   ("Equipo que Anota el 1er Gol", ""),
    "equipo que anota el ultimo gol":   ("Equipo que Anota el Ultimo Gol", ""),
    "equipo que anota el ultimo":       ("Equipo que Anota el Ultimo Gol", ""),
    "1er tiempo equipo que anota el gol 1":  ("1er Tiempo - Equipo que Anota el 1er Gol", ""),
    "2o tiempo equipo que anota el gol 1":   ("2do Tiempo - Equipo que Anota el 1er Gol", ""),

    # ──────────────────────────── CARRERA DE GOLES (Inkabet) ────────────────────────────
    "carrera hacia los 2 goles":        ("Carrera hacia los 2 Goles", ""),
    "carrera hacia los 3 goles":        ("Carrera hacia los 3 Goles", ""),
    "race to 2 goals":                  ("Carrera hacia los 2 Goles", ""),
    "race to 3 goals":                  ("Carrera hacia los 3 Goles", ""),

    # ──────────────────────────── TIEMPO DEL 1ER GOL (Inkabet) ────────────────────────────
    "tiempo del 1er gol":               ("Tiempo del 1er Gol", ""),
    "tiempo del primer gol":            ("Tiempo del 1er Gol", ""),
    "minuto del gol 1":                 ("Minuto del 1er Gol", ""),

    # ───────── GOL EN RANGO DE MINUTOS (Inkabet) ─────────
    "gol 00:00":                        ("Gol en Rango de Minutos", ""),

    # ──────────────────────────── GOL EN AMBAS MITADES (OlimpoBet) ────────────────────────────
    "gol en ambas mitades":             ("Gol en Ambas Mitades", ""),
    "goal in both halves":              ("Gol en Ambas Mitades", ""),

    # ──────────────────────────── HANDICAP (OlimpoBet/RushBet) ────────────────────────────
    "handicap":                         ("Handicap", ""),
    "hándicap":                         ("Handicap", ""),
    "handicap asiatico":                ("Handicap Asiatico", ""),
    "hándicap asiático":               ("Handicap Asiatico", ""),

    # ─────────────── HANDICAP ASIATICO 1ER TIEMPO ───────────────
    "handicap asiatico 1er tiempo":     ("Handicap Asiatico 1er Tiempo", ""),
    "handicap asiatico 1ra parte":     ("Handicap Asiatico 1er Tiempo", ""),
    "hándicap asiático 1ra parte":     ("Handicap Asiatico 1er Tiempo", ""),
    "asian handicap 1st half":         ("Handicap Asiatico 1er Tiempo", ""),
    "asian handicap - 1st half":       ("Handicap Asiatico 1er Tiempo", ""),

    # ──────────────────────────── TOTAL ASIATICO (RushBet) ────────────────────────────
    "total asiatico":                   ("Total Asiatico", ""),
    "asian total":                      ("Total Asiatico", ""),

    # ─────────────── TOTAL ASIATICO 1ER TIEMPO ───────────────
    "total asiatico 1er tiempo":        ("Total Asiatico 1er Tiempo", ""),
    "total asiatico 1ra parte":        ("Total Asiatico 1er Tiempo", ""),

    # ─────────────── TOTAL ASIATICO 2DO TIEMPO ───────────────
    "total asiatico 2do tiempo":        ("Total Asiatico 2do Tiempo", ""),
    "total asiatico 2da mitad":        ("Total Asiatico 2do Tiempo", ""),

    # ─────────────── HANDICAP 1ER TIEMPO (Stake) ───────────────
    "handicap 1er tiempo":              ("Handicap 1er Tiempo", ""),
    "hándicap 1er tiempo":              ("Handicap 1er Tiempo", ""),
    "1ra parte handicap":               ("Handicap 1er Tiempo", ""),

    # ─────────────── HANDICAP 2DO TIEMPO (Stake) ───────────────
    "handicap 2do tiempo":              ("Handicap 2do Tiempo", ""),
    "hándicap 2do tiempo":              ("Handicap 2do Tiempo", ""),
    "2da parte handicap":               ("Handicap 2do Tiempo", ""),

    # ─────────────── HANDICAP ASIATICO 2DO TIEMPO (Stake) ───────────────
    "handicap asiatico 2do tiempo":     ("Handicap Asiatico 2do Tiempo", ""),
    "handicap asiatico 2da mitad":     ("Handicap Asiatico 2do Tiempo", ""),
    "hándicap asiático 2da mitad":     ("Handicap Asiatico 2do Tiempo", ""),
    "asian handicap 2nd half":         ("Handicap Asiatico 2do Tiempo", ""),
    "asian handicap - 2nd half":       ("Handicap Asiatico 2do Tiempo", ""),

    # ──────────────────────────── APUESTA SIN EMPATE (Betano) ────────────────────────────
    "apuesta sin empate":               ("Apuesta Sin Empate", ""),
    "no empate":                        ("Apuesta Sin Empate", ""),
    "draw no bet":                      ("Apuesta Sin Empate", ""),

    # ──────────────────────────── RESULTADO 1ER TIEMPO ────────────────────────────
    "resultado del 1er tiempo":         ("Resultado 1er Tiempo", ""),
    "resultado del primer tiempo":      ("Resultado 1er Tiempo", ""),
    "resultado del descanso":           ("Resultado 1er Tiempo", ""),
    "resultado 1er tiempo":             ("Resultado 1er Tiempo", ""),
    "resultado primer tiempo":          ("Resultado 1er Tiempo", ""),
    "resultado descanso":               ("Resultado 1er Tiempo", ""),
    "resultado 1ra mitad":              ("Resultado 1er Tiempo", ""),
    "resultado primera mitad":          ("Resultado 1er Tiempo", ""),
    "resultado 1ª mitad":               ("Resultado 1er Tiempo", ""),
    "1er tiempo resultado":             ("Resultado 1er Tiempo", ""),
    "primer tiempo resultado":          ("Resultado 1er Tiempo", ""),
    "descanso resultado":               ("Resultado 1er Tiempo", ""),
    "1ra mitad resultado":              ("Resultado 1er Tiempo", ""),
    "primera mitad resultado":          ("Resultado 1er Tiempo", ""),
    "half time result":                 ("Resultado 1er Tiempo", ""),
    "1st half result":                  ("Resultado 1er Tiempo", ""),
    "first half result":                ("Resultado 1er Tiempo", ""),
    "ht result":                        ("Resultado 1er Tiempo", ""),
    "ganador 1er tiempo":               ("Resultado 1er Tiempo", ""),
    "ganador primer tiempo":            ("Resultado 1er Tiempo", ""),
    "ganador 1ra mitad":                ("Resultado 1er Tiempo", ""),
    "1st half winner":                  ("Resultado 1er Tiempo", ""),
    "first half winner":                ("Resultado 1er Tiempo", ""),

    # ──────────────────────────── RESULTADO 2DO TIEMPO ────────────────────────────
    "resultado del 2do tiempo":         ("Resultado 2do Tiempo", ""),
    "resultado del segundo tiempo":     ("Resultado 2do Tiempo", ""),
    "resultado 2do tiempo":             ("Resultado 2do Tiempo", ""),
    "resultado segundo tiempo":         ("Resultado 2do Tiempo", ""),
    "resultado 2da mitad":              ("Resultado 2do Tiempo", ""),
    "resultado segunda mitad":          ("Resultado 2do Tiempo", ""),
    "resultado 2ª mitad":               ("Resultado 2do Tiempo", ""),
    "2do tiempo resultado":             ("Resultado 2do Tiempo", ""),
    "segundo tiempo resultado":         ("Resultado 2do Tiempo", ""),
    "2da mitad resultado":              ("Resultado 2do Tiempo", ""),
    "segunda mitad resultado":          ("Resultado 2do Tiempo", ""),
    "2nd half result":                  ("Resultado 2do Tiempo", ""),
    "second half result":               ("Resultado 2do Tiempo", ""),
    "ganador 2do tiempo":               ("Resultado 2do Tiempo", ""),
    "ganador segundo tiempo":           ("Resultado 2do Tiempo", ""),
    "ganador 2da mitad":                ("Resultado 2do Tiempo", ""),
    "2nd half winner":                  ("Resultado 2do Tiempo", ""),
    "second half winner":               ("Resultado 2do Tiempo", ""),

    # ──────────────────────────── 1X2 / RESULTADO FINAL ────────────────────────────
    "1x2":                              ("1X2", ""),
    "1 x 2":                            ("1X2", ""),
    "resultado del partido":            ("1X2", ""),
    "resultado del encuentro":          ("1X2", ""),
    "resultado tiempo completo":        ("1X2", ""),
    "resultado tiempo reglamentario":   ("1X2", ""),
    "resultado final":                  ("1X2", ""),
    "resultado":                        ("1X2", ""),
    "match result":                     ("1X2", ""),
    "match winner":                     ("1X2", ""),
    "ganador del partido":              ("1X2", ""),
    "ganador":                          ("1X2", ""),
    "winner":                           ("1X2", ""),
    "1x2 (3-way)":                      ("1X2", ""),
    "tres vias":                        ("1X2", ""),
    "3-way":                            ("1X2", ""),
    "3 way":                            ("1X2", ""),

    # ──────────────────────────── DOBLE OPORTUNIDAD ────────────────────────────
    "doble oportunidad":                ("Doble Oportunidad", ""),
    "double chance":                    ("Doble Oportunidad", ""),

    # ──────────────────────────── GOLES — VARIANTES ADICIONALES ────────────────────────────
    "goles sobre bajo":                 ("Goles - Mas/Menos", "goles"),
    "over under goles":                 ("Goles - Mas/Menos", "goles"),
    "under over goles":                 ("Goles - Mas/Menos", "goles"),
    "total de goles del partido":       ("Goles - Mas/Menos", "goles"),
    "goles totales del partido":        ("Goles - Mas/Menos", "goles"),
    "goles total del partido":          ("Goles - Mas/Menos", "goles"),
    "goles en el partido":              ("Goles - Mas/Menos", "goles"),
    "goles del encuentro":              ("Goles - Mas/Menos", "goles"),
    "numero de goles":                  ("Goles - Mas/Menos", "goles"),
    "numero goles":                     ("Goles - Mas/Menos", "goles"),
    "numero exacto de goles":           ("Goles - Mas/Menos", "goles"),
    "total de goles alternativo":       ("Goles - Mas/Menos", "goles"),
    "total de goles rango":             ("Goles - Mas/Menos", "goles"),
    "rango de total de goles reducido": ("Goles - Mas/Menos", "goles"),
    "total de goles 3 opciones":        ("Goles - Mas/Menos", "goles"),
    "goles totales en el partido":      ("Goles - Mas/Menos", "goles"),
    "over/under goles":                 ("Goles - Mas/Menos", "goles"),
    "ou goles":                         ("Goles - Mas/Menos", "goles"),
    "mas menos goles":                  ("Goles - Mas/Menos", "goles"),
    "total goles del equipo":           ("Goles - Mas/Menos", "goles"),
    "total de goles del equipo":        ("Goles - Mas/Menos", "goles"),

    # ─────────────── GOLES PAR/IMPAR ───────────────
    "total de goles par/impar":         ("Goles - Par/Impar", ""),
    "total de goles par impar":         ("Goles - Par/Impar", ""),
    "goles par/impar":                  ("Goles - Par/Impar", ""),
    "goles par impar":                  ("Goles - Par/Impar", ""),
    "odd/even goals":                   ("Goles - Par/Impar", ""),

    # ─────────────── GOLES 1ER TIEMPO — ADICIONALES ───────────────
    "goles 1er tiempo total":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles primer tiempo total":        ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1er tiempo mas/menos goles":       ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "primer tiempo mas/menos goles":    ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total goles 1er tiempo":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "total goles primer tiempo":        ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles en el 1er tiempo":           ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "goles primer tiempo mas/menos":    ("Goles 1er Tiempo - Mas/Menos", "goles"),
    "1st half over/under":              ("Goles 1er Tiempo - Mas/Menos", "goles"),

    # ─────────────── GOLES 2DO TIEMPO PAR/IMPAR ───────────────
    "goles 2do tiempo par/impar":       ("Goles 2do Tiempo - Par/Impar", ""),
    "2nd half odd/even":                ("Goles 2do Tiempo - Par/Impar", ""),

    # ─────────────── GOLES 2DO TIEMPO ASIATICO ───────────────
    "goles 2do tiempo asiatico":        ("Goles 2do Tiempo Asiatico - Mas/Menos", "goles"),
    "goles 2do tiempo asiatico mas/menos": ("Goles 2do Tiempo Asiatico - Mas/Menos", "goles"),
    "goles segundo tiempo asiatico":    ("Goles 2do Tiempo Asiatico - Mas/Menos", "goles"),

    # ─────────────── GOLES 1ER TIEMPO PAR/IMPAR (Atlantic) ───────────────
    "goles 1er tiempo par/impar":       ("Goles 1er Tiempo - Par/Impar", ""),
    "1st half odd/even":                ("Goles 1er Tiempo - Par/Impar", ""),

    # ─────────────── GOLES 2DO TIEMPO — ADICIONALES ───────────────
    "goles 2do tiempo total":           ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "goles segundo tiempo total":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2do tiempo mas/menos goles":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "segundo tiempo mas/menos goles":   ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total goles 2do tiempo":           ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "total goles segundo tiempo":       ("Goles 2do Tiempo - Mas/Menos", "goles"),
    "2nd half over/under":              ("Goles 2do Tiempo - Mas/Menos", "goles"),

    # ─────────────── GOLES ASIATICO — ADICIONALES ───────────────
    "goles asiatico mas/menos":         ("Goles Asiatico - Mas/Menos", "goles"),
    "asiatico goles":                   ("Goles Asiatico - Mas/Menos", "goles"),
    "total asiatico de goles":          ("Goles Asiatico - Mas/Menos", "goles"),
    "total asiatiko goles":             ("Goles Asiatico - Mas/Menos", "goles"),
    "total asiatico goles":             ("Goles Asiatico - Mas/Menos", "goles"),
    "goles total asiatico":             ("Goles Asiatico - Mas/Menos", "goles"),

    # ─────────────── GOLES 1ER TIEMPO ASIATICO — ADICIONALES ───────────────
    "goles 1er tiempo asiatico mas/menos":  ("Goles 1er Tiempo Asiatico - Mas/Menos", "goles"),
    "goles primer tiempo asiatico":          ("Goles 1er Tiempo Asiatico - Mas/Menos", "goles"),

    # ──────────────────────────── TARJETAS — VARIANTES ADICIONALES ────────────────────────────
    "tarjetas del partido":             ("Tarjetas - Mas/Menos", "tarjetas"),
    "total de tarjetas del partido":    ("Tarjetas - Mas/Menos", "tarjetas"),
    "tarjetas totales del partido":     ("Tarjetas - Mas/Menos", "tarjetas"),
    "total cards match":                ("Tarjetas - Mas/Menos", "tarjetas"),
    "ou tarjetas":                      ("Tarjetas - Mas/Menos", "tarjetas"),
    "over/under tarjetas":              ("Tarjetas - Mas/Menos", "tarjetas"),
    "mas menos tarjetas":               ("Tarjetas - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS PAR/IMPAR (ApuestaTotal) ───────────────
    "tarjetas par impar":               ("Tarjetas - Par/Impar", ""),
    "tarjetas par/impar":               ("Tarjetas - Par/Impar", ""),
    "cards odd/even":                   ("Tarjetas - Par/Impar", ""),

    # ─────────────── TARJETAS 1ER TIEMPO — ADICIONALES ───────────────
    "tarjetas 1er tiempo total":        ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "1er tiempo mas/menos tarjetas":    ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    "total tarjetas 1er tiempo":        ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS 2DO TIEMPO — ADICIONALES ───────────────
    "tarjetas 2do tiempo total":        ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "2do tiempo mas/menos tarjetas":    ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),
    "total tarjetas 2do tiempo":        ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas"),

    # ─────────────── TARJETAS ROJAS 1ER TIEMPO ───────────────
    "tarjetas rojas 1er tiempo":        ("Tarjetas Rojas 1er Tiempo - Mas/Menos", "tarjetas rojas"),
    "tarjetas rojas primer tiempo":     ("Tarjetas Rojas 1er Tiempo - Mas/Menos", "tarjetas rojas"),
    "1st half red cards":               ("Tarjetas Rojas 1er Tiempo - Mas/Menos", "tarjetas rojas"),

    # ─────────────── TARJETAS ROJAS 2DO TIEMPO ───────────────
    "tarjetas rojas 2do tiempo":        ("Tarjetas Rojas 2do Tiempo - Mas/Menos", "tarjetas rojas"),
    "tarjetas rojas segundo tiempo":    ("Tarjetas Rojas 2do Tiempo - Mas/Menos", "tarjetas rojas"),
    "2nd half red cards":               ("Tarjetas Rojas 2do Tiempo - Mas/Menos", "tarjetas rojas"),

    # ─────────────── TARJETAS ROJAS — ADICIONALES ───────────────
    "tarjetas rojas total":             ("Tarjetas Rojas - Mas/Menos", "tarjetas rojas"),
    "total tarjetas rojas del partido": ("Tarjetas Rojas - Mas/Menos", "tarjetas rojas"),
    "red cards total":                  ("Tarjetas Rojas - Mas/Menos", "tarjetas rojas"),

    # ─────────────── TARJETAS ASIATICO — ADICIONALES ───────────────
    "tarjetas asiatico mas/menos":      ("Tarjetas Asiatico - Mas/Menos", "tarjetas"),
    "asiatico tarjetas":                ("Tarjetas Asiatico - Mas/Menos", "tarjetas"),

    # ──────────────────────────── ESQUINA — VARIANTES ADICIONALES ────────────────────────────
    "tiros de esquina del partido":     ("Tiros de Esquina - Mas/Menos", "corners"),
    "esquinas del partido":             ("Tiros de Esquina - Mas/Menos", "corners"),
    "total de esquinas del partido":    ("Tiros de Esquina - Mas/Menos", "corners"),
    "total de corners del partido":     ("Tiros de Esquina - Mas/Menos", "corners"),
    "ou corners":                       ("Tiros de Esquina - Mas/Menos", "corners"),
    "ou esquinas":                      ("Tiros de Esquina - Mas/Menos", "corners"),
    "over/under corners":               ("Tiros de Esquina - Mas/Menos", "corners"),
    "mas menos corners":                ("Tiros de Esquina - Mas/Menos", "corners"),

    # ─────────────── ESQUINA 1ER TIEMPO — ADICIONALES ───────────────
    "total corners 1er tiempo":         ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "total esquinas 1er tiempo":        ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "1er tiempo mas/menos esquina":     ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),
    "1st half over/under corners":      ("Tiros de Esquina 1er Tiempo - Mas/Menos", "corners"),

    # ─────────────── ESQUINA 2DO TIEMPO — ADICIONALES ───────────────
    "total corners 2do tiempo":         ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "total esquinas 2do tiempo":        ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "2do tiempo mas/menos esquina":     ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),
    "2nd half over/under corners":      ("Tiros de Esquina 2do Tiempo - Mas/Menos", "corners"),

    # ─────────────── ESQUINA ASIATICO — ADICIONALES ───────────────
    "tiros de esquina asiatico mas/menos":  ("Tiros de Esquina Asiatico - Mas/Menos", "corners"),
    "asiatico esquina mas/menos":           ("Tiros de Esquina Asiatico - Mas/Menos", "corners"),

    # ──────────────────────────── TIROS AL ARCO — VARIANTES ADICIONALES ────────────────────────────
    "tiros al arco del partido":        ("Tiros al Arco - Mas/Menos", "tiros"),
    "tiros a puerta del partido":       ("Tiros al Arco - Mas/Menos", "tiros"),
    "total de tiros al arco partido":   ("Tiros al Arco - Mas/Menos", "tiros"),
    "ou tiros al arco":                 ("Tiros al Arco - Mas/Menos", "tiros"),
    "over/under tiros al arco":         ("Tiros al Arco - Mas/Menos", "tiros"),
    "mas menos tiros al arco":          ("Tiros al Arco - Mas/Menos", "tiros"),
    "shots on target total":            ("Tiros al Arco - Mas/Menos", "tiros"),
    "sot":                              ("Tiros al Arco - Mas/Menos", "tiros"),

    # ─────────────── TIROS AL ARCO 1ER TIEMPO — ADICIONALES ───────────────
    "tiros al arco 1er tiempo mas/menos":   ("Tiros al Arco 1er Tiempo - Mas/Menos", "tiros"),
    "1er tiempo tiros al arco":             ("Tiros al Arco 1er Tiempo - Mas/Menos", "tiros"),
    "shots on target 1st half":             ("Tiros al Arco 1er Tiempo - Mas/Menos", "tiros"),

    # ─────────────── TIROS AL ARCO 2DO TIEMPO — ADICIONALES ───────────────
    "tiros al arco 2do tiempo mas/menos":   ("Tiros al Arco 2do Tiempo - Mas/Menos", "tiros"),
    "2do tiempo tiros al arco":             ("Tiros al Arco 2do Tiempo - Mas/Menos", "tiros"),
    "shots on target 2nd half":             ("Tiros al Arco 2do Tiempo - Mas/Menos", "tiros"),

    # ─────────────── TIROS AL ARCO ASIATICO — ADICIONALES ───────────────
    "tiros al arco asiatico mas/menos":     ("Tiros al Arco Asiatico - Mas/Menos", "tiros"),
    "asiatico tiros al arco":               ("Tiros al Arco Asiatico - Mas/Menos", "tiros"),

    # ──────────────────────────── FALTAS — VARIANTES ADICIONALES ────────────────────────────
    "faltas del partido":               ("Faltas - Mas/Menos", "faltas"),
    "total de faltas del partido":      ("Faltas - Mas/Menos", "faltas"),
    "total fouls match":                ("Faltas - Mas/Menos", "faltas"),
    "ou faltas":                        ("Faltas - Mas/Menos", "faltas"),
    "over/under faltas":                ("Faltas - Mas/Menos", "faltas"),
    "mas menos faltas":                 ("Faltas - Mas/Menos", "faltas"),

    # ─────────────── FALTAS 1ER TIEMPO ───────────────
    "faltas 1er tiempo":                ("Faltas 1er Tiempo - Mas/Menos", "faltas"),
    "faltas primer tiempo":             ("Faltas 1er Tiempo - Mas/Menos", "faltas"),
    "1st half fouls":                   ("Faltas 1er Tiempo - Mas/Menos", "faltas"),
    "total de faltas 1er tiempo":       ("Faltas 1er Tiempo - Mas/Menos", "faltas"),

    # ─────────────── FALTAS 2DO TIEMPO ───────────────
    "faltas 2do tiempo":                ("Faltas 2do Tiempo - Mas/Menos", "faltas"),
    "faltas segundo tiempo":            ("Faltas 2do Tiempo - Mas/Menos", "faltas"),
    "2nd half fouls":                   ("Faltas 2do Tiempo - Mas/Menos", "faltas"),
    "total de faltas 2do tiempo":       ("Faltas 2do Tiempo - Mas/Menos", "faltas"),

    # ──────────────────────────── AMBOS EQUIPOS ANOTAN — ADICIONALES ────────────────────────────
    "ambos anotan si no":               ("Ambos Equipos Anotan", ""),
    "anotan ambos":                     ("Ambos Equipos Anotan", ""),
    "ambos marcan":                     ("Ambos Equipos Anotan", ""),
    "tdj":                              ("Ambos Equipos Anotan", ""),
    "both to score":                    ("Ambos Equipos Anotan", ""),
    "gol en ambos arcos de la cancha":  ("Ambos Equipos Anotan", ""),
    "gol en ambos arcos":               ("Ambos Equipos Anotan", ""),
    "ambos arcos":                      ("Ambos Equipos Anotan", ""),
    "both ends":                        ("Ambos Equipos Anotan", ""),

    # ──────────────────────────── PUNTOS — ADICIONALES ────────────────────────────
    "puntos del partido":               ("Puntos - Mas/Menos", "puntos"),
    "total de puntos del partido":      ("Puntos - Mas/Menos", "puntos"),
    "puntos totales del partido":       ("Puntos - Mas/Menos", "puntos"),
    "over/under puntos":                ("Puntos - Mas/Menos", "puntos"),
}

# Build lookup: sorted longest-first to avoid substring collisions
VARIANTES_SORTED = sorted(VARIANTES_MERCADOS.items(), key=lambda x: -len(x[0]))


def normalizar_por_variante(raw_name: str) -> tuple | None:
    """Busca raw_name en VARIANTES_MERCADOS y retorna (canonico, unidad) o None."""
    n = raw_name.lower().strip()
    n = unicodedata.normalize("NFD", n)
    n = re.sub(r"[\u0300-\u036f]", "", n)
    n = re.sub(r"\s+", " ", n).strip()
    for variante, (canonico, unidad) in VARIANTES_SORTED:
        if variante in n:
            return (canonico, unidad)
    return None
