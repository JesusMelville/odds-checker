import { Component, OnInit, OnDestroy, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { OddsService } from '../../../core/services/odds.service';
import { SurebetCardComponent } from '../../molecules/surebet-card/surebet-card.component';
import { environment } from '../../../../environments/environment';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

/**
 * Componente Organism que muestra todos los surebets activos
 * Conectado a Socket.io para actualizaciones en tiempo real
 */
@Component({
  selector: 'app-surebet-list',
  standalone: true,
  imports: [CommonModule, SurebetCardComponent],
  template: `
    <div class="space-y-4">
      <!-- Header -->
      <div class="flex items-center justify-between mb-2">
        <div>
          <h2 class="text-xl font-black text-emerald-400 tracking-tight">Surebets Detectados</h2>
          <p class="text-xs text-slate-500">{{ surebetsFiltrados.length }} de {{ todosLosSurebets.length }} mostrando</p>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="text-[10px] text-slate-500 font-bold uppercase mr-1">ROI</span>
          <button *ngFor="let r of roiFilters" (click)="filtrarPorRoi(r)"
                  [class]="minRoi === r ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'"
                  class="px-2.5 py-1 rounded text-[10px] font-bold uppercase transition-all">
            {{ r === -20 ? 'Todos' : '≥' + r + '%' }}
          </button>
        </div>
      </div>

      <!-- Fila 1: Categoría y Pre-Live toggles -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex gap-1 bg-slate-900/60 p-1 rounded-xl border border-slate-700/50">
          <button (click)="tipoDeporte = 'real'; aplicarFiltro()"
                  [class]="tipoDeporte === 'real' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-400 hover:bg-slate-800'"
                  class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-all">
            ⚽ Solo Fútbol Real
          </button>
          <button (click)="tipoDeporte = 'virtual'; aplicarFiltro()"
                  [class]="tipoDeporte === 'virtual' ? 'bg-cyan-600 text-white shadow-md' : 'text-slate-400 hover:bg-slate-800'"
                  class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-all">
            🎮 Solo e-Sports
          </button>
          <button (click)="tipoDeporte = 'todos'; aplicarFiltro()"
                  [class]="tipoDeporte === 'todos' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800'"
                  class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-all">
            Todos
          </button>
        </div>

        <div class="flex gap-1 bg-slate-900/60 p-1 rounded-xl border border-slate-700/50">
          <button (click)="soloPreLive = true; aplicarFiltro()"
                  [class]="soloPreLive ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/50' : 'text-slate-500'"
                  class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-all">
            Solo Pre-Live
          </button>
          <button (click)="soloPreLive = false; aplicarFiltro()"
                  [class]="!soloPreLive ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/50' : 'text-slate-500'"
                  class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition-all">
            En Vivo + Pre
          </button>
        </div>
      </div>

      <!-- Fila 2: Filtro de casas -->
      <div *ngIf="casasDisponibles.length > 0" class="flex flex-wrap items-center gap-1.5">
        <span class="text-[9px] text-slate-600 uppercase font-black tracking-widest mr-1">Casas</span>
        <button *ngFor="let casa of casasDisponibles; trackBy: trackByCasa"
                (click)="toggleCasa(casa)"
                [class]="isCasaActiva(casa) ? 'bg-emerald-600/15 text-emerald-400 border-emerald-500/40' : 'bg-slate-800/50 text-slate-600 border-slate-700/30 line-through'"
                class="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border transition-all">
          {{ casa }}
        </button>
        <button (click)="toggleTodasCasas()"
                class="text-[9px] text-slate-500 hover:text-emerald-400 font-bold uppercase ml-1 transition-colors">
          {{ casasExcluidas.size === 0 ? 'Ocultar' : 'Mostrar' }} Todo
        </button>
      </div>

      <!-- Lista de Surebets -->
      <div class="space-y-4 mt-4">
        <!-- Positivos (ROI >= 0) -->
        <div *ngIf="surebetsPositivos.length > 0" class="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <app-surebet-card
            *ngFor="let sb of surebetsPositivos; trackBy: trackByEvento"
            [surebet]="sb"
            (onBet)="onApostar($event)"
            (onClose)="onCerrarCard($event)"
          ></app-surebet-card>
        </div>

        <!-- Negativos (ROI < 0) -->
        <div *ngIf="surebetsNegativos.length > 0">
          <div class="flex items-center gap-2 mb-2">
            <p class="text-[10px] text-slate-500 uppercase font-bold tracking-widest">Negativos</p>
            <span class="text-[9px] text-rose-400 bg-rose-500/15 px-2 py-0.5 rounded-full font-bold">{{ surebetsNegativos.length }}</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            <div *ngFor="let sb of surebetsNegativos; trackBy: trackByEvento"
                 (click)="onSelectNegativo(sb)"
                 class="bg-slate-900/60 border border-slate-700/50 rounded-lg p-2.5 cursor-pointer hover:border-rose-500/30 hover:bg-slate-800/50 transition-all">
              <p class="text-[10px] text-slate-400 uppercase font-bold truncate">{{ sb.evento }}</p>
              <p class="text-sm font-black text-rose-400 font-mono mt-0.5">{{ sb.roi_porcentaje }}%</p>
              <p class="text-[9px] text-slate-600 truncate mt-0.5">{{ sb.casa_a }} vs {{ sb.casa_b }}</p>
            </div>
          </div>
        </div>

        <!-- Empty state -->
        <div *ngIf="surebetsFiltrados.length === 0"
             class="bg-slate-900/40 border border-slate-700/60 rounded-2xl p-12 text-center">
          <div class="w-12 h-12 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-3">
            <svg class="w-6 h-6 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
          </div>
          <p class="text-slate-500 font-medium text-sm">
            {{ todosLosSurebets.length === 0
              ? 'Esperando surebets del scanner...'
              : 'Sin surebets con el filtro actual'
            }}
          </p>
        </div>
      </div>

      <!-- Alerta ROI alto -->
      <div *ngIf="alertaRoiAlto" class="fixed top-4 right-4 bg-slate-800/90 text-white rounded-xl p-4 shadow-xl border border-emerald-500/40 z-50 backdrop-blur">
        <p class="font-bold uppercase text-xs text-emerald-400 tracking-widest">Surebet Detectado</p>
        <p class="text-sm mt-1 text-slate-300">{{ alertaRoiAlto.evento }}</p>
        <p class="text-lg font-black text-emerald-400 mt-1">{{ alertaRoiAlto.roi }}% ROI</p>
      </div>
    </div>
  `,
  styles: [`:host { display: block; }`]
})
export class SurebetListComponent implements OnInit, OnDestroy {
  todosLosSurebets: any[] = [];
  surebetsFiltrados: any[] = [];
  surebetsPositivos: any[] = [];
  surebetsNegativos: any[] = [];
  showNegativos = false;
  minRoi: number = -20;
  roiFilters = [-20, 1, 2, 5];
  roiMaximo: number = 0;
  roiPromedio: number = 0;
  alertaRoiAlto: any = null;
  soloPreLive: boolean = true;
  tipoDeporte: 'real' | 'virtual' | 'todos' = 'real';

  casasDisponibles: string[] = [];
  casasExcluidas: Set<string> = new Set();
  @Input() todasLasCasas: string[] = [];

  /** Expuesto al template para parseFloat */
  parseFloat = parseFloat;

  private surebetSubscription!: Subscription;
  private alertaSubscription!: Subscription;
  private alertaTimeout: any;

  constructor(private oddsService: OddsService, private http: HttpClient) {}

  ngOnInit() {
    // Cargar surebets activos iniciales (HTTP GET)
    this.cargarSurebetsActivos();

    // Escuchar surebets en tiempo real via OddsService (Socket.io)
    this.surebetSubscription = this.oddsService.surebets$.subscribe(surebets => {
      this.todosLosSurebets = surebets || [];
      this.aplicarFiltro();
    });

    // Escuchar alertas de ROI alto
    this.alertaSubscription = this.oddsService.surebetAlertHigh$
      .pipe(filter(a => a !== null))
      .subscribe(alert => this.mostrarAlertaRoiAlto(alert));
  }

  cargarSurebetsActivos() {
    this.http.get<any[]>(`${environment.apiUrl}/api/surebets-active?minRoi=-20.0&tipo=todos`).subscribe(
      data => {
        this.todosLosSurebets = data || [];
        this.aplicarFiltro();
      },
      error => console.error('Error cargando surebets:', error)
    );
  }

  private _pairKey(sb: any): string {
    return sb.pair_key || `${sb.evento_key}|${sb.mercado}|${sb.casa_a}|${sb.seleccion_a}|${sb.casa_b}|${sb.seleccion_b}`;
  }

  private _agregarSurebet(surebet: any) {
    const pk = this._pairKey(surebet);
    const existe = this.todosLosSurebets.find(s => this._pairKey(s) === pk);

    if (!existe) {
      this.todosLosSurebets.unshift(surebet);
    } else {
      const idx = this.todosLosSurebets.indexOf(existe);
      this.todosLosSurebets[idx] = surebet;
    }

    this.aplicarFiltro();
  }

  private _actualizarSurebet(surebet: any) {
    const pk = this._pairKey(surebet);
    const idx = this.todosLosSurebets.findIndex(s => this._pairKey(s) === pk);

    if (idx !== -1) {
      this.todosLosSurebets[idx] = surebet;
      this.aplicarFiltro();
    }
  }

  filtrarPorRoi(roi: number) {
    this.minRoi = roi;
    this.aplicarFiltro();
  }

  aplicarFiltro() {
    this._actualizarCasasDisponibles();
    this.surebetsFiltrados = this.todosLosSurebets.filter(s => {
      const r = parseFloat(s.roi_porcentaje);
      if (r < this.minRoi) return false;
      if (this.soloPreLive && !s.es_pre_live) return false;
      if (this.casasExcluidas.has(s.casa_a) || this.casasExcluidas.has(s.casa_b)) return false;

      // Surebets es 100% exclusivo de 2 vías (1X2 pertenece solo a Scanner)
      if (s.casa_c || (s.mercado && /1x2/i.test(s.mercado))) return false;

      const isVirt = s.es_virtual === 1 || OddsService.esEventoVirtual(s.evento) || OddsService.esEventoVirtual(s.evento_key);
      if (this.tipoDeporte === 'real' && isVirt) return false;
      if (this.tipoDeporte === 'virtual' && !isVirt) return false;

      return true;
    });

    this.surebetsPositivos = this.surebetsFiltrados.filter(s => parseFloat(s.roi_porcentaje) >= 0);
    this.surebetsNegativos = this.surebetsFiltrados.filter(s => parseFloat(s.roi_porcentaje) < 0);

    if (this.todosLosSurebets.length > 0) {
      const rois = this.todosLosSurebets.filter(s => {
        const r = parseFloat(s.roi_porcentaje);
        return !isNaN(r);
      }).map(s => parseFloat(s.roi_porcentaje));
      if (rois.length > 0) {
        this.roiMaximo = Math.max(...rois);
        this.roiPromedio = Math.round(
          (rois.reduce((a, b) => a + b, 0) / rois.length) * 100
        ) / 100;
      }
    }
  }

  private _actualizarCasasDisponibles() {
    const casas = new Set<string>(this.todasLasCasas);
    this.todosLosSurebets.forEach(s => {
      if (s.casa_a) casas.add(s.casa_a);
      if (s.casa_b) casas.add(s.casa_b);
    });
    this.casasDisponibles = Array.from(casas).sort();
  }

  toggleCasa(casa: string) {
    if (this.casasExcluidas.has(casa)) {
      this.casasExcluidas.delete(casa);
    } else {
      this.casasExcluidas.add(casa);
    }
    this.aplicarFiltro();
  }

  isCasaActiva(casa: string): boolean {
    return !this.casasExcluidas.has(casa);
  }

  toggleTodasCasas() {
    if (this.casasExcluidas.size > 0) {
      this.casasExcluidas.clear();
    } else {
      this.casasDisponibles.forEach(c => this.casasExcluidas.add(c));
    }
    this.aplicarFiltro();
  }

  mostrarAlertaRoiAlto(alert: any) {
    this.alertaRoiAlto = alert;
    
    // Alerta sonora desactivada

    // Auto-cerrar después de 5 segundos
    clearTimeout(this.alertaTimeout);
    this.alertaTimeout = setTimeout(() => {
      this.alertaRoiAlto = null;
    }, 5000);
  }

  onApostar(event: any) {
    const { surebet, stakes, presupuesto } = event;

    // Marcar surebet como apostado en backend
    this.http.post(
      `${environment.apiUrl}/api/surebet/${surebet.id}/mark-bet`,
      {
        stake_a: stakes.stake_a.redondeado,
        stake_b: stakes.stake_b.redondeado
      }
    ).subscribe(
      result => {
        alert(`Apuesta realizada:\n${stakes.stake_a.casa}: S/ ${stakes.stake_a.redondeado}\n${stakes.stake_b.casa}: S/ ${stakes.stake_b.redondeado}\nGanancia mínima: S/ ${stakes.ganancia_minima}`);
      },
      error => console.error('Error al marcar apuesta:', error)
    );
  }

  onSelectNegativo(sb: any) {
    // Al hacer click en un negativo, expande todos
    this.showNegativos = true;
  }

  onCerrarCard(event: any) {
    // Simplemente no hacer nada, el componente usa trackBy para eficiencia
  }

  trackByEvento(index: number, item: any) {
    if (!item) return index;
    return `${item.evento_key || item.evento}|${item.mercado}|${item.casa_a}|${item.seleccion_a}|${item.casa_b}|${item.seleccion_b}|${index}`;
  }

  trackByCasa(index: number, casa: string): string { return casa; }

  ngOnDestroy() {
    if (this.surebetSubscription) this.surebetSubscription.unsubscribe();
    if (this.alertaSubscription) this.alertaSubscription.unsubscribe();
    clearTimeout(this.alertaTimeout);
  }
}
