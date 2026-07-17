import re, sys
import requests
from datetime import datetime

if sys.stdout.encoding != 'utf-8':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

try:
    from .arbitrage_logic import arbitraje_bot
except ImportError:
    import sys, os
    sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from arbitrage_logic import arbitraje_bot


class SurebetDetector:
    """
    Detector de surebets que bufferiza cuotas individuales
    (formato: {evento, casa, mercado, seleccion, cuota})
    y las cruza entre distintas casas.
    """

    DEPORTES_PERMITIDOS = {"Futbol"}

    # Mapeo de selecciones que son complementarias (2-way)
    PARES_2WAY = [
        ("1", "2"), ("OVER", "UNDER"), ("SI", "NO"),
        ("MAS", "MENOS"), ("HOME", "AWAY"),
        ("PAR", "IMPAR"),
    ]

    def __init__(self, backend_url: str = "http://127.0.0.1:3000"):
        self.buffer = {}       # {evento_key: {mercado: {casa: {selec: cuota}}}}
        self.cache = {}        # {evento_key: {"evento_original": str}}
        self.backend_url = backend_url
        self.buffer_ttl = 30 * 60
        self._reported = set()  # {(evento_key, mercado, casa_a, sel_a, casa_b, sel_b)}
        self._rechazados_equipo = 0
        self._rechazados_invalidos = 0
        self._rechazados_deporte = 0
        self._rechazados_roi_alto = 0
        self.MAX_ROI = 20.0

    def _normalizar_evento(self, evento: str) -> str:
        import unicodedata
        e = evento.lower().strip()
        e = unicodedata.normalize('NFD', e)
        e = re.sub(r'[\u0300-\u036f]', '', e)
        e = re.sub(r'\b(ud|fc|cf|cd|ac|sc|fbc|ec|club|athletic|sporting|real|union|nacional|independiente|sport|sao|united|city|de)\b', ' ', e)
        e = re.sub(r'\[f\]|\[m\]', ' ', e)
        e = re.sub(r'\bvs\b', ' ', e)
        e = re.sub(r'[^a-z0-9 ]', ' ', e)
        e = re.sub(r'\s+', ' ', e).strip()
        return "".join(sorted(e.split()))[:40]

    def _normalizar_mercado(self, mercado: str) -> str:
        import unicodedata
        e = mercado.lower().strip()
        e = unicodedata.normalize('NFD', e)
        e = re.sub(r'[\u0300-\u036f]', '', e)
        parts = re.split(r'\s*-\s*', e)
        if len(parts) == 1:
            pass  # keep e as-is
        elif len(parts) == 2:
            e = f"{parts[0].strip()} - {parts[1].strip()}"
        else:
            # 3+ segments: strip league/cup suffixes, keep type + specific
            e = f"{parts[0].strip()} - {parts[1].strip()}"
        e = re.sub(r'\b(1x2|partidos|proximos|mundial|europa|copa|campeonato|liga|champions|uefa|conmebol|conca|fifa|sub|serie)\b', ' ', e)
        e = re.sub(r'\b(espana|brasil|peru|chile|argentina|mexico|colombia|uruguay|paraguay|ecuador|bolivia|venezuela)\b', ' ', e)
        e = re.sub(r'[^a-z0-9 ]', ' ', e)
        e = re.sub(r'\s+', ' ', e).strip()
        return e[:40]

    def _limpiar_buffer(self):
        ahora = datetime.now().timestamp()
        vencidos = [k for k, v in self.buffer.items()
                    if ahora - v.get("_ts", 0) > self.buffer_ttl]
        for k in vencidos:
            del self.buffer[k]
        for ek in list(self.cache.keys()):
            if ek in vencidos:
                del self.cache[ek]

    def _es_mercado_valido(self, mercado_original: str) -> bool:
        m = mercado_original.lower().strip()
        if not m or len(m) < 5:
            return False
        if re.search(r'\b1\s*x\s*2\b', m):
            return False
        if re.search(r'\bdoble\s*oportunidad\b', m):
            return False
        if re.search(r'\b(proximos\s*partidos|partidos\s*proximos|proximos)\b', m):
            return False
        return True

    def _es_mercado_goles(self, mercado_original: str) -> bool:
        m = mercado_original.lower()
        if 'gol' not in m or 'mas/menos' not in m:
            return False
        # Exclude half-time and asian markets
        if '1er' in m or '2do' in m or '1er tiempo' in m or '2do tiempo' in m or 'asiatico' in m or 'asian' in m:
            return False
        return True

    def _es_mercado_equipo(self, mercado_original: str, data: dict) -> bool:
        """Detect team-specific markets (corners/cards/goals for a specific team).
        Returns True if any participant name appears in the market name."""
        m = mercado_original.lower()
        participantes = data.get("participantes", [])
        if len(participantes) < 2:
            return False
        import unicodedata
        for team in participantes:
            if not team or len(team) < 2:
                continue
            t_norm = unicodedata.normalize('NFD', team.lower())
            t_norm = re.sub(r'[\u0300-\u036f]', '', t_norm)
            if t_norm and t_norm in m:
                return True
        return False

    def registrar_oportunidad(self, data: dict) -> None:
        if "cuota" not in data or "seleccion" not in data:
            return
        deporte = data.get("deporte", "")
        if deporte and deporte not in self.DEPORTES_PERMITIDOS:
            self._rechazados_deporte += 1
            return
        m_orig = data.get("mercado", "")
        if not self._es_mercado_valido(m_orig):
            self._rechazados_invalidos += 1
            print(f"[filtro] Rechazado: {m_orig[:60]}")
            return

        # Filter e-sports/simulated events (gamertag in parentheses like "Napoli (djamik)")
        evento_original = data.get("evento", "")
        if re.search(r'\([a-z][a-z0-9]{2,15}\)', evento_original.lower()):
            print(f"[filtro] Rechazado e-sports: {evento_original[:60]}")
            self._rechazados_invalidos += 1
            return

        evento_key = self._normalizar_evento(evento_original)
        mercado = self._normalizar_mercado(data.get("mercado", ""))
        casa = data["casa"]
        selec = str(data["seleccion"]).strip().upper()
        cuota = float(data["cuota"])

        # Detect per-team market: extract team name from market string
        team_extracted = ""
        participantes = data.get("participantes", [])
        m_lower = m_orig.lower()
        if len(participantes) >= 2:
            import unicodedata
            for team in participantes:
                if not team or len(team) < 2:
                    continue
                t_norm = unicodedata.normalize('NFD', team.lower())
                t_norm = re.sub(r'[\u0300-\u036f]', '', t_norm)
                t_clean = re.sub(r'[^a-z0-9 ]', ' ', t_norm).strip()
                t_clean = re.sub(r'\s+', ' ', t_clean)
                if t_clean and t_clean in m_lower:
                    team_extracted = team.strip()
                    break
        if not team_extracted:
            if '(local)' in m_lower or '(visitante)' in m_lower:
                team_extracted = "Local" if '(local)' in m_lower else "Visitante"
            else:
                # Check selection name for team references in parentheses
                sel_upper = str(data.get("seleccion", "")).upper()
                if len(participantes) >= 2:
                    import unicodedata
                    for team in participantes:
                        if not team or len(team) < 2:
                            continue
                        t_norm = unicodedata.normalize('NFD', team.upper())
                        t_norm = re.sub(r'[\u0300-\u036f]', '', t_norm)
                        t_clean = re.sub(r'[^A-Z0-9 ]', ' ', t_norm).strip()
                        t_clean = re.sub(r'\s+', ' ', t_clean)
                        if t_clean and t_clean in sel_upper:
                            team_extracted = team.strip()
                            break
        if team_extracted:
            mercado = f"{mercado}___{team_extracted}"

        # Inicializar estructuras
        if evento_key not in self.buffer:
            self.buffer[evento_key] = {}
            self.cache[evento_key] = {"evento_original": data["evento"]}
        if mercado not in self.buffer[evento_key]:
            self.buffer[evento_key][mercado] = {}
        if casa not in self.buffer[evento_key][mercado]:
            self.buffer[evento_key][mercado][casa] = {"_ts": datetime.now().timestamp()}

        # Normalize mercado_original for comparison: strip league suffixes but KEEP team qualifier
        m_norm_for_compare = m_orig
        if "(" not in m_norm_for_compare:
            parts_m = re.split(r'\s*-\s*', m_norm_for_compare)
            if len(parts_m) >= 3:
                m_norm_for_compare = parts_m[0] + ' - ' + parts_m[1]

        es_pre_live = data.get("es_pre_live", True)
        # Guardar cuota con mercado_original
        self.buffer[evento_key][mercado][casa][selec] = {
            "cuota": cuota,
            "mercado_original": m_orig,
            "mercado_cmp": m_norm_for_compare,
            "es_pre_live": es_pre_live,
            "team": team_extracted
        }
        self.buffer[evento_key][mercado][casa]["_ts"] = datetime.now().timestamp()

        # Detectar surebets con todas las casas disponibles para este mercado
        self._detectar_surebets(evento_key, mercado)

    def _detectar_surebets(self, evento_key: str, mercado: str):
        casas = self.buffer[evento_key][mercado]
        nombres_casas = [c for c in casas if c != "_ts"]

        if len(nombres_casas) < 2:
            return

        deporte = "Futbol"
        evento_original = self.cache[evento_key]["evento_original"]

        # Reunir todas las selecciones disponibles
        todas = {}  # {casa: {selec: {"cuota": float, "mercado_original": str}}}
        for c in nombres_casas:
            todas[c] = {s: v for s, v in casas[c].items() if s != "_ts"}

        # Determinar mercado(s) original(es) presentes en este grupo
        mercados_originales = set()
        for c_data in todas.values():
            for sel_data in c_data.values():
                mercados_originales.add(sel_data["mercado_original"])

        if len(mercados_originales) < 1:
            return

        # Intentar 2-way: combinar pares de casas con selecciones complementarias
        self._check_2way(evento_key, mercado, evento_original, todas)

        # Check if ANY pair across casas is complementary (2-way market like over/under)
        es_2way = False
        all_sels = list(todas.values())
        for i in range(len(all_sels)):
            for j in range(i + 1, len(all_sels)):
                for sa in all_sels[i]:
                    for sb in all_sels[j]:
                        if self._son_complementarias(sa, sb):
                            es_2way = True
                            break
                    if es_2way: break
                if es_2way: break
            if es_2way: break

        if not es_2way:
            # Only run 3-way logic for genuine 1X2 markets (no complementary 2-way pairs)
            self._check_3way(evento_key, mercado, evento_original, todas)

    def _check_2way(self, evento_key, mercado, evento_original, todas):
        nombres = list(todas.keys())
        # Group each casa's selections by line number
        def _agrupar_por_linea(sels: dict) -> dict:
            grupos = {}
            for sel, data in sels.items():
                linea = self._extraer_linea(sel)
                key = linea or '_'
                grupos.setdefault(key, []).append((sel, data))
            return grupos

        for i, ca in enumerate(nombres):
            for cb in nombres[i + 1:]:
                grp_a = _agrupar_por_linea(todas[ca])
                grp_b = _agrupar_por_linea(todas[cb])
                lineas_comunes = set(grp_a.keys()) & set(grp_b.keys())
                for linea in lineas_comunes:
                    if not self._es_linea_valida(linea):
                        continue
                    for sel_a, data_a in grp_a[linea]:
                        for sel_b, data_b in grp_b[linea]:
                            # Must be from the SAME original market
                            mca = data_a.get("mercado_cmp", data_a["mercado_original"])
                            mcb = data_b.get("mercado_cmp", data_b["mercado_original"])
                            if mca != mcb:
                                continue
                            # Only pair odds with same live/pre-live status
                            if data_a.get("es_pre_live", True) != data_b.get("es_pre_live", True):
                                continue
                            # Only pair odds for the same team (both empty = non-team market)
                            if data_a.get("team", "") != data_b.get("team", ""):
                                continue
                            cuo_a = data_a["cuota"]
                            cuo_b = data_b["cuota"]
                            if not self._son_complementarias(sel_a, sel_b):
                                continue
                            # Reject suspicious odds: if one is >> the other, likely a data error
                            if min(cuo_a, cuo_b) > 0:
                                ratio = max(cuo_a, cuo_b) / min(cuo_a, cuo_b)
                                if ratio > 5.0:
                                    continue
                            inv = (1 / cuo_a) + (1 / cuo_b)
                            if inv < 1.0:
                                self._reportar_surebet(
                                    evento_original, mercado,
                                    ca, cuo_a, sel_a,
                                    cb, cuo_b, sel_b, inv,
                                    data_a.get("es_pre_live", True)
                                )

    def _check_3way(self, evento_key, mercado, evento_original, todas):
        """Para mercados 1X2: busca cobertura completa entre 3 casas.
        Assumes caller already verified this is NOT a 2-way market."""
        nombres = list(todas.keys())

        # Group each casa's selections by line number
        def _agrupar_por_linea(sels: dict) -> dict:
            grupos = {}
            for sel, data in sels.items():
                linea = self._extraer_linea(sel)
                key = linea or '_'
                grupos.setdefault(key, []).append((sel, data))
            return grupos

        for i, ca in enumerate(nombres):
            for cb in nombres[i + 1:]:
                grp_a = _agrupar_por_linea(todas[ca])
                grp_b = _agrupar_por_linea(todas[cb])
                lineas_comunes = set(grp_a.keys()) & set(grp_b.keys())
                for linea in lineas_comunes:
                    if not self._es_linea_valida(linea):
                        continue
                    if linea == '_':
                        continue  # 3-way is only for numeric lines (handicap spread)
                    items_a = grp_a[linea]
                    items_b = grp_b[linea]
                    for sel_a, data_a in items_a:
                        for sel_b, data_b in items_b:
                            mca = data_a.get("mercado_cmp", data_a["mercado_original"])
                            mcb = data_b.get("mercado_cmp", data_b["mercado_original"])
                            if mca != mcb:
                                continue
                            # Only pair odds with same live/pre-live status
                            if data_a.get("es_pre_live", True) != data_b.get("es_pre_live", True):
                                continue
                            # Only pair odds for the same team
                            if data_a.get("team", "") != data_b.get("team", ""):
                                continue
                            va = data_a["cuota"]
                            vb = data_b["cuota"]
                            # Skip identical selections from different casas
                            if self._normalizar_seleccion(sel_a) == self._normalizar_seleccion(sel_b):
                                continue
                            # Find a third selection from any other casa on same line
                            for cc in nombres:
                                if cc == ca or cc == cb:
                                    continue
                                grp_c = _agrupar_por_linea(todas[cc])
                                if linea not in grp_c:
                                    continue
                                for sc, data_c in grp_c[linea]:
                                    mcc = data_c.get("mercado_cmp", data_c["mercado_original"])
                                    if mcc != mca:
                                        continue
                                    if data_c.get("es_pre_live", True) != data_a.get("es_pre_live", True):
                                        continue
                                    if data_c.get("team", "") != data_a.get("team", ""):
                                        continue
                                    vc = data_c["cuota"]
                                    inv3 = (1 / va) + (1 / vb) + (1 / vc)
                                    if inv3 < 1.0:
                                        pares = [
                                            (ca, va, sel_a, cb, vb, sel_b, (1 / va) + (1 / vb)),
                                            (ca, va, sel_a, cc, vc, sc, (1 / va) + (1 / vc)),
                                            (cb, vb, sel_b, cc, vc, sc, (1 / vb) + (1 / vc)),
                                        ]
                                        mejor = min(pares, key=lambda x: x[6])
                                        if mejor[6] < 1.0:
                                            self._reportar_surebet(
                                                evento_original, mercado,
                                                mejor[0], mejor[1], mejor[2],
                                                mejor[3], mejor[4], mejor[5], mejor[6],
                                                data_a.get("es_pre_live", True)
                                            )

    def _extraer_linea(self, s: str) -> str | None:
        m = re.search(r'(\d+(?:\.\d+)?)', s)
        return m.group(1) if m else None

    def _es_linea_valida(self, linea: str | None) -> bool:
        """Accept any decimal line (2.5, 2.75, 3.0, 9.5, etc.)"""
        if not linea:
            return True  # no numeric line (SI/NO, HOME/AWAY)
        return '.' in linea

    def _normalizar_seleccion(self, s: str) -> str:
        import unicodedata
        s = s.upper().strip()
        s = unicodedata.normalize('NFD', s)
        s = re.sub(r'[\u0300-\u036f]', '', s)
        return s

    def _son_complementarias(self, a: str, b: str) -> bool:
        a_norm = self._normalizar_seleccion(a)
        b_norm = self._normalizar_seleccion(b)
        if a_norm == b_norm:
            return False
        for p1, p2 in self.PARES_2WAY:
            if (p1 in a_norm and p2 in b_norm) or (p2 in a_norm and p1 in b_norm):
                if p1 in ("1", "2"):
                    import re as _re
                    pat1 = _re.compile(r'\b' + _re.escape(p1) + r'\b')
                    pat2 = _re.compile(r'\b' + _re.escape(p2) + r'\b')
                    if not (pat1.search(a_norm) and pat2.search(b_norm)) and not (pat2.search(a_norm) and pat1.search(b_norm)):
                        continue
                return True
        return False

    def _reportar_surebet(self, evento, mercado, casa_a, cuo_a, sel_a,
                          casa_b, cuo_b, sel_b, suma_inv, es_pre_live=True):
        # Normalize: always sort casa order to deduplicate A vs B = B vs A
        nca, nsa, ncb, nsb = casa_a, self._normalizar_seleccion(sel_a), casa_b, self._normalizar_seleccion(sel_b)
        if nca > ncb:
            nca, nsa, ncb, nsb = ncb, nsb, nca, nsa
        sig = (self._normalizar_evento(evento), mercado, nca, nsa, ncb, nsb)
        if sig in self._reported:
            return
        self._reported.add(sig)
        roi = round((1 / suma_inv - 1) * 100, 2)
        if roi > self.MAX_ROI:
            self._rechazados_roi_alto += 1
            return
        alertas = arbitraje_bot.validar_riesgo_reglas(casa_a, casa_b, mercado)
        surebet = {
            "evento": evento,
            "evento_key": self._normalizar_evento(evento),
            "mercado": mercado,
            "casa_a": casa_a, "cuota_a": cuo_a, "seleccion_a": sel_a,
            "casa_b": casa_b, "cuota_b": cuo_b, "seleccion_b": sel_b,
            "suma_inversas": round(suma_inv, 4),
            "roi_porcentaje": roi,
            "es_pre_live": es_pre_live,
            "alertas": alertas,
            "timestamp": datetime.now().isoformat(),
        }
        print(f"\n🎯 SUREBET: {evento[:40]} | {casa_a} @{cuo_a} ({sel_a[:30]}) vs {casa_b} @{cuo_b} ({sel_b[:30]}) | mkt:{mercado[:30]} | ROI: {roi}%")
        try:
            requests.post(f"{self.backend_url}/api/surebet-detected",
                          json=surebet, timeout=2)
        except Exception as e:
            print(f"   ❌ Error enviando surebet: {e}")


    def mostrar_estadisticas(self) -> str:
        """Returns a stats string about rejected odds for monitoring."""
        return (f"[stats] rechazados: {self._rechazados_invalidos} invalidos, "
                f"{self._rechazados_equipo} equipo, "
                f"{self._rechazados_deporte} deporte, "
                f"{self._rechazados_roi_alto} ROI>MAX")

detector_surebet = SurebetDetector()
