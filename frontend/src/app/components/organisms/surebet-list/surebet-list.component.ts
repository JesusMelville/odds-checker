import { Component, OnInit, OnDestroy } from '@angular/core';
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
      <!-- Header con filtros -->
      <div class="flex justify-between items-center mb-6">
        <div>
          <h2 class="text-2xl font-black text-emerald-400 mb-1 tracking-tight">Surebets Detectados</h2>
          <p class="text-sm text-slate-400">Oportunidades de arbitraje garantizado</p>
        </div>
        <div class="space-x-2">
          <button 
            (click)="filtrarPorRoi(-20)" 
            [class]="minRoi === -20 ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'"
            class="px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all"
          >
            TODOS
          </button>
          <button 
            (click)="filtrarPorRoi(1)" 
            [class]="minRoi === 1 ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'"
            class="px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all"
          >
            ROI ≥ 1%
          </button>
          <button 
            (click)="filtrarPorRoi(2)" 
            [class]="minRoi === 2 ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'"
            class="px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all"
          >
            ROI ≥ 2%
          </button>
          <button 
            (click)="filtrarPorRoi(5)" 
            [class]="minRoi === 5 ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'"
            class="px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all"
          >
            ROI ≥ 5%
          </button>
        </div>
      </div>

      <!-- Filtro pre-live -->
      <div class="flex gap-2 mb-4">
        <button (click)="soloPreLive = true; aplicarFiltro()"
                [class]="soloPreLive ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'"
                class="px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all">
          Solo Pre-Live
        </button>
        <button (click)="soloPreLive = false; aplicarFiltro()"
                [class]="!soloPreLive ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'"
                class="px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all">
          Todos (incl. en vivo)
        </button>
      </div>

      <!-- Filtro de casas -->
      <div *ngIf="casasDisponibles.length > 0" class="mb-4">
        <div class="flex items-center gap-2 mb-2">
          <span class="text-[10px] text-slate-500 uppercase font-black tracking-widest">Filtrar Casas</span>
          <button (click)="toggleTodasCasas()"
                  class="text-[10px] text-emerald-500 hover:text-emerald-400 uppercase font-bold transition-colors">
            {{ casasExcluidas.size === 0 ? 'Ocultar Todas' : 'Mostrar Todas' }}
          </button>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button *ngFor="let casa of casasDisponibles; trackBy: trackByCasa"
                  (click)="toggleCasa(casa)"
                  [class]="isCasaActiva(casa) ? 'bg-emerald-600/20 text-emerald-400 border-emerald-500/50' : 'bg-slate-800 text-slate-500 border-slate-700/50 line-through'"
                  class="px-3 py-1 rounded-full text-[10px] font-bold uppercase border transition-all">
            {{ casa }}
          </button>
        </div>
      </div>

      <!-- Stats -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p class="text-xs text-slate-500 uppercase font-semibold tracking-wide">Total Detectados</p>
          <p class="text-3xl font-black text-emerald-400 mt-1">{{ todosLosSurebets.length }}</p>
        </div>
        <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p class="text-xs text-slate-500 uppercase font-semibold tracking-wide">Activos</p>
          <p class="text-3xl font-black text-emerald-400 mt-1">{{ surebetsFiltrados.length }}</p>
        </div>
        <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p class="text-xs text-slate-500 uppercase font-semibold tracking-wide">ROI Máximo</p>
          <p class="text-3xl font-black text-rose-500 mt-1">{{ roiMaximo }}%</p>
        </div>
        <div class="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <p class="text-xs text-slate-500 uppercase font-semibold tracking-wide">ROI Promedio</p>
          <p class="text-3xl font-black text-blue-400 mt-1">{{ roiPromedio }}%</p>
        </div>
      </div>

      <!-- Lista de Surebets -->
      <div class="space-y-4">
        <!-- Positivos (ROI >= 0) -->
        <div *ngIf="surebetsPositivos.length > 0" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <app-surebet-card
            *ngFor="let sb of surebetsPositivos; trackBy: trackByEvento"
            [surebet]="sb"
            (onBet)="onApostar($event)"
            (onClose)="onCerrarCard($event)"
          ></app-surebet-card>
        </div>

        <!-- Negativos (ROI < 0) collapsed en 2x2 -->
        <div *ngIf="surebetsNegativos.length > 0">
          <div class="grid grid-cols-2 gap-3">
            <div *ngFor="let sb of surebetsNegativos.slice(0, showNegativos ? surebetsNegativos.length : 3)"
                 (click)="onSelectNegativo(sb)"
                 class="bg-slate-900/60 border border-slate-700/50 rounded-xl p-3 cursor-pointer hover:border-slate-500/50 hover:bg-slate-800/50 transition-all group">
              <p class="text-xs text-slate-400 uppercase font-bold truncate">{{ sb.evento }}</p>
              <p class="text-base font-black text-rose-400 mt-0.5 font-mono">
                {{ sb.roi_porcentaje }}%
              </p>
              <p class="text-xs text-slate-500 truncate mt-0.5">{{ sb.casa_a }} vs {{ sb.casa_b }}</p>
            </div>
            <!-- Celda "+N" para expandir -->
            <div *ngIf="surebetsNegativos.length > 3 && !showNegativos"
                 (click)="showNegativos = true"
                 class="bg-slate-900/30 border border-dashed border-slate-700/50 rounded-xl p-3 flex items-center justify-center cursor-pointer hover:border-emerald-500/50 hover:bg-slate-800/30 transition-all group">
              <span class="text-2xl font-black text-emerald-500 group-hover:scale-110 transition-transform">+{{ surebetsNegativos.length - 3 }}</span>
            </div>
          </div>
          <button *ngIf="showNegativos" (click)="showNegativos = false"
                  class="mt-2 text-xs text-slate-500 hover:text-slate-300 uppercase font-bold transition-colors">
            &Delta; Colapsar negativos
          </button>
        </div>

        <!-- Empty state -->
        <div *ngIf="surebetsFiltrados.length === 0"
             class="bg-slate-900/40 border border-slate-700/60 rounded-2xl p-16 text-center">
          <p class="text-slate-500 font-medium uppercase text-sm tracking-widest">
            {{ todosLosSurebets.length === 0 
              ? 'Esperando surebets del scanner...' 
              : 'Sin surebets con el filtro seleccionado'
            }}
          </p>
        </div>
      </div>

      <!-- Alerta discreta para ROI alto -->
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
  roiMaximo: number = 0;
  roiPromedio: number = 0;
  alertaRoiAlto: any = null;
  soloPreLive: boolean = true;

  casasDisponibles: string[] = [];
  casasExcluidas: Set<string> = new Set();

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
      surebets.forEach(sb => {
        if (!OddsService.esEventoVirtual(sb.evento) && !OddsService.esEventoVirtual(sb.evento_key)) {
          this._agregarSurebet(sb);
        }
      });
    });

    // Escuchar alertas de ROI alto
    this.alertaSubscription = this.oddsService.surebetAlertHigh$
      .pipe(filter(a => a !== null))
      .subscribe(alert => this.mostrarAlertaRoiAlto(alert));
  }

  cargarSurebetsActivos() {
    this.http.get<any[]>(`${environment.apiUrl}/api/surebets-active?minRoi=-20.0`).subscribe(
      data => {
        // No sobrescribir si ya hay surebets locales (agregados via OddsService)
        const server = data || [];
        server.forEach(sb => {
          if (!OddsService.esEventoVirtual(sb.evento) && !OddsService.esEventoVirtual(sb.evento_key)) {
            this._agregarSurebet(sb);
          }
        });
      },
      error => console.error('Error cargando surebets:', error)
    );
  }

  private _pairKey(sb: any): string {
    return `${sb.evento_key}|${sb.mercado}|${sb.casa_a}|${sb.seleccion_a}|${sb.casa_b}|${sb.seleccion_b}`;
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
      if (this.casasExcluidas.has(s.casa_a) && this.casasExcluidas.has(s.casa_b)) return false;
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
    const casas = new Set<string>();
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
