export interface Odd {
  evento: string;
  casa: string;
  mercado: string;
  seleccion: string;
  cuota: number;
  tipo_mercado: string;
  liga: string;
  deporte: string;
  es_pre_live: boolean;
  fecha?: string;
  eventoDisplay?: string;
  cycle_id?: number;
}

export interface Surebet {
  id: number;
  pair_key: string;
  evento: string;
  evento_key: string;
  mercado: string;
  casa_a: string;
  cuota_a: number;
  seleccion_a: string;
  casa_b: string;
  cuota_b: number;
  seleccion_b: string;
  suma_inversas: number;
  roi_porcentaje: number;
  stake_a: number;
  stake_b: number;
  alertas: string;
  estado: string;
  es_pre_live: boolean;
  apostado_en?: string;
  resultado?: string;
  ganancia?: number;
  timestamp: string;
  cycle_id?: number;
}

export interface Pair {
  evento: string;
  mercado: string;
  liga?: string;
  deporte?: string;
  es_pre_live: boolean;
  casaA: string;
  cuotaA: number;
  seleccionA: string;
  casaB: string;
  cuotaB: number;
  seleccionB: string;
  roi?: number;
}

export interface Account {
  id: number;
  casa: string;
  usuario: string;
  correo: string;
  saldo: number;
  fecha_registro?: string;
}

export interface PnlStats {
  total_apostadas: number;
  ganadas: number;
  perdidas: number;
  canceladas: number;
  ganancia_neta: number;
  roi_porcentaje: number;
  total_invertido: number;
  pendientes: number;
}

export interface Cycle {
  id: number;
  started_at: string;
  finished_at?: string;
  total_odds: number;
  total_casas: number;
  duracion_seg?: number;
  notas?: string;
  odds_count?: number;
  casas_count?: number;
  surebets_count?: number;
}

export interface Prediction {
  resultado: {
    prob_victoria_local: number;
    prob_empate: number;
    prob_victoria_visitante: number;
  };
  top_marcadores: { score: string; prob: number }[];
  goles: Record<string, number>;
  corners: Record<string, number>;
  tarjetas: Record<string, number>;
  faltas: Record<string, number>;
  fueras_juego: Record<string, number>;
  remates: Record<string, number>;
  remates_a_puerta: Record<string, number>;
  jugadores_local: any[];
  jugadores_visitante: any[];
  combinada_recomendada: any[];
}

export interface ApiStats {
  total: number;
  cached: number;
  fresh: number;
  errors: number;
  byEndpoint?: Record<string, number>;
}
