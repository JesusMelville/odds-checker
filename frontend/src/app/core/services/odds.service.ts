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

    // Escuchamos las oportunidades que envía el backend
    this.socket.on('new-opportunity', (data) => {
      if (OddsService.esEventoVirtual(data.evento)) return;

      const currentOdds = this.oddsSubject.value;

      // EVITAR DUPLICADOS: Si mismo evento+casa+mercado+seleccion, actualizar
      const index = currentOdds.findIndex(o => o.evento === data.evento && o.casa === data.casa && o.mercado === data.mercado && o.seleccion === data.seleccion);
      
      let updatedOdds;
      if (index !== -1) {
        updatedOdds = [...currentOdds];
        updatedOdds[index] = data;
      } else {
        updatedOdds = [data, ...currentOdds].slice(0, 50000);
      }

      this.oddsSubject.next(updatedOdds);
    });

    // Escuchar surebets detectados por el detector Python
    this.socket.on('new-surebet', (data) => {
      if (OddsService.esEventoVirtual(data.evento) || OddsService.esEventoVirtual(data.evento_key)) return;

      const current = this.surebetsSubject.value;
      const pk = `${data.evento_key}|${data.mercado}|${data.casa_a}|${data.seleccion_a}|${data.casa_b}|${data.seleccion_b}`;
      const existe = current.find(s => {
        const sk = `${s.evento_key}|${s.mercado}|${s.casa_a}|${s.seleccion_a}|${s.casa_b}|${s.seleccion_b}`;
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
      if (OddsService.esEventoVirtual(data.evento) || OddsService.esEventoVirtual(data.evento_key)) return;
      const current = this.surebetsSubject.value;
      const pk = `${data.evento_key}|${data.mercado}|${data.casa_a}|${data.seleccion_a}|${data.casa_b}|${data.seleccion_b}`;
      const idx = current.findIndex(s => {
        const sk = `${s.evento_key}|${s.mercado}|${s.casa_a}|${s.seleccion_a}|${s.casa_b}|${s.seleccion_b}`;
        return sk === pk;
      });
      if (idx !== -1) {
        current[idx] = data;
        this.surebetsSubject.next([...current]);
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
      /\be[- ]?sports?\b/, /\besports?\b/, /\bsimulac/i, /\bvirtual/i,
      /\bfifa\b.*\b(?:cup|league|championship|battle|match|game)\b/,
      /\bpes\b.*\b(?:cup|league|championship|battle|match|game)\b/,
    ];
    return patrones.some(p => p.test(t));
  }

  private _filtrarVirtuales(lista: any[]): any[] {
    if (!lista || !lista.length) return lista;
    return lista.filter(item => {
      if (item.evento && OddsService.esEventoVirtual(item.evento)) return false;
      if (item.evento_key && OddsService.esEventoVirtual(item.evento_key)) return false;
      return true;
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
