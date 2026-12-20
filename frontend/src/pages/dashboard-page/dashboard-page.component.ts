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
import { RatingCalculatorComponent } from '../../app/components/molecules/rating-calculator/rating-calculator.component';
import { DutcherCalculatorComponent, DutcherItem } from '../../app/components/molecules/dutcher-calculator/dutcher-calculator.component';
import { BancaSectionComponent } from '../../app/components/organisms/banca-section/banca-section.component';
import { MercadosSectionComponent } from '../../app/components/organisms/mercados-section/mercados-section.component';
import { HouseStatusComponent } from '../../app/components/atoms/house-status/house-status.component';
import { OddsService } from '../../app/core/services/odds.service';
import { TeamMappingService } from '../../app/core/services/team-mapping.service';
import { ManualCalculatorService } from '../../app/core/services/manual-calculator.service';
import { BancaService } from '../../app/core/services/banca.service';
import { MERCEDES_REF, DETALLE_CASAS, COLUMNAS_MERCADOS } from '../../app/core/data/market-data';
import { HOUSE_COLORS, CASAS_DISPONIBLES } from '../../app/core/data/house-config';
import { Subscription, Subject, of } from 'rxjs';
import { debounceTime, switchMap, catchError } from 'rxjs/operators';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [CommonModule, FormsModule, MainLayoutComponent, StatCardComponent,
    ScannerSectionComponent, PairsListSectionComponent, SurebetListComponent,
    CalculadoraSectionComponent, RatingCalculatorComponent, DutcherCalculatorComponent, BancaSectionComponent, MercadosSectionComponent, HouseStatusComponent],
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
          <app-stat-card label="ROI Maximo" [value]="roiMaximoSurebets + '%'" colorClass="text-rose-500"></app-stat-card>
          <app-stat-card label="Estado" value="En Vivo" colorClass="text-emerald-400"></app-stat-card>
        </div>

        <div *ngIf="activeTab === 'scanner'" class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <app-stat-card label="Partidos / Mercados" [value]="totalOdds" colorClass="text-blue-400"></app-stat-card>
          <app-stat-card label="Casas Detectadas" [value]="countCasas" colorClass="text-emerald-400"></app-stat-card>
          <app-stat-card label="Mercados Overlap" [value]="totalGroupedMarkets" colorClass="text-purple-400"></app-stat-card>
          <div class="bg-slate-900/80 border border-slate-700 rounded-xl p-3 flex items-center justify-between">
            <div class="relative">
              <button (click)="toggleCycleSelector()"
                      class="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg font-black uppercase tracking-widest transition-all border border-slate-700">
                Ciclo #{{ currentCycleId }}
              </button>
              <div *ngIf="showCycleSelector" class="absolute z-50 right-0 mt-1 w-72 bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                <div *ngFor="let c of cycleHistory; trackBy: trackByIndex" (click)="selectCycle(c.id)"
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
                    class="text-[10px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-3 py-1.5 rounded-lg font-black uppercase tracking-widest transition-all">
              {{ cargandoCiclo ? 'Actualizando...' : 'Actualizar' }}
            </button>
          </div>
        </div>
      </div>

      <div content>
        <div *ngIf="processing" class="mb-4">
          <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2 flex items-center gap-3">
            <div class="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin"></div>
            <span class="text-emerald-400 text-sm font-bold">{{ loadingMessage }}</span>
          </div>
        </div>

        <div *ngIf="loadingError" class="mb-4">
          <div class="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2 flex items-center justify-between">
            <span class="text-red-400 text-sm font-bold">{{ loadingError }}</span>
            <button (click)="loadProcessed()" class="text-red-400 hover:text-white text-xs font-bold">Reintentar</button>
          </div>
        </div>

        <!-- OVERVIEW TAB -->
        <div *ngIf="activeTab === 'overview'" class="space-y-6">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-5">
              <p class="text-xs text-slate-500 uppercase font-bold tracking-wider mb-1">Odds Totales</p>
              <p class="text-3xl font-black text-blue-400">{{ totalOdds }}</p>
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

          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Odds por Casa</h3>
            <div class="space-y-2">
              <div *ngFor="let casa of oddsPorCasa; trackBy: trackByNombre" class="flex items-center gap-3">
                <span class="text-xs font-bold w-28 truncate" [style.color]="houseColors[casa.nombre]">{{ casa.nombre }}</span>
                <div class="flex-1 h-4 bg-slate-800 rounded-full overflow-hidden">
                  <div class="h-full rounded-full transition-all" [style.width.%]="casa.pct" [style.background-color]="houseColors[casa.nombre]"></div>
                </div>
                <span class="text-xs font-bold text-slate-400 w-16 text-right">{{ casa.count | number }}</span>
              </div>
            </div>
          </div>

          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Top Surebets Recientes</h3>
            <div *ngIf="topSurebets.length === 0" class="text-slate-600 text-sm text-center py-4">Sin surebets detectados</div>
            <div *ngFor="let sb of topSurebets; trackBy: trackByEvento" class="flex items-center justify-between bg-slate-800/50 rounded-lg px-4 py-3 mb-2">
              <div class="flex-1">
                <p class="text-white text-sm font-bold">{{ sb.evento }}</p>
                <p class="text-slate-500 text-xs">{{ sb.mercado }} | {{ sb.casaA }} vs {{ sb.casaB }}</p>
              </div>
              <div class="text-right">
                <span class="text-emerald-400 font-black text-sm">+{{ sb.roi }}%</span>
              </div>
            </div>
          </div>

          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Estado de Casas</h3>
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              <div *ngFor="let h of houseStatuses; trackBy: trackByNombre" class="flex items-center gap-2 bg-slate-800/50 rounded-lg px-3 py-2">
                <span class="w-2 h-2 rounded-full" [style.background-color]="h.color" [class.animate-pulse]="h.active"></span>
                <span class="text-xs font-bold" [class.text-white]="h.active" [class.text-slate-600]="!h.active">{{ h.name }}</span>
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="activeTab === 'scanner' || activeTab === 'surebets'" class="mb-4">
          <div class="relative">
            <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
            <input [(ngModel)]="searchQuery"
                   [placeholder]="activeTab === 'scanner' ? 'Buscar partido o mercado...' : 'Buscar surebet por evento...'"
                   class="w-full bg-slate-800 border border-slate-600 rounded-lg pl-10 pr-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition text-sm" />
          </div>
        </div>

        <!-- TRIOS 1X2 (arriba del scanner) -->
        <div *ngIf="activeTab === 'scanner' && trios1X2.length > 0" class="mb-6">
          <div class="flex items-center justify-between mb-3">
            <div class="flex items-center gap-3">
              <h3 class="text-sm font-black text-emerald-400 uppercase tracking-wider">Trios 1X2</h3>
              <span class="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">{{ trios1X2.length }} eventos</span>
            </div>
            <button *ngIf="trios1X2.length > triosShowCount" (click)="triosShowCount = triosShowCount + 20"
                    class="text-[10px] text-emerald-500 hover:text-emerald-400 font-bold uppercase transition-colors">
              Ver más ({{ trios1X2.length - triosShowCount }} restantes)
            </button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div *ngFor="let trio of trios1X2 | slice:0:triosShowCount; trackBy: trackByTrio"
                 class="bg-slate-900/60 border rounded-xl p-4 transition-all"
                 [class]="trioEditando === trio.evento ? 'border-amber-500/50' : 'border-slate-700/50 hover:border-emerald-500/30'">
              <div class="flex items-center justify-between mb-3">
                <div class="flex-1 min-w-0">
                  <p class="text-white text-sm font-bold truncate">{{ trio.evento }}</p>
                  <p class="text-[10px] text-slate-500">{{ trio.liga }} · {{ trio.totalCasas }} casas</p>
                  <span *ngIf="trioCorregido(trio)" class="inline-block mt-1 px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    Corregido
                  </span>
                </div>
                <div *ngIf="trio.bestCrossHouse" class="ml-3 flex-shrink-0">
                  <span class="text-xs font-black font-mono" [class.text-emerald-400]="trioRoi(trio) >= 0" [class.text-rose-400]="trioRoi(trio) < 0">
                    {{ trioRoi(trio) >= 0 ? '+' : '' }}{{ trioRoi(trio) }}%
                  </span>
                </div>
              </div>

              <!-- Trio display: normal -->
              <div *ngIf="trioEditando !== trio.evento" class="grid grid-cols-3 gap-2">
                <div class="bg-slate-800/60 rounded-lg p-2 border border-slate-700/30 text-center">
                  <p class="text-[9px] text-emerald-500 uppercase font-bold mb-0.5">Local</p>
                  <p class="text-white text-[10px] font-bold truncate" *ngIf="trio.bestCrossHouse">{{ trio.bestCrossHouse.local.casa }}</p>
                  <p class="text-emerald-400 text-base font-black font-mono" *ngIf="trio.bestCrossHouse">{{ trio.bestCrossHouse.local.cuota }}</p>
                </div>
                <div class="bg-slate-800/60 rounded-lg p-2 border border-slate-700/30 text-center">
                  <p class="text-[9px] text-amber-500 uppercase font-bold mb-0.5">Empate</p>
                  <p class="text-white text-[10px] font-bold truncate" *ngIf="trio.bestCrossHouse">{{ trio.bestCrossHouse.empate.casa }}</p>
                  <p class="text-amber-400 text-base font-black font-mono" *ngIf="trio.bestCrossHouse">{{ trio.bestCrossHouse.empate.cuota }}</p>
                </div>
                <div class="bg-slate-800/60 rounded-lg p-2 border border-slate-700/30 text-center">
                  <p class="text-[9px] text-blue-500 uppercase font-bold mb-0.5">Visitante</p>
                  <p class="text-white text-[10px] font-bold truncate" *ngIf="trio.bestCrossHouse">{{ trio.bestCrossHouse.visitante.casa }}</p>
                  <p class="text-blue-400 text-base font-black font-mono" *ngIf="trio.bestCrossHouse">{{ trio.bestCrossHouse.visitante.cuota }}</p>
                </div>
              </div>

              <!-- Trio edit mode -->
              <div *ngIf="trioEditando === trio.evento" class="grid grid-cols-3 gap-2 mb-3">
                <div class="bg-slate-800/60 rounded-lg p-2 border border-amber-500/40 text-center">
                  <p class="text-[9px] text-emerald-500 uppercase font-bold mb-0.5">Local</p>
                  <input type="number" step="0.01" [(ngModel)]="trioEditLocal"
                         class="w-full bg-slate-950 border border-emerald-500/40 rounded p-1 text-emerald-400 text-sm font-black font-mono text-center focus:outline-none focus:border-emerald-400" />
                </div>
                <div class="bg-slate-800/60 rounded-lg p-2 border border-amber-500/40 text-center">
                  <p class="text-[9px] text-amber-500 uppercase font-bold mb-0.5">Empate</p>
                  <input type="number" step="0.01" [(ngModel)]="trioEditEmpate"
                         class="w-full bg-slate-950 border border-amber-500/40 rounded p-1 text-amber-400 text-sm font-black font-mono text-center focus:outline-none focus:border-amber-400" />
                </div>
                <div class="bg-slate-800/60 rounded-lg p-2 border border-amber-500/40 text-center">
                  <p class="text-[9px] text-blue-500 uppercase font-bold mb-0.5">Visitante</p>
                  <input type="number" step="0.01" [(ngModel)]="trioEditVisitante"
                         class="w-full bg-slate-950 border border-blue-500/40 rounded p-1 text-blue-400 text-sm font-black font-mono text-center focus:outline-none focus:border-blue-400" />
                </div>
              </div>
              <div *ngIf="trioEditando === trio.evento" class="text-[10px] text-slate-400 mb-2 text-center">
                ROI con corrección: <span class="font-bold" [class]="trioEditROI() >= 0 ? 'text-emerald-400' : 'text-red-400'">{{ trioEditROI() }}%</span>
              </div>
              <div *ngIf="trioEditando === trio.evento" class="grid grid-cols-2 gap-2 mb-2">
                <button (click)="guardarTrioCorreccion(trio)" class="bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold py-1.5 rounded-lg uppercase transition-all">
                  Guardar
                </button>
                <button (click)="trioEditando = null" class="bg-slate-700 hover:bg-slate-600 text-slate-300 text-[10px] font-bold py-1.5 rounded-lg uppercase transition-all">
                  Cancelar
                </button>
              </div>

              <div class="flex items-center justify-between mt-2 pt-2 border-t border-slate-700/30">
                <p class="text-[9px] text-slate-500">Suma: {{ trioSuma(trio) }}</p>
                <div class="flex gap-1">
                  <button (click)="iniciarTrioEdicion(trio, $event)" class="text-[9px] bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 px-2 py-1 rounded font-bold uppercase transition-all">
                    Corregir
                  </button>
                  <button (click)="calcularTrio(trio)" class="text-[9px] bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded font-bold uppercase transition-all">
                    Calcular
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <app-scanner-section *ngIf="activeTab === 'scanner'"
          [preLiveFilter]="preLiveFilter"
          [pairsPreLiveSurebets]="pairsPreLiveSurebets"
          [pairsPreLiveNormal]="pairsPreLiveNormal"
          [pairsLiveSurebets]="pairsLiveSurebets"
          [pairsLiveNormal]="pairsLiveNormal"
          [preLiveCount]="totalPairsFound"
          [liveCount]="pairsLive.length"
          [totalOdds]="totalOdds"
          [casasConOdds]="casasConOdds"
          [selectedGroup]="selectedGroup"
          [selectedPair]="selectedOdd"
          [teamMappingsList]="[]"
          [houseColors]="houseColors"
          (onFilterChange)="preLiveFilter = $event"
          (onSelectPair)="onSelectOdd($event)"
          (onSelectSelection)="seleccionarGrupo($event.grupo)"
          (onCalculate)="calcularSelecciones()">
        </app-scanner-section>

        <div *ngIf="activeTab === 'surebets'" class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-8">
            <app-surebet-list [todasLasCasas]="casasDisponibles"></app-surebet-list>
          </div>
          <div class="lg:col-span-4 space-y-6">
            <app-pairs-list-section
              [pairs]="pairs"
              [selectedPair]="selectedOdd"
              [houseColors]="houseColors"
              (onSelectPair)="onSelectOdd($event)">
            </app-pairs-list-section>
          </div>
        </div>

        <div *ngIf="activeTab === 'calculadora'" class="space-y-6">
          <app-calculadora-section
            [calcValues]="manualCalcService.manualCalc"
            [resultado]="manualCalcService.manualCalc.resultado"
            [manualApostado]="manualCalcService.manualApostado"
            [mensajeApuesta]="manualCalcService.mensajeManualApuesta"
            [errorApuesta]="manualCalcService.errorManualApuesta"
            [casasDisponibles]="casasDisponibles"
            [houseColors]="houseColors"
            (onCalcValues)="calcValuesHandler($event)"
            (onApostar)="manualCalcService.apostarManual()">
          </app-calculadora-section>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <app-rating-calculator></app-rating-calculator>
            <app-dutcher-calculator [item]="dutcherItem" (onCalculate)="calcValuesHandler($event)"></app-dutcher-calculator>
          </div>
        </div>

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
  groupedMarkets: any[] = [];
  selectedGroup: any = null;
  countCasas = 0;
  totalOdds = 0;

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
  totalPairsFound = 0;
  totalGroupedMarkets = 0;
  trios1X2: any[] = [];
  totalTrios1X2 = 0;

  casasConOdds: { nombre: string; grupos: any[]; eventos: number }[] = [];

  preLiveFilter: 'pre_live' | 'live' | 'all' = 'pre_live';
  cargandoCiclo = false;
  processing = false;
  loadingMessage = '';

  MERCEDES_REF = MERCEDES_REF;
  DETALLE_CASAS = DETALLE_CASAS;
  COLUMNAS_MERCADOS = COLUMNAS_MERCADOS;

  houseColors: Record<string, string> = HOUSE_COLORS;
  casasDisponibles = CASAS_DISPONIBLES;

  currentCycleId: number = 0;
  cycleHistory: any[] = [];
  showCycleSelector = false;

  loadingError = '';
  triosShowCount = 8;
  trioEditando: string | null = null;
  trioEditLocal: number = 0;
  trioEditEmpate: number = 0;
  trioEditVisitante: number = 0;
  dutcherItem: DutcherItem | null = null;

  private intervals: any[] = [];
  private oddsSub?: Subscription;
  private loadTrigger$ = new Subject<number | void>();

  constructor(
    private oddsService: OddsService,
    private http: HttpClient,
    public teamMappingService: TeamMappingService,
    public manualCalcService: ManualCalculatorService,
    public bancaService: BancaService
  ) {}

  ngOnInit() {
    this.oddsSub = this.loadTrigger$.pipe(
      debounceTime(400),
      switchMap((cycleId) => {
        this.processing = true;
        this.loadingMessage = 'Procesando odds en backend...';
        const cid = cycleId || this.currentCycleId;
        const url = cid
          ? `${environment.apiUrl}/api/odds/processed?cycle_id=${cid}`
          : `${environment.apiUrl}/api/odds/processed`;
        return this.http.get<any>(url).pipe(
          catchError((err) => of({ _hasError: true, error: err }))
        );
      })
    ).subscribe({
      next: (data) => {
        this.processing = false;
        if (data && data._hasError) {
          const err = data.error;
          this.loadingError = 'Error procesando odds: ' + (err?.status ? `HTTP ${err.status} - ${err.statusText || 'Error de red'}` : (err?.message || 'Error de conexión'));
          return;
        }
        this.loadingError = '';
        this.totalOdds = data.totalOdds || 0;
        this.countCasas = data.countCasas || 0;
        this.groupedMarkets = data.groupedMarkets || [];
        this.pairs = data.pairs || [];
        this.pairsPreLive = data.pairsPreLive || [];
        this.pairsPreLiveSurebets = data.pairsPreLiveSurebets || [];
        this.pairsPreLiveNormal = data.pairsPreLiveNormal || [];
        this.pairsLive = data.pairsLive || [];
        this.pairsLiveSurebets = data.pairsLiveSurebets || [];
        this.pairsLiveNormal = data.pairsLiveNormal || [];
        this.totalPairsFound = data.totalPairsFound || this.pairs.length;
        this.totalGroupedMarkets = data.totalGroupedMarkets || this.groupedMarkets.length;
        this.trios1X2 = data.trios1X2PreLive || data.trios1X2 || [];
        this.totalTrios1X2 = data.totalTrios1X2 || this.trios1X2.length;
        this.buildCasasConOdds(data.groupedMarkets || []);
      }
    });

    // Initial load
    this.loadProcessed();
    this.loadCycleInfo();
    this.bancaService.loadAccounts();

    // Listen to socket batch updates (throttled via loadTrigger$)
    this.intervals.push(this.oddsService.odds$.subscribe(() => {
      this.loadProcessed();
    }));

    this.cargarStatsSurebets();
    this.bancaService.cargarPnl();
    this.bancaService.cargarDetallePnl();
    this.intervals.push(setInterval(() => this.cargarStatsSurebets(), 10000));
    this.intervals.push(setInterval(() => this.bancaService.cargarPnl(), 30000));
    this.intervals.push(setInterval(() => this.bancaService.cargarDetallePnl(), 30000));
  }

  loadProcessed(cycleId?: number) {
    this.loadTrigger$.next(cycleId);
  }

  private buildCasasConOdds(groupedMarkets: any[]) {
    const mapa = new Map<string, { nombre: string; grupos: any[]; eventos: number }>();
    for (const g of groupedMarkets) {
      for (const [casa, selecciones] of Object.entries(g.casas || {})) {
        if (!mapa.has(casa)) mapa.set(casa, { nombre: casa, grupos: [], eventos: 0 });
        const entry = mapa.get(casa)!;
        entry.grupos.push({
          evento: g.evento, mercado: g.mercado,
          selecciones: (selecciones as any[]).slice(0, 10)
        });
        entry.eventos++;
      }
    }
    this.casasConOdds = Array.from(mapa.values()).map(c => ({
      ...c, grupos: c.grupos.slice(0, 200)
    }));
  }

  triggerCycle() {
    this.cargandoCiclo = true;
    this.http.post(`${environment.apiUrl}/api/admin/trigger-cycle`, {}).subscribe({ next: () => {}, error: () => {} });
    let polls = 0;
    const poll = setInterval(() => { this.loadProcessed(); this.loadCycleInfo(); this.cargarStatsSurebets(); polls++; if (polls > 18) { clearInterval(poll); this.cargandoCiclo = false; } }, 10000);
    setTimeout(() => { clearInterval(poll); this.cargandoCiclo = false; }, 180000);
  }

  loadCycleInfo() {
    this.http.get<any>(`${environment.apiUrl}/api/cycle/current`).subscribe({
      next: (data) => { if (data) this.currentCycleId = data.id || 0; },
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
    this.http.get<any>(`${environment.apiUrl}/api/odds/processed?cycle_id=${cycleId}`).subscribe({
      next: (data) => {
        this.totalOdds = data.totalOdds || 0;
        this.countCasas = data.countCasas || 0;
        this.groupedMarkets = data.groupedMarkets || [];
        this.pairs = data.pairs || [];
        this.pairsPreLive = data.pairsPreLive || [];
        this.pairsPreLiveSurebets = data.pairsPreLiveSurebets || [];
        this.pairsPreLiveNormal = data.pairsPreLiveNormal || [];
        this.pairsLive = data.pairsLive || [];
        this.pairsLiveSurebets = data.pairsLiveSurebets || [];
        this.pairsLiveNormal = data.pairsLiveNormal || [];
        this.totalPairsFound = data.totalPairsFound || this.pairs.length;
        this.totalGroupedMarkets = data.totalGroupedMarkets || this.groupedMarkets.length;
        this.trios1X2 = data.trios1X2PreLive || data.trios1X2 || [];
        this.totalTrios1X2 = data.totalTrios1X2 || this.trios1X2.length;
        this.buildCasasConOdds(data.groupedMarkets || []);
      },
      error: () => {}
    });
  }

  cargarStatsSurebets() {
    this.http.get<any[]>(`${environment.apiUrl}/api/surebets-active?minRoi=1.0`).subscribe({
      next: (data) => {
        const surebets = data || [];
        this.countSurebetsActivos = surebets.length;
        if (surebets.length > 0) {
          const rois = surebets.map(s => parseFloat(s.roi_porcentaje));
          this.roiMaximoSurebets = Math.max(...rois);
          this.roiPromedioSurebets = Math.round((rois.reduce((a, b) => a + b, 0) / rois.length) * 100) / 100;
        }
      },
      error: () => {}
    });
  }

  onSelectOdd(o: any) {
    if (o.casaA && o.casaB && o.cuotaA && o.cuotaB) {
      this.selectedOdd = { casaA: o.casaA, cuotaA: parseFloat(o.cuotaA), casaB: o.casaB, cuotaB: parseFloat(o.cuotaB), evento: o.evento, mercado: o.mercado };
    } else {
      const found = this.groupedMarkets.find(g => g.evento === o.evento && g.mercado === o.mercado);
      if (found) {
        const casas = Object.entries(found.casas);
        if (casas.length >= 2) {
          this.selectedOdd = {
            casaA: casas[0][0], cuotaA: (casas[0][1] as any[])[0]?.cuota || 0,
            casaB: casas[1][0], cuotaB: (casas[1][1] as any[])[0]?.cuota || 0,
            evento: o.evento, mercado: o.mercado
          };
        }
      }
    }
  }

  seleccionarGrupo(g: any) {
    this.selectedGroup = g;
    this.selectedOdd = null;
  }

  calcularSelecciones() {
    if (!this.selectedGroup) return;
    const selected = Object.keys(this.selectedGroup.casas || {}).slice(0, 2);
    if (selected.length < 2) return;
    const selA = this.selectedGroup.casas[selected[0]]?.[0];
    const selB = this.selectedGroup.casas[selected[1]]?.[0];
    if (selA && selB) {
      this.selectedOdd = {
        casaA: selected[0], cuotaA: selA.cuota,
        casaB: selected[1], cuotaB: selB.cuota,
        evento: this.selectedGroup.evento, mercado: this.selectedGroup.mercado
      };
    }
  }

  calcValuesHandler(data: any) {
    if (data?.isThreeWay) {
      this.manualCalcService.calcManual3Way(data);
    } else {
      this.manualCalcService.calcManual(data);
    }
  }

  get oddsPorCasa(): { nombre: string; count: number; pct: number }[] {
    const mapa = new Map<string, number>();
    for (const g of this.groupedMarkets) {
      for (const [casa, selecciones] of Object.entries(g.casas || {})) {
        mapa.set(casa, (mapa.get(casa) || 0) + (selecciones as any[]).length);
      }
    }
    const max = Math.max(...Array.from(mapa.values()), 1);
    return Array.from(mapa.entries())
      .map(([nombre, count]) => ({ nombre, count, pct: (count / max) * 100 }))
      .sort((a, b) => b.count - a.count);
  }

  get topSurebets(): any[] {
    return this.pairsPreLiveSurebets.slice(0, 5);
  }

  get houseStatuses(): { name: string; color: string; active: boolean }[] {
    const activeHouses = new Set(this.casasConOdds.map(c => c.nombre));
    return Object.entries(this.houseColors).map(([name, color]) => ({
      name, color, active: activeHouses.has(name)
    }));
  }

  trackByNombre(index: number, item: any): string { return item.nombre || item.name || index; }
  trackByIndex(index: number): number { return index; }
  trackByEvento(index: number, item: any): string { return item.evento || index; }
  trackByTrio(index: number, item: any): string { return `${item.evento}|${item.bestCrossHouse?.local?.casa || ''}|${item.bestCrossHouse?.empate?.casa || ''}|${item.bestCrossHouse?.visitante?.casa || ''}`; }

  calcularTrio(trio: any) {
    this.activeTab = 'calculadora';
    const ch = trio.bestCrossHouse || trio.bestSingleHouse;
    if (ch) {
      this.manualCalcService.calcManual3Way({
        casaA: ch.local?.casa || '', cuotaA: ch.local?.cuota || 0,
        seleccionA: 'Local',
        casaB: ch.empate?.casa || '', cuotaB: ch.empate?.cuota || 0,
        seleccionB: 'Empate',
        casaC: ch.visitante?.casa || '', cuotaC: ch.visitante?.cuota || 0,
        seleccionC: 'Visitante',
        montoTotal: 100,
        evento: trio.evento
      });
    }
  }

  private trioCorrectionKey(trio: any): string {
    return `trio_corr_${trio.evento}`;
  }

  trioCorregido(trio: any): boolean {
    return !!localStorage.getItem(this.trioCorrectionKey(trio));
  }

  trioRoi(trio: any): number {
    const saved = this.getTrioSaved(trio);
    if (saved) {
      const suma = (1 / saved.local) + (1 / saved.empate) + (1 / saved.visitante);
      return parseFloat(((1 - suma) * 100).toFixed(2));
    }
    return trio.bestCrossHouse?.roi || 0;
  }

  trioSuma(trio: any): string {
    const saved = this.getTrioSaved(trio);
    if (saved) {
      return ((1 / saved.local) + (1 / saved.empate) + (1 / saved.visitante)).toFixed(4);
    }
    return trio.bestCrossHouse?.suma || '';
  }

  private getTrioSaved(trio: any): { local: number; empate: number; visitante: number } | null {
    const saved = localStorage.getItem(this.trioCorrectionKey(trio));
    if (saved) {
      try { return JSON.parse(saved); } catch {}
    }
    return null;
  }

  iniciarTrioEdicion(trio: any, event: Event) {
    event.stopPropagation();
    const ch = trio.bestCrossHouse || trio.bestSingleHouse;
    if (!ch) return;
    const saved = this.getTrioSaved(trio);
    this.trioEditando = trio.evento;
    this.trioEditLocal = saved?.local || ch.local?.cuota || 0;
    this.trioEditEmpate = saved?.empate || ch.empate?.cuota || 0;
    this.trioEditVisitante = saved?.visitante || ch.visitante?.cuota || 0;
  }

  trioEditROI(): number {
    if (this.trioEditLocal <= 0 || this.trioEditEmpate <= 0 || this.trioEditVisitante <= 0) return 0;
    const suma = (1 / this.trioEditLocal) + (1 / this.trioEditEmpate) + (1 / this.trioEditVisitante);
    return parseFloat(((1 - suma) * 100).toFixed(2));
  }

  guardarTrioCorreccion(trio: any) {
    if (this.trioEditLocal <= 0 || this.trioEditEmpate <= 0 || this.trioEditVisitante <= 0) return;
    const data = { local: this.trioEditLocal, empate: this.trioEditEmpate, visitante: this.trioEditVisitante, fecha: new Date().toISOString() };
    localStorage.setItem(this.trioCorrectionKey(trio), JSON.stringify(data));
    const ch = trio.bestCrossHouse || trio.bestSingleHouse;
    if (ch) {
      ch.local.cuota = this.trioEditLocal;
      ch.empate.cuota = this.trioEditEmpate;
      ch.visitante.cuota = this.trioEditVisitante;
      const suma = (1 / this.trioEditLocal) + (1 / this.trioEditEmpate) + (1 / this.trioEditVisitante);
      ch.suma = suma.toFixed(4);
      ch.roi = parseFloat(((1 - suma) * 100).toFixed(2));
    }
    this.trioEditando = null;
  }

  ngOnDestroy() {
    this.oddsSub?.unsubscribe();
    this.intervals.forEach(clearInterval);
  }
}
