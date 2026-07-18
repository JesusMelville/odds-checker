import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MainLayoutComponent } from '../../app/components/templates/main-layout/main-layout.component';
import { StatCardComponent } from '../../app/components/atoms/stat-card/stat-card.component';
import { ScannerSectionComponent } from '../../app/components/organisms/scanner-section/scanner-section.component';
import { PairsListSectionComponent } from '../../app/components/organisms/pairs-list-section/pairs-list-section.component';
import { SurebetListComponent } from '../../app/components/organisms/surebet-list/surebet-list.component';
import { CalculadoraSectionComponent } from '../../app/components/organisms/calculadora-section/calculadora-section.component';
import { BancaSectionComponent } from '../../app/components/organisms/banca-section/banca-section.component';
import { MercadosSectionComponent } from '../../app/components/organisms/mercados-section/mercados-section.component';
import { HouseStatusComponent } from '../../app/components/atoms/house-status/house-status.component';
import { OddsService } from '../../app/core/services/odds.service';
import { PairProcessorService } from '../../app/core/services/pair-processor.service';
import { TeamMappingService } from '../../app/core/services/team-mapping.service';
import { ManualCalculatorService } from '../../app/core/services/manual-calculator.service';
import { BancaService } from '../../app/core/services/banca.service';
import { MERCEDES_REF, DETALLE_CASAS, COLUMNAS_MERCADOS } from '../../app/core/data/market-data';
import { HOUSE_COLORS, CASAS_DISPONIBLES } from '../../app/core/data/house-config';
import { Subscription } from 'rxjs';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [CommonModule, FormsModule, MainLayoutComponent, StatCardComponent,
    ScannerSectionComponent, PairsListSectionComponent, SurebetListComponent,
    CalculadoraSectionComponent, BancaSectionComponent, MercadosSectionComponent, HouseStatusComponent],
  template: `
    <app-main-layout>
      <div header class="mb-10">
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
          <div class="bg-slate-900 p-1 rounded-xl border border-slate-800 flex flex-wrap shadow-lg">
            <button (click)="activeTab = 'overview'" [class]="activeTab === 'overview' ? 'bg-emerald-500 text-white shadow-md' : 'text-slate-400 hover:text-white'" class="px-4 sm:px-6 py-2.5 rounded-lg text-xs sm:text-sm font-black uppercase transition-all">Overview</button>
            <button (click)="activeTab = 'scanner'" [class]="activeTab === 'scanner' ? 'bg-emerald-500 text-white shadow-md' : 'text-slate-400 hover:text-white'" class="px-4 sm:px-6 py-2.5 rounded-lg text-xs sm:text-sm font-black uppercase transition-all">Scanner</button>
            <button (click)="activeTab = 'surebets'" [class]="activeTab === 'surebets' ? 'bg-emerald-500 text-white shadow-md' : 'text-slate-400 hover:text-white'" class="px-4 sm:px-6 py-2.5 rounded-lg text-xs sm:text-sm font-black uppercase transition-all">Surebets</button>
            <button (click)="activeTab = 'calculadora'" [class]="activeTab === 'calculadora' ? 'bg-emerald-500 text-white shadow-md' : 'text-slate-400 hover:text-white'" class="px-4 sm:px-6 py-2.5 rounded-lg text-xs sm:text-sm font-black uppercase transition-all">Calculadora</button>
            <button (click)="activeTab = 'banca'" [class]="activeTab === 'banca' ? 'bg-emerald-500 text-white shadow-md' : 'text-slate-400 hover:text-white'" class="px-4 sm:px-6 py-2.5 rounded-lg text-xs sm:text-sm font-black uppercase transition-all">Banca</button>
            <button (click)="activeTab = 'mercados'" [class]="activeTab === 'mercados' ? 'bg-emerald-500 text-white shadow-md' : 'text-slate-400 hover:text-white'" class="px-4 sm:px-6 py-2.5 rounded-lg text-xs sm:text-sm font-black uppercase transition-all">Mercados</button>
          </div>
          <div class="text-right">
            <p class="text-xs text-slate-500 uppercase font-bold tracking-wider">Capital Total</p>
            <p class="text-2xl md:text-3xl font-mono text-emerald-400 font-black">S/ {{ bancaService.totalCapital | number:'1.2-2' }}</p>
          </div>
        </div>

        <div *ngIf="activeTab === 'surebets'" class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <app-stat-card label="Surebets Activos" [value]="countSurebetsActivos" colorClass="text-emerald-400"></app-stat-card>
          <app-stat-card label="ROI Promedio" [value]="roiPromedioSurebets + '%'" colorClass="text-blue-400"></app-stat-card>
          <app-stat-card label="ROI Máximo" [value]="roiMaximoSurebets + '%'" colorClass="text-rose-500"></app-stat-card>
          <app-stat-card label="Estado" value="En Vivo" colorClass="text-emerald-400"></app-stat-card>
        </div>

        <div *ngIf="activeTab === 'scanner'" class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <app-stat-card label="Partidos / Mercados" [value]="allOdds.length" colorClass="text-blue-400"></app-stat-card>
          <app-stat-card label="Casas Detectadas" [value]="countCasas" colorClass="text-emerald-400"></app-stat-card>
          <app-stat-card label="Mercados Overlap" [value]="groupedMarkets.length" colorClass="text-purple-400"></app-stat-card>
          <app-stat-card label="Ciclo Actual" [value]="'#' + currentCycleId" colorClass="text-amber-400"></app-stat-card>
        </div>
      </div>

      <div content>
        <!-- LOADING BAR -->
        <div *ngIf="loadingOdds || loadingSurebets" class="mb-4">
          <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2 flex items-center gap-3">
            <div class="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin"></div>
            <span class="text-emerald-400 text-sm font-bold">{{ loadingOdds ? 'Cargando odds...' : 'Cargando surebets...' }}</span>
          </div>
        </div>

        <!-- ERROR -->
        <div *ngIf="loadingError" class="mb-4">
          <div class="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2 flex items-center justify-between">
            <span class="text-red-400 text-sm font-bold">{{ loadingError }}</span>
            <button (click)="loadHistory()" class="text-red-400 hover:text-white text-xs font-bold">Reintentar</button>
          </div>
        </div>

        <!-- OVERVIEW TAB -->
        <div *ngIf="activeTab === 'overview'" class="space-y-6">
          <!-- STATS GRID -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-5">
              <p class="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Odds Totales</p>
              <p class="text-3xl font-black text-blue-400">{{ allOdds.length }}</p>
            </div>
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-5">
              <p class="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Casas Activas</p>
              <p class="text-3xl font-black text-emerald-400">{{ countCasas }}</p>
            </div>
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-5">
              <p class="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Surebets</p>
              <p class="text-3xl font-black text-amber-400">{{ countSurebetsActivos }}</p>
            </div>
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-5">
              <p class="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Ciclo</p>
              <p class="text-3xl font-black text-purple-400">#{{ currentCycleId }}</p>
            </div>
          </div>

          <!-- ODDS POR CASA -->
          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Odds por Casa</h3>
            <div class="space-y-2">
              <div *ngFor="let casa of oddsPorCasa" class="flex items-center gap-3">
                <span class="text-xs font-bold w-28 truncate" [style.color]="houseColors[casa.nombre]">{{ casa.nombre }}</span>
                <div class="flex-1 h-4 bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all" [style.width.%]="casa.pct" [style.background-color]="houseColors[casa.nombre]"></div>
                </div>
                <span class="text-xs font-bold text-slate-400 w-16 text-right">{{ casa.count | number }}</span>
              </div>
            </div>
          </div>

          <!-- SUREBETS TOP 5 -->
          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Top Surebets Recientes</h3>
            <div *ngIf="topSurebets.length === 0" class="text-slate-600 text-sm text-center py-4">Sin surebets detectados</div>
            <div *ngFor="let sb of topSurebets" class="flex items-center justify-between bg-slate-800/50 rounded-lg px-4 py-3 mb-2">
              <div class="flex-1">
                <p class="text-white text-sm font-bold">{{ sb.evento }}</p>
                <p class="text-slate-500 text-xs">{{ sb.mercado }} | {{ sb.casa_a }} vs {{ sb.casa_b }}</p>
              </div>
              <div class="text-right">
                <span class="text-emerald-400 font-black text-sm">+{{ sb.roi_porcentaje }}%</span>
              </div>
            </div>
          </div>

          <!-- HOUSE STATUS -->
          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Estado de Casas</h3>
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              <div *ngFor="let h of houseStatuses" class="flex items-center gap-2 bg-slate-800/50 rounded-lg px-3 py-2">
                <span class="w-2 h-2 rounded-full" [style.background-color]="h.color" [class.animate-pulse]="h.active"></span>
                <span class="text-xs font-bold" [class.text-white]="h.active" [class.text-slate-600]="!h.active">{{ h.name }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- SEARCH BAR (for Scanner/Surebets) -->
        <div *ngIf="activeTab === 'scanner' || activeTab === 'surebets'" class="mb-4">
          <input [(ngModel)]="searchQuery" placeholder="Buscar por nombre de evento..."
                 class="w-full bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition text-sm" />
        </div>

        <div class="flex justify-end items-center gap-2 mb-4">
          <div class="relative">
            <button (click)="toggleCycleSelector()"
                    class="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg font-black uppercase tracking-widest transition-all border border-slate-700">
              Ciclo #{{ currentCycleId }}
            </button>
            <div *ngIf="showCycleSelector" class="absolute z-50 right-0 mt-1 w-72 bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-h-60 overflow-y-auto">
               <div *ngFor="let c of cycleHistory" (click)="selectCycle(c.id)"
                    class="px-4 py-2.5 hover:bg-emerald-500/20 cursor-pointer flex justify-between items-center border-b border-slate-700"
                    [ngStyle]="c.id === currentCycleId ? {'background-color': 'rgba(16, 185, 129, 0.1)'} : {}">
                <div>
                  <span class="text-white text-sm font-bold">#{{ c.id }}</span>
                  <span class="text-slate-500 text-xs ml-2">{{ c.started_at | date:'short' }}</span>
                </div>
                <div class="text-right">
                  <span class="text-emerald-400 text-xs font-bold">{{ c.odds_count }} odds</span>
                  <span class="text-slate-500 text-xs ml-1">{{ c.casas_count }} casas</span>
                </div>
              </div>
              <div *ngIf="cycleHistory.length === 0" class="text-slate-500 text-xs text-center py-4">Sin historial</div>
            </div>
          </div>
          <button (click)="triggerCycle()" [disabled]="cargandoCiclo"
                  class="text-[10px] bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-300 px-3 py-1.5 rounded-lg font-black uppercase tracking-widest transition-all border border-slate-700">
            {{ cargandoCiclo ? 'Actualizando...' : '⟳ Actualizar' }}
          </button>
        </div>

        <app-scanner-section *ngIf="activeTab === 'scanner'"
          [preLiveFilter]="preLiveFilter"
          [pairsPreLiveSurebets]="pairsPreLiveSurebets"
          [pairsPreLiveNormal]="pairsPreLiveNormal"
          [pairsLiveSurebets]="pairsLiveSurebets"
          [pairsLiveNormal]="pairsLiveNormal"
          [preLiveCount]="pairsPreLive.length"
          [liveCount]="pairsLive.length"
          [totalOdds]="allOdds.length"
          [casasConOdds]="casasConOdds"
          [selectedGroup]="selectedGroup"
          [selectedPair]="selectedOdd"
          [teamMappingsList]="teamMappingService.teamMappingsList"
          [houseColors]="houseColors"
          (onFilterChange)="preLiveFilter = $event; aplicarFiltros()"
          (onSelectPair)="onSelectOdd($event)"
          (onSelectSelection)="seleccionarGrupo($event.grupo)"
          (onCalculate)="calcularSelecciones()">
        </app-scanner-section>

        <div *ngIf="activeTab === 'surebets'" class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-8">
            <app-surebet-list></app-surebet-list>
            <div class="mb-8 mt-8">
              <app-pairs-list-section
                [pairs]="pairs"
                [selectedPair]="selectedOdd"
                [houseColors]="houseColors"
                (onSelectPair)="onSelectOdd($event)">
              </app-pairs-list-section>
            </div>
          </div>
          <div class="lg:col-span-4">
            <app-house-status></app-house-status>
          </div>
        </div>

        <app-calculadora-section *ngIf="activeTab === 'calculadora'"
          [calcValues]="manualCalcService.manualCalc"
          [resultado]="manualCalcService.manualCalc.resultado"
          [manualApostado]="manualCalcService.manualApostado"
          [mensajeApuesta]="manualCalcService.mensajeManualApuesta"
          [errorApuesta]="manualCalcService.errorManualApuesta"
          [casasDisponibles]="casasDisponibles"
          [houseColors]="houseColors"
          (onCalcValues)="manualCalcService.calcManual($event)"
          (onApostar)="manualCalcService.apostarManual()">
        </app-calculadora-section>

        <app-banca-section *ngIf="activeTab === 'banca'"
          [pnlStats]="bancaService.pnlStats"
          [pnlDetalle]="bancaService.pnlDetalle"
          [accounts]="bancaService.accounts"
          [totalCapital]="bancaService.totalCapital"
          [showFormCuenta]="bancaService.showFormCuenta"
          [editandoCuenta]="bancaService.editandoCuenta"
          [errorCuenta]="bancaService.errorCuenta"
          [casasDisponibles]="casasDisponibles"
          (onRefreshPnl)="bancaService.cargarPnl()"
          (onRefreshDetalle)="bancaService.cargarDetallePnl()"
          (onAddAccount)="bancaService.agregarCuenta()"
          (onEditAccount)="bancaService.editarCuenta($event)"
          (onDeleteAccount)="bancaService.eliminarCuenta($event)"
          (onSaveAccount)="bancaService.guardarCuenta()"
          (onCancelAccount)="bancaService.cancelarEditarCuenta()"
          (onMarkResult)="bancaService.marcarResultado($event.apuesta, $event.resultado)"
          (onDeleteBet)="bancaService.eliminarApuesta($event)">
        </app-banca-section>

        <app-mercados-section *ngIf="activeTab === 'mercados'"
          [mercadosRef]="MERCEDES_REF"
          [detalleCasas]="DETALLE_CASAS"
          [columnas]="COLUMNAS_MERCADOS"
          [houseColors]="houseColors">
        </app-mercados-section>
      </div>
    </app-main-layout>
  `
})
export class DashboardPageComponent implements OnInit, OnDestroy {
  activeTab: 'overview' | 'surebets' | 'scanner' | 'banca' | 'calculadora' | 'mercados' = 'overview';
  selectedOdd: any = null;
  allOdds: any[] = [];
  filteredOdds: any[] = [];
  groupedMarkets: any[] = [];
  selectedGroup: any = null;
  maxRoi = 0;
  countCasas = 0;

