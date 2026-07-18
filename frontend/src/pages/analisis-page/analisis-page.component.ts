import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MainLayoutComponent } from '../../app/components/templates/main-layout/main-layout.component';
import { environment } from '../../environments/environment';

interface ODDS_CASA {
  mercado: string;
  selections: { seleccion: string; cuota: number }[];
}

interface CombinadaBet {
  text: string;
  prob: number;
  tipo: string;
  line: string;
  tipo_apuesta: string;
  ev?: number;
  bestOdds?: { casa: string; cuota: number }[];
}

@Component({
  selector: 'app-analisis-page',
  standalone: true,
  imports: [CommonModule, FormsModule, MainLayoutComponent],
  template: `
    <app-main-layout>
      <div header class="mb-6">
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <h1 class="text-2xl font-black text-white">Analisis Predictivo</h1>
            <p class="text-slate-500 text-sm mt-1">Modelo Poisson + API-Football + Cuotas Reales</p>
          </div>
          <div *ngIf="apiStats" class="bg-slate-900/70 border border-slate-700 rounded-xl px-4 py-2 flex items-center gap-4 text-xs">
            <div class="text-center">
              <p class="text-slate-500 uppercase font-bold tracking-wider">API Requests</p>
              <p class="text-white font-black text-lg">{{ apiStats.fresh }}</p>
            </div>
            <div class="w-px h-8 bg-slate-700"></div>
            <div class="text-center">
              <p class="text-slate-500 uppercase font-bold tracking-wider">Cache Hit</p>
              <p class="text-emerald-400 font-black text-lg">{{ apiStats.cached }}</p>
            </div>
            <div class="w-px h-8 bg-slate-700"></div>
            <div class="text-center">
              <p class="text-slate-500 uppercase font-bold tracking-wider">Errores</p>
              <p class="text-rose-400 font-black text-lg">{{ apiStats.errors }}</p>
            </div>
          </div>
        </div>
      </div>
      <div content>

        <!-- BUSCADOR -->
        <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6 mb-6">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div class="relative">
              <label class="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Equipo Local</label>
              <input [(ngModel)]="searchLocal" (input)="buscarEquipo('local')" placeholder="Buscar equipo..."
                     class="w-full bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition" />
              <div *ngIf="resultsLocal.length > 0" class="absolute z-50 mt-1 w-full bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                <div *ngFor="let t of resultsLocal" (click)="seleccionarEquipo('local', t)"
                     class="px-4 py-2.5 hover:bg-emerald-500/20 cursor-pointer flex items-center gap-3 border-b border-slate-700 last:border-0">
                  <img *ngIf="t.logo" [src]="t.logo" class="w-6 h-6" />
                  <div>
                    <span class="text-white text-sm font-bold">{{ t.name }}</span>
                    <span class="text-slate-500 text-xs ml-2">{{ t.country }} | {{ t.type }}</span>
                  </div>
                </div>
              </div>
              <div *ngIf="equipoLocal" class="mt-2 flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                <img *ngIf="equipoLocal.logo" [src]="equipoLocal.logo" class="w-8 h-8" />
                <span class="text-emerald-400 font-bold text-sm">{{ equipoLocal.name }}</span>
                <button (click)="equipoLocal = null; searchLocal = ''" class="ml-auto text-slate-500 hover:text-white text-xs">X</button>
              </div>
            </div>
            <div class="relative">
              <label class="text-xs text-slate-400 font-bold uppercase tracking-wider mb-1 block">Equipo Visitante</label>
              <input [(ngModel)]="searchVisitante" (input)="buscarEquipo('visitante')" placeholder="Buscar equipo..."
                     class="w-full bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition" />
              <div *ngIf="resultsVisitante.length > 0" class="absolute z-50 mt-1 w-full bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                <div *ngFor="let t of resultsVisitante" (click)="seleccionarEquipo('visitante', t)"
                     class="px-4 py-2.5 hover:bg-emerald-500/20 cursor-pointer flex items-center gap-3 border-b border-slate-700 last:border-0">
                  <img *ngIf="t.logo" [src]="t.logo" class="w-6 h-6" />
                  <div>
                    <span class="text-white text-sm font-bold">{{ t.name }}</span>
                    <span class="text-slate-500 text-xs ml-2">{{ t.country }} | {{ t.type }}</span>
                  </div>
                </div>
              </div>
              <div *ngIf="equipoVisitante" class="mt-2 flex items-center gap-2 bg-blue-500/10 border border-blue-500/30 rounded-lg px-3 py-2">
                <img *ngIf="equipoVisitante.logo" [src]="equipoVisitante.logo" class="w-8 h-8" />
                <span class="text-blue-400 font-bold text-sm">{{ equipoVisitante.name }}</span>
                <button (click)="equipoVisitante = null; searchVisitante = ''" class="ml-auto text-slate-500 hover:text-white text-xs">X</button>
              </div>
            </div>
          </div>
          <div class="mt-4 flex justify-center">
            <button (click)="predecir()" [disabled]="!equipoLocal || !equipoVisitante || cargando"
                    class="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-black font-black px-8 py-3 rounded-xl text-sm uppercase tracking-wider transition-all shadow-lg shadow-emerald-500/20">
              {{ cargando ? 'Calculando...' : 'Predecir Partido' }}
            </button>
          </div>
        </div>

        <!-- ERROR -->
        <div *ngIf="error" class="bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-6 text-red-400 text-sm">{{ error }}</div>

        <!-- RESULTADOS -->
        <div *ngIf="prediccion">

          <!-- VS HEADER -->
          <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6 mb-6 text-center">
            <div class="flex items-center justify-center gap-6">
              <div class="text-right">
                <img *ngIf="equipoLocal?.logo" [src]="equipoLocal!.logo" class="w-16 h-16 mx-auto mb-2" />
                <p class="text-white font-black text-lg">{{ equipoLocal?.name }}</p>
              </div>
              <div class="text-4xl font-black text-slate-600">VS</div>
              <div class="text-left">
                <img *ngIf="equipoVisitante?.logo" [src]="equipoVisitante!.logo" class="w-16 h-16 mx-auto mb-2" />
                <p class="text-white font-black text-lg">{{ equipoVisitante?.name }}</p>
              </div>
            </div>
            <!-- CASAS ODDS -->
            <div *ngIf="matchOdds && (matchOdds['Betano'] || matchOdds['Apuesta Total'])" class="mt-4 flex justify-center gap-6">
              <div *ngFor="let casa of ['Betano', 'Apuesta Total']" class="bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-2">
                <p class="text-xs font-bold uppercase tracking-wider" [class.text-amber-400]="casa === 'Betano'" [class.text-emerald-400]="casa === 'Apuesta Total'">{{ casa }}</p>
                <p class="text-white text-sm font-bold">{{ (matchOdds[casa] || []) | json | slice:0:20 }}...</p>
              </div>
            </div>
          </div>

          <!-- TABS -->
          <div class="bg-slate-900/30 border border-slate-700 rounded-xl p-1 mb-6 flex flex-wrap gap-1">
            <button *ngFor="let tab of tabs" (click)="activeTab = tab.id"
                    [class]="activeTab === tab.id ? 'bg-emerald-500 text-white' : 'text-slate-400 hover:text-white'"
                    class="px-4 py-2 rounded-lg text-xs font-black uppercase transition-all">{{ tab.label }}</button>
          </div>

          <!-- RESULTADO -->
          <div *ngIf="activeTab === 'resultado'" class="space-y-6">
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
              <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Probabilidades de Resultado</h3>
              <div class="grid grid-cols-3 gap-4">
                <div class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 text-center">
                  <p class="text-3xl font-black text-emerald-400">{{ prediccion.resultado.prob_victoria_local }}%</p>
                  <p class="text-xs text-slate-500 mt-1">Victoria Local</p>
                </div>
                <div class="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-center">
                  <p class="text-3xl font-black text-amber-400">{{ prediccion.resultado.prob_empate }}%</p>
                  <p class="text-xs text-slate-500 mt-1">Empate</p>
                </div>
                <div class="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 text-center">
                  <p class="text-3xl font-black text-blue-400">{{ prediccion.resultado.prob_victoria_visitante }}%</p>
                  <p class="text-xs text-slate-500 mt-1">Victoria Visitante</p>
                </div>
              </div>
              <div class="mt-4 h-4 rounded-full overflow-hidden flex">
                <div class="bg-emerald-500 h-full" [style.width.%]="prediccion.resultado.prob_victoria_local"></div>
                <div class="bg-amber-500 h-full" [style.width.%]="prediccion.resultado.prob_empate"></div>
                <div class="bg-blue-500 h-full" [style.width.%]="prediccion.resultado.prob_victoria_visitante"></div>
              </div>
            </div>
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
              <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Top 3 Marcadores</h3>
              <div class="grid grid-cols-3 gap-4">
                <div *ngFor="let m of prediccion.top_marcadores; let i = index"
                     class="bg-slate-800/50 border border-slate-700 rounded-xl p-4 text-center"
                     [class.border-emerald-500]="i === 0">
                  <p class="text-2xl font-black text-white">{{ m.score }}</p>
                  <p class="text-sm mt-1" [class.text-emerald-400]="i === 0" [class.text-slate-400]="i > 0">{{ m.prob }}%</p>
                </div>
              </div>
            </div>
          </div>

          <!-- GOLES -->
          <div *ngIf="activeTab === 'goles'" class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Prediccion de Goles</h3>
            <div class="grid grid-cols-3 gap-4 mb-6">
              <div class="bg-slate-800/50 rounded-xl p-4 text-center">
                <p class="text-xs text-slate-500 mb-1">Local</p>
                <p class="text-2xl font-black text-emerald-400">{{ prediccion.goles.esperado_local }}</p>
              </div>
              <div class="bg-slate-800/50 rounded-xl p-4 text-center">
                <p class="text-xs text-slate-500 mb-1">Total</p>
                <p class="text-2xl font-black text-white">{{ prediccion.goles.esperado_total }}</p>
              </div>
              <div class="bg-slate-800/50 rounded-xl p-4 text-center">
                <p class="text-xs text-slate-500 mb-1">Visitante</p>
                <p class="text-2xl font-black text-blue-400">{{ prediccion.goles.esperado_visitante }}</p>
              </div>
            </div>
            <h4 class="text-xs font-bold text-slate-500 uppercase mb-3">Over / Under</h4>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div *ngFor="let line of overUnderLines(prediccion.goles)" class="bg-slate-800/50 rounded-lg p-3">
                <p class="text-xs text-slate-500 mb-2 font-bold">{{ line.label }}</p>
                <div class="flex justify-between items-center">
                  <span class="text-emerald-400 font-bold text-sm">O {{ line.over }}%</span>
                  <span class="text-rose-400 font-bold text-sm">U {{ line.under }}%</span>
                </div>
                <div class="mt-2 h-2 rounded-full overflow-hidden flex">
                  <div class="bg-emerald-500 h-full" [style.width.%]="line.over"></div>
                  <div class="bg-rose-500 h-full" [style.width.%]="line.under"></div>
                </div>
              </div>
            </div>
          </div>

          <!-- CORNERS -->
          <div *ngIf="activeTab === 'corners'" class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
            <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">Prediccion de Corners</h3>
            <div class="grid grid-cols-3 gap-4 mb-6">
              <div class="bg-slate-800/50 rounded-xl p-4 text-center">
                <p class="text-xs text-slate-500 mb-1">Local</p>
                <p class="text-2xl font-black text-emerald-400">{{ prediccion.corners.esperado_local }}</p>
              </div>
              <div class="bg-slate-800/50 rounded-xl p-4 text-center">
                <p class="text-xs text-slate-500 mb-1">Total</p>
                <p class="text-2xl font-black text-white">{{ prediccion.corners.esperado_total }}</p>
              </div>
              <div class="bg-slate-800/50 rounded-xl p-4 text-center">
                <p class="text-xs text-slate-500 mb-1">Visitante</p>
                <p class="text-2xl font-black text-blue-400">{{ prediccion.corners.esperado_visitante }}</p>
              </div>
            </div>
            <h4 class="text-xs font-bold text-slate-500 uppercase mb-3">Over / Under</h4>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div *ngFor="let line of overUnderLines(prediccion.corners)" class="bg-slate-800/50 rounded-lg p-3">
                <p class="text-xs text-slate-500 mb-2 font-bold">{{ line.label }}</p>
                <div class="flex justify-between items-center">
                  <span class="text-emerald-400 font-bold text-sm">O {{ line.over }}%</span>
                  <span class="text-rose-400 font-bold text-sm">U {{ line.under }}%</span>
                </div>
                <div class="mt-2 h-2 rounded-full overflow-hidden flex">
                  <div class="bg-emerald-500 h-full" [style.width.%]="line.over"></div>
                  <div class="bg-rose-500 h-full" [style.width.%]="line.under"></div>
                </div>
              </div>
            </div>
          </div>

          <!-- STATS -->
          <div *ngIf="activeTab === 'stats'" class="space-y-6">
            <div *ngFor="let block of statsBlocks" class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
              <h3 class="text-sm font-black text-slate-400 uppercase tracking-wider mb-4">{{ block.title }}</h3>
              <div class="grid grid-cols-3 gap-4 mb-4">
                <div class="bg-slate-800/50 rounded-xl p-3 text-center">
                  <p class="text-xs text-slate-500">Local</p>
                  <p class="text-xl font-black text-emerald-400">{{ block.data.esperado_local }}</p>
                </div>
                <div class="bg-slate-800/50 rounded-xl p-3 text-center">
                  <p class="text-xs text-slate-500">Total</p>
                  <p class="text-xl font-black text-white">{{ block.data.esperado_total }}</p>
                </div>
                <div class="bg-slate-800/50 rounded-xl p-3 text-center">
                  <p class="text-xs text-slate-500">Visitante</p>
                  <p class="text-xl font-black text-blue-400">{{ block.data.esperado_visitante }}</p>
                </div>
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div *ngFor="let line of overUnderLines(block.data)" class="bg-slate-800/50 rounded-lg p-2">
                  <p class="text-[10px] text-slate-500 font-bold">{{ line.label }}</p>
                  <div class="flex justify-between text-xs">
                    <span class="text-emerald-400">O {{ line.over }}%</span>
                    <span class="text-rose-400">U {{ line.under }}%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- JUGADORES -->
          <div *ngIf="activeTab === 'jugadores'" class="space-y-6">
            <div *ngFor="let block of playerBlocks" class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
              <h3 class="text-sm font-black uppercase tracking-wider mb-4"
                  [class.text-emerald-400]="block.isLocal" [class.text-blue-400]="!block.isLocal">
                {{ block.title }}
              </h3>
              <div class="space-y-2">
                <div *ngFor="let j of block.players; let i = index"
                     class="flex items-center gap-4 bg-slate-800/50 rounded-lg px-4 py-3"
                     [class.border-emerald-500]="i === 0 && j.prob_anota >= 30">
                  <span class="text-slate-600 text-xs w-4 font-bold">#{{ i + 1 }}</span>
                  <div class="flex-1">
                    <p class="text-white text-sm font-bold">{{ j.nombre }}</p>
                    <p class="text-slate-500 text-xs">{{ j.remates_por_partido }} remates/pg | {{ j.remates_a_puerta_por_partido }} a puerta</p>
                  </div>
                  <div class="text-right">
                    <p class="font-black text-sm"
                       [class.text-emerald-400]="j.prob_anota >= 40"
                       [class.text-amber-400]="j.prob_anota >= 25 && j.prob_anota < 40"
                       [class.text-slate-400]="j.prob_anota < 25">{{ j.prob_anota }}%</p>
                    <p class="text-[10px] text-slate-600">anota</p>
                  </div>
                </div>
                <div *ngIf="block.players.length === 0" class="text-slate-600 text-sm text-center py-4">Sin datos de jugadores</div>
              </div>
            </div>
          </div>

          <!-- COMBINADA (SOLO OVER + VALUE BETS) -->
          <div *ngIf="activeTab === 'combinada'" class="space-y-6">

            <!-- RESUMEN RAPIDO -->
            <div *ngIf="bestValueBet" class="bg-emerald-500/10 border-2 border-emerald-500 rounded-2xl p-6">
              <div class="flex items-center gap-3 mb-2">
                <span class="text-2xl">&#127942;</span>
                <h3 class="text-lg font-black text-emerald-400">MEJOR VALUE BET</h3>
              </div>
              <div class="flex items-center justify-between">
                <div>
                  <p class="text-white text-xl font-black">{{ bestValueBet.text }}</p>
                  <p class="text-slate-400 text-sm mt-1">
                    Probabilidad: {{ bestValueBet.prob }}%
                    <ng-container *ngIf="bestValueBet.bestOdds && bestValueBet.bestOdds.length > 0">
                      | Mejor cuota: {{ bestValueBet.bestOdds[0].cuota }} ({{ bestValueBet.bestOdds[0].casa }})
                    </ng-container>
                    <span *ngIf="!bestValueBet.bestOdds || bestValueBet.bestOdds.length === 0" class="text-slate-600">
                      | Sin cuotas disponibles
                    </span>
                  </p>
                </div>
                <div class="text-right" *ngIf="bestValueBet.ev != null">
                  <span class="text-3xl font-black"
                        [class.text-emerald-400]="bestValueBet.ev > 0.15"
                        [class.text-amber-400]="bestValueBet.ev > 0.05 && bestValueBet.ev <= 0.15"
                        [class.text-rose-400]="bestValueBet.ev <= 0.05">
                    {{ bestValueBet.ev > 0 ? '+' : '' }}{{ (bestValueBet.ev * 100).toFixed(1) }}%
                  </span>
                  <p class="text-[10px] text-slate-500 uppercase">Expected Value</p>
                </div>
                <div class="text-right" *ngIf="bestValueBet.ev == null">
                  <span class="text-3xl font-black text-slate-600">N/A</span>
                  <p class="text-[10px] text-slate-500 uppercase">Sin cuota</p>
                </div>
              </div>
            </div>

            <!-- FILTROS DE MERCADO -->
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-4">
              <div class="flex flex-wrap gap-3">
                <label *ngFor="let f of marketFilters" class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" [(ngModel)]="f.enabled" (change)="filtrarCombinada()" 
                         class="w-4 h-4 rounded bg-slate-800 border-slate-600 text-emerald-500 focus:ring-emerald-500" />
                  <span class="text-xs font-bold uppercase tracking-wider" [class.text-slate-400]="f.enabled" [class.text-slate-600]="!f.enabled">{{ f.label }}</span>
                </label>
              </div>
            </div>

            <!-- COMBINADA LIST -->
            <div class="bg-slate-900/50 border border-slate-700 rounded-2xl p-6">
              <h3 class="text-sm font-black text-emerald-400 uppercase tracking-wider mb-4">
                Over Bets + Expected Value
                <span class="text-slate-500 font-normal normal-case">({{ combinadaFiltrada.length }} apuestas)</span>
              </h3>
              <div *ngIf="combinadaFiltrada.length === 0" class="text-slate-500 text-sm text-center py-8">
                No hay Over bets disponibles con los filtros actuales.
              </div>
              <div *ngIf="combinadaFiltrada.length > 0" class="space-y-3">
                <div *ngFor="let bet of combinadaFiltrada" 
                     class="bg-slate-800/50 border rounded-xl px-4 py-3"
                     [class.border-emerald-500]="bet.ev != null && bet.ev > 0.15"
                     [class.border-amber-500]="bet.ev != null && bet.ev > 0.05 && bet.ev <= 0.15"
                     [class.border-slate-700]="bet.ev == null || bet.ev <= 0.05">
                  <div class="flex items-center justify-between">
                    <div class="flex items-center gap-3">
                      <!-- VALUE BET BADGE -->
                      <span *ngIf="bet.ev != null && bet.ev > 0.15" class="bg-emerald-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase">Value Bet</span>
                      <span *ngIf="bet.ev != null && bet.ev > 0.05 && bet.ev <= 0.15" class="bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase">Marginal</span>
                      <span *ngIf="bet.ev == null" class="bg-slate-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full uppercase">Sin Cuota</span>
                      <span class="text-white text-sm font-bold">{{ bet.text }}</span>
                    </div>
                    <div class="flex items-center gap-4">
                      <!-- PROB -->
                      <div class="text-center">
                        <p class="text-xs text-slate-500">Prob</p>
                        <p class="text-sm font-black text-white">{{ bet.prob }}%</p>
                      </div>
                      <!-- BEST ODDS -->
                      <div *ngIf="bet.bestOdds && bet.bestOdds.length > 0" class="text-right min-w-[100px]">
                        <p class="text-[10px] text-slate-500 uppercase">Mejor Cuota</p>
                        <div *ngFor="let odd of bet.bestOdds.slice(0, 2)" class="flex items-center gap-2">
                          <span class="text-xs font-bold"
                                [class.text-amber-400]="odd.casa === 'Betano'"
                                [class.text-emerald-400]="odd.casa === 'Apuesta Total'">{{ odd.cuota }}</span>
                          <span class="text-[10px] text-slate-500">{{ odd.casa }}</span>
                        </div>
                      </div>
                      <div *ngIf="!bet.bestOdds || bet.bestOdds.length === 0" class="text-right min-w-[100px]">
                        <p class="text-[10px] text-slate-500 uppercase">Mejor Cuota</p>
                        <p class="text-xs text-slate-600 italic">Sin datos</p>
                      </div>
                      <!-- EV -->
                      <div class="text-center min-w-[60px]">
                        <p class="text-[10px] text-slate-500">EV</p>
                        <ng-container *ngIf="bet.ev != null">
                          <p class="text-lg font-black"
                             [class.text-emerald-400]="bet.ev > 0.15"
                             [class.text-amber-400]="bet.ev > 0.05 && bet.ev <= 0.15"
                             [class.text-rose-400]="bet.ev <= 0.05">
                            {{ bet.ev > 0 ? '+' : '' }}{{ (bet.ev * 100).toFixed(1) }}%
                          </p>
                        </ng-container>
                        <p *ngIf="bet.ev == null" class="text-lg font-black text-slate-600">N/A</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </app-main-layout>
  `
})
export class AnalisisPageComponent implements OnInit, OnDestroy {
  searchLocal = '';
  searchVisitante = '';
  resultsLocal: any[] = [];
  resultsVisitante: any[] = [];
  equipoLocal: any = null;
  equipoVisitante: any = null;
  prediccion: any = null;
  matchOdds: any = null;
  cargando = false;
  error = '';
  activeTab = 'resultado';
  apiStats: any = null;
  bestValueBet: CombinadaBet | null = null;
  combinadaFiltrada: CombinadaBet[] = [];

