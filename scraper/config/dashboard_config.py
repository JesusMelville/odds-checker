"""
Dashboard de control - Permite activar/desactivar casas desde una UI simple
"""
import json
import os

CONFIG_FILE = "casas_activas.json"

# Configuración por defecto
DEFAULT_CONFIG = {
    "Apuesta Total": True,
    "Betano": True,
    "Stake": True,
    "OlimpoBet": True,
    "DoradoBet": True,
    "RushBet": True,
    "Atlantic": True,
    "Inkabet": True
}

def cargar_config():
    """Cargar configuración de casas activas desde archivo"""
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            return DEFAULT_CONFIG.copy()
    return DEFAULT_CONFIG.copy()

def guardar_config(config):
    """Guardar configuración de casas activas"""
    with open(CONFIG_FILE, 'w', encoding='utf-8') as f:
        json.dump(config, f, indent=2, ensure_ascii=False)

def mostrar_dashboard():
    """Mostrar dashboard interactivo de casas"""
    config = cargar_config()
    
    print("\n" + "="*60)
    print("🎨 DASHBOARD DE CASAS - ACTIVAR/DESACTIVAR")
    print("="*60 + "\n")
    
    casas = list(config.keys())
    
    for i, casa in enumerate(casas, 1):
        estado = "✅ ACTIVA" if config[casa] else "⏸️  INACTIVA"
        print(f"{i}. {casa:20} {estado}")
    
    print("\n" + "-"*60)
    print("Usa los números para leer el estado de cada casa")
    print("Ejemplo: python -c \"from dashboard_config import toggle_casa; toggle_casa('Stake')\"")
    print("-"*60 + "\n")
    
    return config

def toggle_casa(nombre_casa):
    """Activar/desactivar una casa específica"""
    config = cargar_config()
    
    if nombre_casa not in config:
        print(f"❌ Casa '{nombre_casa}' no encontrada")
        return False
    
    config[nombre_casa] = not config[nombre_casa]
    guardar_config(config)
    
    estado = "✅ ACTIVADA" if config[nombre_casa] else "⏸️  DESACTIVADA"
    print(f"{nombre_casa} {estado}")
    
    return True

if __name__ == "__main__":
    mostrar_dashboard()