  countSurebetsActivos = 0;
  roiPromedioSurebets = 0;
  roiMaximoSurebets = 0;

  searchQuery = '';

  pairs: any[] = [];
  pairsPreLive: any[] = [];
  pairsPreLiveSurebets: any[] = [];
  pairsPreLiveNormal: any[] = [];
  pairsLive: any[] = [];
  pairsLiveSurebets: any[] = [];
  pairsLiveNormal: any[] = [];

  preLiveFilter: 'pre_live' | 'live' | 'all' = 'pre_live';
  cargandoCiclo = false;

  selectedCasaSelections: any = {};

  MERCEDES_REF = MERCEDES_REF;
  DETALLE_CASAS = DETALLE_CASAS;
  COLUMNAS_MERCADOS = COLUMNAS_MERCADOS;

  houseColors: Record<string, string> = HOUSE_COLORS;

  casasConOddsCache: { nombre: string; grupos: any[]; eventos: number }[] = [];

  casasDisponibles = CASAS_DISPONIBLES;

  currentCycleId: number = 0;
  cycleHistory: any[] = [];
  showCycleSelector = false;

  loadingOdds = false;
  loadingSurebets = false;
  loadingError = '';

  private oddsSubscription!: Subscription;
  private intervals: any[] = [];

  constructor(
    private oddsService: OddsService,
    private http: HttpClient,
    public pairProcessor: PairProcessorService,
    public teamMappingService: TeamMappingService,
    public manualCalcService: ManualCalculatorService,
    public bancaService: BancaService
  ) {}

