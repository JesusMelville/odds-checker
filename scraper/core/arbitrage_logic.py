#arbitrage_logic_unified.py
import math
from typing import Dict, List, Tuple, Optional
from dataclasses import dataclass
from enum import Enum

class TipoMercado(Enum):
    HANDICAP_3_WAY = "HANDICAP_3_WAY"
    HANDICAP_ASATICO = "HANDICAP_ASATICO"
    TOTAL_TARJETAS = "TOTAL_TARJETAS"
    OTRO = "OTRO"

class ReglaTarjeta(Enum):
    PUNTOS = "PUNTOS"  # Amarilla=1, Roja=2
    CANTIDAD = "CANTIDAD"  # Amarilla=1, Roja=1 (física)
    AMPLIADA = "AMPLIADA"  # Amarilla=1, Doble Amarilla=2+Roja=3

@dataclass
class Seleccion:
    nombre: str
    cuota: float
    casa: str
    mercado: str
    escenarios_cubiertos: List[str]

@dataclass
class Surebet:
    selecciones: List[Seleccion]
    suma_inversas: float
    roi_porcentaje: float
    presupuesto_total: float
    stake_optimo: Dict[str, float]
    ganancia_neta: float
    riesgo_reglas: List[str]

class ArbitrageExpert:
    def __init__(self):
        self.house_rules = {
            "Betano": {"tipo": "puntos", "amarilla": 10, "roja": 25},
            "Apuesta Total": {"tipo": "cantidad", "amarilla": 1, "roja": 1},
            "OlimpoBet": {"tipo": "cantidad", "amarilla": 1, "roja": 1},
            "DoradoBet": {"tipo": "cantidad", "amarilla": 1, "roja": 1},
            "Inkabet": {"tipo": "cantidad", "amarilla": 1, "roja": 1}
        }

    def validar_riesgo_reglas(self, casa_a, casa_b, mercado) -> list:
        alertas = []
        if "tarjeta" in mercado.lower():
            reg_a = self.house_rules.get(casa_a, {}).get("tipo", "unknown")
            reg_b = self.house_rules.get(casa_b, {}).get("tipo", "unknown")
            if reg_a != reg_b and reg_a != "unknown" and reg_b != "unknown":
                alertas.append(f"⚠️ REGLAS DIFERENTES: {casa_a}({reg_a}) vs {casa_b}({reg_b})")
        return alertas

    def calcular_stakes(self, c_a, c_b, total=200):
        inv_sum = (1/c_a) + (1/c_b)
        s_a = (total * (1/c_a)) / inv_sum
        s_b = (total * (1/c_b)) / inv_sum
        return self._redondeo_humano(s_a), self._redondeo_humano(s_b)

    def _redondeo_humano(self, monto):
        if monto < 100: return float(round(monto))
        return float(5 * round(monto / 5))

    def analizar_surebet(self, cuotas: List[Tuple[str, float]], mercado: str = "OTRO") -> Optional[Surebet]:
        """
        Analiza si hay arbitraje entre las cuotas proporcionadas
        cuotas: Lista de tuplas (casa, cuota)
        """
        if len(cuotas) < 2:
            return None
        
        # Calcular suma inversa
        suma_inversa = sum(1/cuota for _, cuota in cuotas)
        
        # Verificar si hay arbitraje
        if suma_inversa >= 1.0:
            return None
        
        # Calcular ROI
        roi = ((1/suma_inversa) - 1) * 100
        
        # Crear selecciones
        selecciones = []
        for casa, cuota in cuotas:
            selecciones.append(Seleccion(
                nombre=f"Apuesta {casa}",
                cuota=cuota,
                casa=casa,
                mercado=mercado,
                escenarios_cubiertos=["win"]
            ))
        
        # Calcular stakes óptimos
        presupuesto_total = 200.0  # Presupuesto por defecto
        stakes_optimos = {}
        for i, (casa, cuota) in enumerate(cuotas):
            stake = (presupuesto_total * (1/cuota)) / suma_inversa
            stakes_optimos[casa] = self._redondeo_humano(stake)
        
        # Calcular ganancia neta
        ganancia_neta = presupuesto_total * (1/suma_inversa - 1)
        
        # Validar reglas de casas
        riesgo_reglas = []
        if len(cuotas) >= 2:
            casa_a = cuotas[0][0]
            casa_b = cuotas[1][0]
            riesgo_reglas = self.validar_riesgo_reglas(casa_a, casa_b, mercado)
        
        return Surebet(
            selecciones=selecciones,
            suma_inversas=suma_inversa,
            roi_porcentaje=roi,
            presupuesto_total=presupuesto_total,
            stake_optimo=stakes_optimos,
            ganancia_neta=ganancia_neta,
            riesgo_reglas=riesgo_reglas
        )

    def es_surebet_valido(self, surebet: Surebet, roi_minimo: float = 1.0) -> bool:
        """
        Valida si un surebet cumple los criterios mínimos
        """
        if surebet.roi_porcentaje < roi_minimo:
            return False
        
        if surebet.roi_porcentaje > 50.0:  # ROI muy alto probablemente error
            return False
        
        return True

    def formatear_surebet(self, surebet: Surebet) -> str:
        """
        Formatea un surebet para mostrarlo
        """
        resultado = f"🎯 SUREBET DETECTADO\n"
        resultado += f"   📊 ROI: {surebet.roi_porcentaje:.2f}%\n"
        resultado += f"   💰 Ganancia neta: ${surebet.ganancia_neta:.2f}\n"
        resultado += f"   📈 Suma inversa: {surebet.suma_inversas:.4f}\n\n"
        
        for casa, stake in surebet.stake_optimo.items():
            resultado += f"   💵 {casa}: ${stake:.2f}\n"
        
        if surebet.riesgo_reglas:
            resultado += f"\n   ⚠️ Alertas:\n"
            for alerta in surebet.riesgo_reglas:
                resultado += f"      {alerta}\n"
        
        return resultado

# Instancia global para compatibilidad
arbitraje_bot = ArbitrageExpert()
