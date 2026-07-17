import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class TeamMappingService {
  private teamNameCache: Map<string, string> = new Map();
  private observeDebounce: Map<string, number> = new Map();
  teamMappingsList: any[] = [];

  constructor(private http: HttpClient) {}

  cargarTeamMappings() {
    this.http.get<any[]>(`${environment.apiUrl}/api/team-mappings`).subscribe(rows => {
      this.teamNameCache.clear();
      this.teamMappingsList = rows || [];
      for (const r of this.teamMappingsList) {
        const nk = this.normalizarEvento(r.original_name);
        if (nk) {
          const existing = this.teamNameCache.get(nk);
          if (!existing || r.count > 0) this.teamNameCache.set(nk, r.original_name);
        }
      }
    });
  }

  private normalizarEvento(n: string): string {
    let s = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/\b(ud|fc|cf|cd|sc|ac|ad|fbc|ec|club|sociedad|asociacion|deportivo|athletic|atletico|sporting|real|union|universidad|nacional|independiente|sport|sao)\b/gi, '')
      .replace(/\[f\]|\[m\]/g, '').replace(/vs/gi, '').replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  }

  nombreCanonico(original: string): string | null {
    const nk = this.normalizarEvento(original);
    return nk ? this.teamNameCache.get(nk) || null : null;
  }

  observarVariante(original: string, casa: string) {
    const nk = this.normalizarEvento(original);
    if (!nk || !original || !casa) return;
    const key = `${nk}|${original}|${casa}`;
    const now = Date.now();
    const last = this.observeDebounce.get(key) || 0;
    if (now - last < 60000) return;
    this.observeDebounce.set(key, now);
    this.http.post(`${environment.apiUrl}/api/team-mappings/observe`, { normalizedKey: nk, originalName: original, casa }).subscribe();
  }
}