  ngOnInit() {
    this.loadHistory();
    this.loadCycleInfo();
    this.bancaService.loadAccounts();
    this.teamMappingService.cargarTeamMappings();

    this.oddsSubscription = this.oddsService.odds$.subscribe(data => {
      const incoming = Array.isArray(data) ? data : [data];
      incoming.forEach(item => {
        if (!item.evento) return;
        if (OddsService.esEventoVirtual(item.evento)) return;
        const display = this.teamMappingService.nombreCanonico(item.evento) || item.evento.replace(/([A-Z])/g, (m: string) => ' ' + m).trim().replace(/VS/g, ' vs ');
        const cleanItem = { ...item, eventoDisplay: display };
        const idx = this.allOdds.findIndex(o => o.evento === cleanItem.evento && o.casa === cleanItem.casa && o.mercado === cleanItem.mercado && o.seleccion === cleanItem.seleccion);
        if (idx !== -1) this.allOdds[idx] = cleanItem;
        else this.allOdds.unshift(cleanItem);
      });
      if (this.allOdds.length > 50000) this.allOdds = this.allOdds.slice(0, 50000);
      this.aplicarFiltros();
    });

    this.cargarStatsSurebets();
    this.bancaService.cargarPnl();
    this.bancaService.cargarDetallePnl();
    this.intervals.push(setInterval(() => this.cargarStatsSurebets(), 10000));
    this.intervals.push(setInterval(() => this.bancaService.cargarPnl(), 30000));
    this.intervals.push(setInterval(() => this.bancaService.cargarDetallePnl(), 30000));
    this.intervals.push(setInterval(() => this.teamMappingService.cargarTeamMappings(), 300000));
    this.intervals.push(setInterval(() => { if (this.allOdds.length > 0) this.aplicarFiltros(); }, 30000));
  }

