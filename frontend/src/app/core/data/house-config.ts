export interface HouseConfig {
  id: string;
  name: string;
  color: string;
  active: boolean;
}

export const HOUSES: HouseConfig[] = [
  { id: 'apuesta_total', name: 'Apuesta Total', color: '#10b981', active: true },
  { id: 'betano', name: 'Betano', color: '#f59e0b', active: true },
  { id: 'stake', name: 'Stake', color: '#6366f1', active: true },
  { id: 'olimpobet', name: 'OlimpoBet', color: '#ef4444', active: true },
  { id: 'doradobet', name: 'DoradoBet', color: '#eab308', active: true },
  { id: 'inkabet', name: 'Inkabet', color: '#06b6d4', active: true },
  { id: 'rushbet', name: 'RushBet', color: '#f97316', active: true },
  { id: 'atlantic', name: 'Atlantic', color: '#8b5cf6', active: true },
  { id: 'betsson', name: 'Betsson', color: '#ec4899', active: true },
  { id: 'meridianbet', name: 'Meridianbet', color: '#14b8a6', active: true },
  { id: 'caliente', name: 'Caliente', color: '#f43f5e', active: true },
  { id: 'tinbet', name: 'Tinbet', color: '#22d3ee', active: true },
  { id: 'bet365', name: 'Bet365', color: '#0ea5e9', active: true },
  { id: 'coolbet', name: 'Coolbet', color: '#a855f7', active: true },
  { id: 'betwarriors', name: 'BetWarriors', color: '#84cc16', active: true },
];

export const HOUSE_COLORS: Record<string, string> = Object.fromEntries(
  HOUSES.map(h => [h.name, h.color])
);

export const CASAS_DISPONIBLES = HOUSES.filter(h => h.active).map(h => h.name);
