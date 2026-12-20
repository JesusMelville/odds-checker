# scraper/config.py
import os
API_URL = "http://127.0.0.1:3000/api/update-odds"

# OddsAPI (Reemplazo para OlimpoBet + otros operadores)
ODDSAPI_KEY = os.environ.get("ODDSAPI_KEY", "")
ODDSAPI_BASE = "https://api.the-odds-api.com/v4"

# Configuración del Navegador
CHROME_OPTIONS = [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    # "--headless", # Descomenta para modo invisible
]

# URLs de las Casas de Apuestas (Enfoque Pre-Live)
URLS = {
    "Apuesta Total": {
        "Futbol": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/1",  # URL principal
        "Futbol Hoy": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/1/today?sortBy=time",  # Eventos de hoy ordenados por tiempo
        "Futbol Manana": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/1/tomorrow?sortBy=time",  # Eventos de manana
        "Futbol Proximos": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/1/daily",  # Proximos eventos (1152 disponibles)
        "Basquet": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/2",
        "Basquet Hoy": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/2/today",
        "Basquet Manana": "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/2/tomorrow"
    },
    "OlimpoBet": {
        "Futbol": "https://www.olimpo.bet/#sports-hub/football?tab=upcoming",  # Proximos, no live
        "Basquet": "https://www.olimpo.bet/#sports-hub/basketball?tab=upcoming"
    },
    "Betano": {
        "Futbol": "https://www.betano.pe/sport/futbol/",  # URL principal
        "Futbol Hoy": "https://www.betano.pe/sport/futbol/proximos-partidos-hoy/",  # Proximos partidos de hoy
        "Basquet": "https://www.betano.pe/sport/basquetbol/"
    },
    "Stake": {
        "Futbol": "https://stake.pe/deportes/football?tab=upcoming",
        "Basquet": "https://stake.pe/deportes/basketball?tab=upcoming"
    },
    "DoradoBet": {
        "Futbol": "https://doradobet.com/deportes/66?tab=prematch",
        "Basquet": "https://doradobet.com/deportes/67?tab=prematch"
    },
    "RushBet": {
        "Futbol": "https://www.rushbet.pe/?page=sportsbook#filter/football//upcoming",
        "Basquet": "https://www.rushbet.pe/?page=sportsbook#filter/basketball//upcoming"
    },
    "Atlantic": {
        "Futbol": "https://www.casinoatlanticcity.com/apuestas-deportivas#/sport/66?tab=prematch",
        "Basquet": "https://www.casinoatlanticcity.com/apuestas-deportivas#/sport/67?tab=prematch"
    },
    "Inkabet": {
        "Futbol": "https://inkabet.pe/pe/apuestas-deportivas/futbol",
        "Basquet": "https://inkabet.pe/pe/apuestas-deportivas/basquetbol"
    },
    "Betsson": {
        "Futbol": "https://www.betsson.pe/es/apuestas-deportivas/futbol"
    },
    "Bet365": {
        "Futbol": "https://www.bet365.pe/"
    },
    "Meridianbet": {
        "Futbol": "https://meridianbet.pe/es/apuestas/futbol"
    },
    "BetWarriors": {
        "Futbol": "https://betwarrior.pe/"
    },
    "Caliente": {
        "Futbol": "https://sports.caliente.pe/es"
    },
    "Coolbet": {
        "Futbol": "https://www.coolbet.com/es/sports/football"
    }
}