  aplicarFiltros() {
    const result = this.pairProcessor.processOdds(this.allOdds, (original, casa) => this.teamMappingService.observarVariante(original, casa));
    this.groupedMarkets = result.groupedMarkets;
    this.filteredOdds = result.filteredOdds;
    this.pairs = result.pairs;
    this.pairsPreLive = result.pairsPreLive;
    this.pairsPreLiveSurebets = result.pairsPreLiveSurebets;
    this.pairsPreLiveNormal = result.pairsPreLiveNormal;
    this.pairsLive = result.pairsLive;
    this.pairsLiveSurebets = result.pairsLiveSurebets;
    this.pairsLiveNormal = result.pairsLiveNormal;
    this.maxRoi = result.maxRoi;
    this.countCasas = result.countCasas;
    this.actualizarCasasConOdds();
  }

  get casasConOdds(): { nombre: string; grupos: any[]; eventos: number }[] {
    return this.casasConOddsCache;
  }

  private actualizarCasasConOdds() {
    const filtered = this.preLiveFilter === 'pre_live' ? this.allOdds.filter(o => o.es_pre_live !== false)
      : this.preLiveFilter === 'live' ? this.allOdds.filter(o => o.es_pre_live === false)
      : this.allOdds;
    const mapa = new Map<string, any[]>();
    for (const odd of filtered) {
      if (!mapa.has(odd.casa)) mapa.set(odd.casa, []);
      mapa.get(odd.casa)!.push(odd);
    }
    this.casasConOddsCache = Array.from(mapa.entries()).map(([nombre, odds]) => ({
      nombre,
      grupos: this.pairProcessor.crearGruposPorMercado(odds).slice(0, 200).map(g => ({
        evento: g.evento,
        mercado: g.mercado,
        selecciones: (Object.values(g.casas).flat() as any[]).slice(0, 10)
      })),
      eventos: new Set(odds.map(o => o.evento)).size
    }));
  }