  marketFilters = [
    { key: 'goles', label: 'Goles', enabled: true },
    { key: 'corners', label: 'Corners', enabled: true },
    { key: 'tarjetas', label: 'Tarjetas', enabled: true },
    { key: 'faltas', label: 'Faltas', enabled: true },
    { key: 'offsides', label: 'Offsides', enabled: true },
    { key: 'remates', label: 'Remates', enabled: true },
    { key: 'remates_puerta', label: 'Remates a Puerta', enabled: true },
  ];

  tabs = [
    { id: 'resultado', label: 'Resultado' },
    { id: 'goles', label: 'Goles' },
    { id: 'corners', label: 'Corners' },
    { id: 'stats', label: 'Estadisticas' },
    { id: 'jugadores', label: 'Jugadores' },
    { id: 'combinada', label: 'Combinada' },
  ];

  private searchTimeout: any;
  private statsInterval: any;

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.cargarStats();
    this.statsInterval = setInterval(() => this.cargarStats(), 10000);
  }

  ngOnDestroy() {
    clearInterval(this.statsInterval);
  }

  cargarStats() {
    this.http.get<any>(`${environment.apiUrl}/api/predict/stats`).subscribe({
      next: (data) => this.apiStats = data,
      error: () => {}
    });
  }

  buscarEquipo(lado: 'local' | 'visitante') {
    const query = lado === 'local' ? this.searchLocal : this.searchVisitante;
    if (query.length < 2) {
      if (lado === 'local') this.resultsLocal = [];
      else this.resultsVisitante = [];
      return;
    }
    clearTimeout(this.searchTimeout);
    this.searchTimeout = setTimeout(() => {
      this.http.get<any[]>(`${environment.apiUrl}/api/predict/search?q=${encodeURIComponent(query)}`).subscribe({
        next: (data) => {
          if (lado === 'local') this.resultsLocal = data.slice(0, 8);
          else this.resultsVisitante = data.slice(0, 8);
        },
        error: () => {}
      });
    }, 400);
  }

  seleccionarEquipo(lado: 'local' | 'visitante', team: any) {
    if (lado === 'local') {
      this.equipoLocal = team;
      this.searchLocal = team.name;
      this.resultsLocal = [];
    } else {
      this.equipoVisitante = team;
      this.searchVisitante = team.name;
      this.resultsVisitante = [];
    }
  }

  predecir() {
    if (!this.equipoLocal || !this.equipoVisitante) return;
    this.cargando = true;
    this.error = '';
    this.prediccion = null;
    this.matchOdds = null;

    const predReq = this.http.get<any>(
      `${environment.apiUrl}/api/predict/match?team1=${this.equipoLocal.id}&team2=${this.equipoVisitante.id}`
    );
    const oddsReq = this.http.get<any>(
      `${environment.apiUrl}/api/predict/match-odds?team1=${encodeURIComponent(this.equipoLocal.name)}&team2=${encodeURIComponent(this.equipoVisitante.name)}`
    );

    Promise.all([predReq.toPromise(), oddsReq.toPromise()]).then(([pred, odds]) => {
      this.prediccion = pred;
      this.matchOdds = odds;
      this.cargando = false;
      this.activeTab = 'resultado';
      this.procesarCombinada();
    }).catch(e => {
      this.error = e?.error?.error || 'Error al predecir el partido';
      this.cargando = false;
    });
  }

  procesarCombinada() {
    if (!this.prediccion) return;

    const umbral = 60;
    const allBets: CombinadaBet[] = [];

    function addBets(dict: any, titulo: string, tipo: string) {
      for (const [k, v] of Object.entries(dict)) {
        if (k.startsWith('over_') && typeof v === 'number' && v >= umbral) {
          const line = k.replace('over_', '');
          allBets.push({
            text: `Over ${line} ${titulo}`,
            prob: v,
            tipo,
            line,
            tipo_apuesta: 'OVER'
          });
        }
      }
    }

    addBets(this.prediccion.goles, 'goles', 'goles');
    addBets(this.prediccion.corners, 'corners', 'corners');
    addBets(this.prediccion.tarjetas, 'tarjetas', 'tarjetas');
    addBets(this.prediccion.faltas, 'faltas', 'faltas');
    addBets(this.prediccion.fueras_juego, 'offsides', 'offsides');
    addBets(this.prediccion.remates, 'remates', 'remates');
    addBets(this.prediccion.remates_a_puerta, 'remates a puerta', 'remates_puerta');

    this.matchOddsForBets(allBets);
    this.filtrarCombinada();
  }

  matchOddsForBets(bets: CombinadaBet[]) {
    if (!this.matchOdds) return;

    const keywordMap: Record<string, string[]> = {
      'goles': ['goles'],
      'corners': ['corners', 'esquinas', 'tiros de esquina'],
      'tarjetas': ['tarjetas', 'yellow', 'red'],
      'faltas': ['faltas', 'fouls'],
      'offsides': ['offsides', 'fueras'],
      'remates': ['remates', 'shots', 'tiros'],
      'remates_puerta': ['remates a puerta', 'shots on', 'remates puerta', 'tiros a puerta']
    };

    for (const bet of bets) {
      const keywords = keywordMap[bet.tipo] || [bet.tipo];
      const casaOdds: { casa: string; cuota: number }[] = [];

      for (const [casa, mercados] of Object.entries(this.matchOdds)) {
        for (const m of (mercados as ODDS_CASA[])) {
          const mk = m.mercado.toLowerCase();
          if (!keywords.some(kw => mk.includes(kw))) continue;
          for (const sel of m.selections) {
            const sl = sel.seleccion.toLowerCase();
            if (sl.includes('mas') || sl.includes('más') || sl.includes('over')) {
              if (sl.includes(bet.line)) {
                casaOdds.push({ casa, cuota: sel.cuota });
              }
            }
          }
        }
      }

      casaOdds.sort((a, b) => b.cuota - a.cuota);
      bet.bestOdds = casaOdds;

      if (casaOdds.length > 0) {
        const bestCuota = casaOdds[0].cuota;
        const probDecimal = bet.prob / 100;
        bet.ev = probDecimal * bestCuota - 1;
      } else {
        bet.ev = undefined;
      }
    }
  }

  filtrarCombinada() {
    const enabled = this.marketFilters.filter(f => f.enabled).map(f => f.key);
    this.combinadaFiltrada = (this.prediccion?.combinada_recomendada || [])
      .filter((b: CombinadaBet) => enabled.includes(b.tipo))
      .sort((a: CombinadaBet, b: CombinadaBet) => (b.ev || 0) - (a.ev || 0));

    this.bestValueBet = this.combinadaFiltrada.length > 0 ? this.combinadaFiltrada[0] : null;
  }

  overUnderLines(data: any): { label: string; over: number; under: number }[] {
    const lines: { label: string; over: number; under: number }[] = [];
    for (const [key, val] of Object.entries(data)) {
      if (key.startsWith('over_')) {
        const line = key.replace('over_', '');
        const underKey = `under_${line}`;
        lines.push({
          label: line,
          over: val as number,
          under: (data as any)[underKey] || 0
        });
      }
    }
    return lines;
  }

  get statsBlocks() {
    if (!this.prediccion) return [];
    return [
      { title: 'Tarjetas', data: this.prediccion.tarjetas },
      { title: 'Faltas', data: this.prediccion.faltas },
      { title: 'Fueras de Juego', data: this.prediccion.fueras_juego },
      { title: 'Remates Totales', data: this.prediccion.remates },
      { title: 'Remates a Puerta', data: this.prediccion.remates_a_puerta },
    ];
  }

  get playerBlocks() {
    if (!this.prediccion) return [];
    return [
      { title: 'Jugadores Local', players: this.prediccion.jugadores_local || [], isLocal: true },
      { title: 'Jugadores Visitante', players: this.prediccion.jugadores_visitante || [], isLocal: false },
    ];
  }
}
