import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { io, Socket } from 'socket.io-client';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class OddsService {
  private socket: Socket;
  // BehaviorSubject mantiene el estado de las jugadas detectadas
  private oddsSubject = new BehaviorSubject<any[]>([]); 
  public odds$ = this.oddsSubject.asObservable();

  // BehaviorSubject para surebets detectados (desde Python detector)
  private surebetsSubject = new BehaviorSubject<any[]>([]);
  public surebets$ = this.surebetsSubject.asObservable();

  // Subject para alertas de ROI alto
  private surebetAlertHighSubject = new BehaviorSubject<any>(null);
  public surebetAlertHigh$ = this.surebetAlertHighSubject.asObservable();

  // Estado de conexión
  private connectionStatusSubject = new BehaviorSubject<boolean>(false);
  public isConnected$ = this.connectionStatusSubject.asObservable();

  constructor(private http: HttpClient) {
    // Conexión al backend de Node.js con configuración robusta
    this.socket = io(environment.socketUrl, {
      transports: ['websocket'],
      withCredentials: true,
      autoConnect: true
    });

    this.socket.on('connect', () => {
      this.connectionStatusSubject.next(true);
    });

    this.socket.on('reconnect', () => {
      this.http.get<any[]>(`${environment.apiUrl}/api/odds/recent?limit=50000`).subscribe(data => {
        if (data && data.length > 0) {
          this.oddsSubject.next(this._filtrarVirtuales(data));
        }
      });
      this.http.get<any[]>(`${environment.apiUrl}/api/surebets-active?minRoi=-100`).subscribe(data => {
        if (data && data.length > 0) {
          this.surebetsSubject.next(this._filtrarVirtuales(data));
        }
      });
    });

    this.socket.on('connect_error', (err) => {
      console.error('❌ Error de conexión al socket:', err);
      this.connectionStatusSubject.next(false);
    });

    // Cargar historial completo al conectar
    this.socket.on('initial-data', (data: any[]) => {
      const filtrados = this._filtrarVirtuales(data);
      this.oddsSubject.next(filtrados.slice(-1000));
    });

    // Cargar surebets iniciales del backend al conectar
    this.socket.on('initial-surebets', (data: any[]) => {
      const filtrados = this._filtrarVirtuales(data || []);
      this.surebetsSubject.next(filtrados);
    });

    // Limpiar y recargar cuando inicia un nuevo ciclo
    this.socket.on('cycle-started', () => {
      this.cargarSurebetsActivos();
    });

    // Escuchamos las oportunidades que envía el backend
    // Solo notificamos que hay datos nuevos — el dashboard llama loadProcessed()
    this.socket.on('new-opportunity', () => {
      this.oddsSubject.next(this.oddsSubject.value);
    });

    // Batch update notification
    this.socket.on('batch-updated', () => {
      this.oddsSubject.next(this.oddsSubject.value);
    });

    // Escuchar surebets detectados
    this.socket.on('new-surebet', (data) => {
      if (!data) return;
      data.es_virtual = data.es_virtual != null ? data.es_virtual : (OddsService.esEventoVirtual(data.evento) ? 1 : 0);

      const current = this.surebetsSubject.value;
      const pk = data.pair_key || `${data.evento_key}|${data.mercado}|${data.casa_a}|${data.seleccion_a}|${data.casa_b}|${data.seleccion_b}`;
      const existe = current.find(s => {
        const sk = s.pair_key || `${s.evento_key}|${s.mercado}|${s.casa_a}|${s.seleccion_a}|${s.casa_b}|${s.seleccion_b}`;
        return sk === pk;
      });
      if (!existe) {
        this.surebetsSubject.next([data, ...current].slice(0, 5000));
      } else {
        const idx = current.indexOf(existe);
        current[idx] = data;
        this.surebetsSubject.next([...current]);
      }
    });

    this.socket.on('surebet-alert-high', (alert: any) => {
      this.surebetAlertHighSubject.next(alert);
    });

    this.socket.on('surebet-updated', (data: any) => {
      if (!data) return;
      data.es_virtual = data.es_virtual != null ? data.es_virtual : (OddsService.esEventoVirtual(data.evento) ? 1 : 0);
      const current = this.surebetsSubject.value;
      const pk = data.pair_key || `${data.evento_key}|${data.mercado}|${data.casa_a}|${data.seleccion_a}|${data.casa_b}|${data.seleccion_b}`;
      const idx = current.findIndex(s => {
        const sk = s.pair_key || `${s.evento_key}|${s.mercado}|${s.casa_a}|${s.seleccion_a}|${s.casa_b}|${s.seleccion_b}`;
        return sk === pk;
      });
      if (idx !== -1) {
        current[idx] = data;
        this.surebetsSubject.next([...current]);
      }
    });

    // Escuchar remocion de surebets cuando una cuota baja o expira
    this.socket.on('surebet-removed', (data: any) => {
      if (!data) return;
      const current = this.surebetsSubject.value;
      const filtered = current.filter(s => {
        const sk = s.pair_key || `${s.evento_key}|${s.mercado}|${s.casa_a}|${s.seleccion_a}|${s.casa_b}|${s.seleccion_b}`;
        if (data.pair_key && sk === data.pair_key) return false;
        if (data.evento && data.mercado && s.evento === data.evento && s.mercado === data.mercado) return false;
        return true;
      });
      if (filtered.length !== current.length) {
        this.surebetsSubject.next(filtered);
      }
    });

    // Escuchar expiracion periódica
    this.socket.on('surebets-expired', () => {
      const now = Date.now();
      const current = this.surebetsSubject.value;
      const filtered = current.filter(s => {
        if (!s.timestamp) return true;
        let tsStr = String(s.timestamp).trim();
        if (!tsStr.includes('T') && !tsStr.endsWith('Z')) tsStr = tsStr.replace(' ', 'T') + 'Z';
        else if (!tsStr.endsWith('Z') && !tsStr.includes('+') && !tsStr.includes('-')) tsStr = tsStr + 'Z';
        const ts = new Date(tsStr).getTime();
        if (isNaN(ts)) return true;
        const age = now - ts;
        const isLive = s.es_pre_live === 0 || s.es_pre_live === false;
        const maxAge = isLive ? 45000 : 8 * 60 * 1000;
        return age < maxAge;
      });
      if (filtered.length !== current.length) {
        this.surebetsSubject.next(filtered);
      }
    });

    this.socket.on('disconnect', () => {
      console.warn('❌ Desconectado del servidor');
      this.connectionStatusSubject.next(false);
    });
  }

  static esEventoVirtual(texto: string): boolean {
    if (!texto) return false;
    const t = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const patrones = [
      /\be[- ]?football\b/, /\be[- ]?soccer\b/, /\be[- ]?basketball\b/, /\be[- ]?tennis\b/,
      /\be[- ]?sports?\b/, /\besports?\b/, /\bsimulac/i, /\bvirtual\b/i, /\bgt sports\b/i,
      /\bfifa\b/i, /\bpes\b/i, /\bvolta\b/i, /\bcyber\b/i, /\be-league\b/i,
      /\([a-z0-9_]{3,}\)/i, // Player nickname in parentheses e.g. Juventus (Nightxx)
    ];
    return patrones.some(p => p.test(t));
  }

  private _filtrarVirtuales(lista: any[]): any[] {
    if (!lista || !lista.length) return lista;
    return lista.map(item => {
      item.es_virtual = item.es_virtual != null ? item.es_virtual : (OddsService.esEventoVirtual(item.evento) ? 1 : 0);
      return item;
    });
  }

  cargarSurebetsActivos() {
    this.http.get<any[]>(`${environment.apiUrl}/api/surebets-active?minRoi=-20.0&tipo=todos`).subscribe({
      next: (data) => {
        this.surebetsSubject.next(this._filtrarVirtuales(data || []));
      },
      error: () => {}
    });
  }

  // alertas sonoras desactivadas

  // Función para agregar surebets detectados localmente (desde crearPares)
  addLocalSurebet(surebet: any) {
    if (OddsService.esEventoVirtual(surebet.evento)) return;
    const current = this.surebetsSubject.value;
    const key = `${surebet.evento}__${surebet.mercado}__${surebet.casa_a}__${surebet.casa_b}`;
    const existeIdx = current.findIndex(s => {
      const sk = `${s.evento}__${s.mercado}__${s.casa_a}__${s.casa_b}`;
      return sk === key;
    });
    if (existeIdx !== -1) {
      const updated = [...current];
      updated[existeIdx] = surebet;
      this.surebetsSubject.next(updated);
    } else {
      this.surebetsSubject.next([surebet, ...current].slice(0, 1000));
    }
  }

  // Reemplazar toda la lista de surebets (se llama antes de cada recalculo)
  replaceSurebets(surebets: any[]) {
    this.surebetsSubject.next(this._filtrarVirtuales(surebets).slice(0, 1000));
  }

  clearOdds() {
    this.oddsSubject.next([]);
  }

  clearSurebets() {
    this.surebetsSubject.next([]);
  }
}