  loadHistory() {
    this.loadingOdds = true;
    this.loadingError = '';
    this.http.get<any[]>(`${environment.apiUrl}/api/history?porCasa=5000`).subscribe({
      next: (data) => {
        const existing = new Set(this.allOdds.map(o => o.evento+'|'+o.casa+'|'+o.mercado+'|'+o.seleccion));
        (data || []).forEach(o => {
          if (OddsService.esEventoVirtual(o.evento)) return;
          const clean = this.pairProcessor.transformarOdd(o, (orig) => this.teamMappingService.nombreCanonico(orig));
          const key = clean.evento+'|'+clean.casa+'|'+clean.mercado+'|'+clean.seleccion;
          if (!existing.has(key)) { this.allOdds.push(clean); existing.add(key); }
        });
        this.aplicarFiltros();
        this.loadingOdds = false;
      },
      error: (e) => {
        this.loadingError = 'Error cargando datos del servidor';
        this.loadingOdds = false;
      }
    });
  }

  triggerCycle() {
    this.cargandoCiclo = true;
    this.http.post(`${environment.apiUrl}/api/admin/trigger-cycle`, {}).subscribe({ next: () => {}, error: () => {} });
    let polls = 0;
    const poll = setInterval(() => { this.loadHistory(); this.loadCycleInfo(); this.cargarStatsSurebets(); polls++; if (polls > 18) { clearInterval(poll); this.cargandoCiclo = false; } }, 10000);
    setTimeout(() => { clearInterval(poll); this.cargandoCiclo = false; }, 180000);
  }

  loadCycleInfo() {
    this.http.get<any>(`${environment.apiUrl}/api/cycle/current`).subscribe({
      next: (data) => {
        if (data) {
          this.currentCycleId = data.id || 0;
        }
      },
      error: () => {}
    });
  }

  toggleCycleSelector() {
    this.showCycleSelector = !this.showCycleSelector;
    if (this.showCycleSelector && this.cycleHistory.length === 0) {
      this.http.get<any[]>(`${environment.apiUrl}/api/cycle/history`).subscribe({
        next: (data) => this.cycleHistory = data || [],
        error: () => {}
      });
    }
  }

  selectCycle(cycleId: number) {
    this.showCycleSelector = false;
    this.currentCycleId = cycleId;
    this.allOdds = [];
    this.http.get<any[]>(`${environment.apiUrl}/api/history?porCasa=5000&cycle_id=${cycleId}`).subscribe(data => {
      (data || []).forEach(o => {
        if (OddsService.esEventoVirtual(o.evento)) return;
        const clean = this.pairProcessor.transformarOdd(o, (orig) => this.teamMappingService.nombreCanonico(orig));
        this.allOdds.push(clean);
      });
      this.aplicarFiltros();
    });
  }

  cargarStatsSurebets() {
    this.loadingSurebets = true;
    this.http.get<any[]>(`${environment.apiUrl}/api/surebets-active?minRoi=1.0`).subscribe({
      next: (data) => {
        const surebets = data || [];
        this.countSurebetsActivos = surebets.length;
        if (surebets.length > 0) {
          const rois = surebets.map(s => parseFloat(s.roi_porcentaje));
          this.roiMaximoSurebets = Math.max(...rois);
          this.roiPromedioSurebets = Math.round((rois.reduce((a, b) => a + b, 0) / rois.length) * 100) / 100;
        }
        this.loadingSurebets = false;
      },
      error: () => {
        this.loadingSurebets = false;
      }
    });
  }

  onSelectOdd(o: any) {
    if (o.casaA && o.casaB && o.cuotaA && o.cuotaB) {
      this.selectedOdd = { casaA: o.casaA, cuotaA: parseFloat(o.cuotaA), casaB: o.casaB, cuotaB: parseFloat(o.cuotaB), evento: o.evento, mercado: o.mercado };
    } else {
      const pares = this.allOdds.filter(odd => odd.evento === o.evento && odd.mercado === o.mercado && odd.casa !== o.casa);
      if (pares.length > 0) {
        const pareja = pares[0];
        this.selectedOdd = { casaA: o.casa, cuotaA: parseFloat(o.cuota || o.cuota1), casaB: pareja.casa, cuotaB: parseFloat(pareja.cuota || pareja.cuota2), evento: o.evento, mercado: o.mercado };
      } else { this.selectedOdd = null; }
    }
  }

  seleccionarGrupo(g: any) {
    this.selectedGroup = g;
    this.selectedOdd = null;
  }

  calcularSelecciones() {
    if (!this.selectedGroup) return;
    const selected = Object.keys(this.selectedCasaSelections).filter(k => this.selectedCasaSelections[k]).map(k => ({ casa: k, sel: this.selectedCasaSelections[k] }));
    if (selected.length < 2) return;
    this.selectedOdd = { casaA: selected[0].casa, cuotaA: selected[0].sel.cuota, casaB: selected[1].casa, cuotaB: selected[1].sel.cuota, evento: this.selectedGroup.evento, mercado: this.selectedGroup.mercado, seleccion1: selected[0].sel.seleccion, seleccion2: selected[1].sel.seleccion };
  }

  get oddsPorCasa(): { nombre: string; count: number; pct: number }[] {
    const mapa = new Map<string, number>();
    for (const o of this.allOdds) mapa.set(o.casa, (mapa.get(o.casa) || 0) + 1);
    const max = Math.max(...Array.from(mapa.values()), 1);
    return Array.from(mapa.entries())
      .map(([nombre, count]) => ({ nombre, count, pct: (count / max) * 100 }))
      .sort((a, b) => b.count - a.count);
  }

  get topSurebets(): any[] {
    return this.pairsPreLiveSurebets.slice(0, 5);
  }

  get houseStatuses(): { name: string; color: string; active: boolean }[] {
    const activeHouses = new Set(this.allOdds.map(o => o.casa));
    return Object.entries(this.houseColors).map(([name, color]) => ({
      name, color, active: activeHouses.has(name)
    }));
  }

  ngOnDestroy() {
    if (this.oddsSubscription) this.oddsSubscription.unsubscribe();
    this.intervals.forEach(clearInterval);
  }
}
