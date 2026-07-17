import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PairCardComponent } from '../../atoms/pair-card/pair-card.component';
import { ScannerFiltersComponent } from '../../molecules/scanner-filters/scanner-filters.component';
import { CalculatorComponent } from '../../molecules/calculator/calculator.component';

@Component({
  selector: 'app-scanner-section',
  standalone: true,
  imports: [CommonModule, FormsModule, PairCardComponent, ScannerFiltersComponent, CalculatorComponent],
  template: `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div class="col-span-12 lg:col-span-8 space-y-6">
        <app-scanner-filters
          [activeFilter]="preLiveFilter"
          [preLiveCount]="pairsPreLiveSurebets.length + pairsPreLiveNormal.length"
          [liveCount]="pairsLiveSurebets.length + pairsLiveNormal.length"
          [totalCount]="preLiveCount + liveCount"
          (onFilterChange)="onFilterChange.emit($event)">
        </app-scanner-filters>

        <div *ngIf="preLiveFilter !== 'live'" class="space-y-2">
          <h3 class="text-emerald-400 font-black uppercase text-sm mb-3 tracking-widest flex items-center gap-2">
            Pre-Live
            <span class="text-xs text-slate-500 font-normal">({{ pairsPreLiveSurebets.length + pairsPreLiveNormal.length }} matches)</span>
          </h3>
          <div *ngIf="pairsPreLiveSurebets.length > 0" class="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
            <app-pair-card
              *ngFor="let p of pairsPreLiveSurebets; trackBy: trackByOddIdx"
              [pair]="p"
              [colorCasaA]="houseColors[p.casaA] || '#64748b'"
              [colorCasaB]="houseColors[p.casaB] || '#64748b'"
              (onSelect)="onSelectPair.emit($event)">
            </app-pair-card>
          </div>
          <div *ngIf="pairsPreLiveNormal.length > 0" class="grid grid-cols-2 gap-3">
            <div *ngFor="let p of pairsPreLiveNormal.slice(0, showPreLiveNormal ? pairsPreLiveNormal.length : 6); trackBy: trackByOddIdx"
                 (click)="onSelectPair.emit(p)"
                 class="bg-slate-900/60 border border-slate-700/50 rounded-xl p-3 cursor-pointer hover:border-slate-500/50 hover:bg-slate-800/50 transition-all group">
              <p class="text-xs text-slate-400 uppercase font-bold truncate">{{ p.casaA }} vs {{ p.casaB }}</p>
              <p class="text-sm font-bold text-white truncate mt-0.5">{{ p.eventoDisplay || p.evento }}</p>
              <p class="text-xs text-slate-500 truncate mt-0.5">{{ p.mercado }}</p>
            </div>
            <div *ngIf="pairsPreLiveNormal.length > 6 && !showPreLiveNormal"
                 (click)="showPreLiveNormal = true"
                 class="bg-slate-900/30 border border-dashed border-slate-700/50 rounded-xl p-3 flex items-center justify-center cursor-pointer hover:border-emerald-500/50 hover:bg-slate-800/30 transition-all group">
              <span class="text-2xl font-black text-emerald-500 group-hover:scale-110 transition-transform">+{{ pairsPreLiveNormal.length - 6 }}</span>
            </div>
          </div>
          <button *ngIf="showPreLiveNormal" (click)="showPreLiveNormal = false"
                  class="mt-2 text-xs text-slate-500 hover:text-slate-300 uppercase font-bold transition-colors">&Delta; Colapsar</button>
          <div *ngIf="pairsPreLiveSurebets.length === 0 && pairsPreLiveNormal.length === 0 && totalOdds > 0"
               class="bg-slate-900/40 border border-slate-700/60 rounded-2xl p-8 text-center">
            <p class="text-slate-500 text-base">No hay matches Pre-Live entre casas.</p>
          </div>
        </div>

        <div *ngIf="preLiveFilter !== 'pre_live'" class="space-y-2 mt-6">
          <h3 class="text-amber-400 font-black uppercase text-sm mb-3 tracking-widest flex items-center gap-2">
            En Vivo
            <span class="text-xs text-slate-500 font-normal">({{ pairsLiveSurebets.length + pairsLiveNormal.length }} matches)</span>
          </h3>
          <div *ngIf="pairsLiveSurebets.length > 0" class="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
            <app-pair-card
              *ngFor="let p of pairsLiveSurebets; trackBy: trackByOddIdx"
              [pair]="p"
              [colorCasaA]="houseColors[p.casaA] || '#64748b'"
              [colorCasaB]="houseColors[p.casaB] || '#64748b'"
              (onSelect)="onSelectPair.emit($event)">
            </app-pair-card>
          </div>
          <div *ngIf="pairsLiveNormal.length > 0" class="grid grid-cols-2 gap-3">
            <div *ngFor="let p of pairsLiveNormal.slice(0, showLiveNormal ? pairsLiveNormal.length : 6); trackBy: trackByOddIdx"
                 (click)="onSelectPair.emit(p)"
                 class="bg-slate-900/60 border border-slate-700/50 rounded-xl p-3 cursor-pointer hover:border-slate-500/50 hover:bg-slate-800/50 transition-all group">
              <p class="text-xs text-slate-400 uppercase font-bold truncate">{{ p.casaA }} vs {{ p.casaB }}</p>
              <p class="text-sm font-bold text-white truncate mt-0.5">{{ p.eventoDisplay || p.evento }}</p>
              <p class="text-xs text-slate-500 truncate mt-0.5">{{ p.mercado }}</p>
            </div>
            <div *ngIf="pairsLiveNormal.length > 6 && !showLiveNormal"
                 (click)="showLiveNormal = true"
                 class="bg-slate-900/30 border border-dashed border-slate-700/50 rounded-xl p-3 flex items-center justify-center cursor-pointer hover:border-emerald-500/50 hover:bg-slate-800/30 transition-all group">
              <span class="text-2xl font-black text-emerald-500 group-hover:scale-110 transition-transform">+{{ pairsLiveNormal.length - 6 }}</span>
            </div>
          </div>
          <button *ngIf="showLiveNormal" (click)="showLiveNormal = false"
                  class="mt-2 text-xs text-slate-500 hover:text-slate-300 uppercase font-bold transition-colors">&Delta; Colapsar</button>
          <div *ngIf="pairsLiveSurebets.length === 0 && pairsLiveNormal.length === 0 && totalOdds > 0"
               class="bg-slate-900/40 border border-slate-700/60 rounded-2xl p-8 text-center">
            <p class="text-slate-500 text-base">No hay matches En Vivo entre casas.</p>
          </div>
        </div>

        <div *ngIf="casasConOdds.length > 0">
          <h3 class="text-emerald-400 font-black uppercase text-sm mb-4 tracking-widest">Desglose por Casa</h3>
          <div class="space-y-3">
            <div *ngFor="let casa of casasConOdds; trackBy: trackByOddIdx"
                 class="rounded-xl border border-slate-800 overflow-hidden bg-slate-900/20 shadow-lg">
              <button (click)="toggleCasa(casa.nombre)"
                      class="w-full flex items-center justify-between p-4 bg-slate-900/80 hover:bg-slate-800/80 transition-colors border-b border-slate-800">
                <div class="flex items-center gap-3">
                  <span class="text-base font-black uppercase tracking-wider"
                        [style.color]="houseColors[casa.nombre] || '#64748b'">{{ casa.nombre }}</span>
                  <span class="text-xs px-3 py-1 rounded-full font-bold border border-current/30"
                        [style.color]="houseColors[casa.nombre] || '#64748b'"
                        [style.borderColor]="(houseColors[casa.nombre] || '#64748b')+'30'">{{ casa.grupos.length }} mercados</span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-xs text-slate-500">{{ casa.eventos }} eventos</span>
                  <span class="text-slate-500 transition-transform duration-200" [class.rotate-180]="casasExpandidas[casa.nombre]">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
                  </span>
                </div>
              </button>
              <div *ngIf="casasExpandidas[casa.nombre]" class="p-4 space-y-3 transition-all">
                <div *ngFor="let grupo of getVisibleGrupos(casa.nombre, casa.grupos); trackBy: trackByGrupo" class="rounded-lg border border-slate-800/50 bg-slate-950/20 overflow-hidden">
                  <div class="flex items-center justify-between px-4 py-3 bg-slate-900/60 border-b border-slate-800/50">
                    <p class="text-sm font-bold text-white truncate">{{ grupo.evento }}</p>
                    <p class="text-xs text-emerald-500 font-black uppercase tracking-widest ml-2 flex-shrink-0">{{ grupo.mercado }}</p>
                  </div>
                  <div class="flex flex-wrap gap-2 p-3">
                    <div *ngFor="let sel of grupo.selecciones; trackBy: trackBySel" class="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 flex items-center gap-2"
                         (click)="onSelectSelection.emit({ casa: casa.nombre, grupo, sel })">
                      <span class="text-xs text-slate-200">{{ sel.seleccion }}</span>
                      <span class="text-sm font-black font-mono text-emerald-400">{{ sel.cuota | number:'1.2-2' }}</span>
                    </div>
                    <div *ngIf="grupo.selecciones.length === 0" class="text-xs text-slate-600 italic py-1">Sin selecciones</div>
                  </div>
                </div>
                <button *ngIf="casa.grupos.length > (expandedCasasGrupos[casa.nombre] || 8)"
                        (click)="showMoreGrupos(casa.nombre, casa.grupos.length)"
                        class="w-full text-center text-[10px] text-emerald-500 hover:text-emerald-400 uppercase font-black tracking-widest py-2 border border-dashed border-emerald-800/50 rounded-lg hover:border-emerald-500/50 transition-all">
                  + Ver más mercados ({{ casa.grupos.length - (expandedCasasGrupos[casa.nombre] || 8) }} restantes)
                </button>
                <div *ngIf="casa.grupos.length === 0" class="text-xs text-slate-600 italic py-2 text-center">Sin datos de mercados</div>
              </div>
            </div>
          </div>
        </div>

        <ng-template #emptyScan>
          <div class="p-20 text-center bg-slate-900/10 rounded-xl border border-slate-800">
            <p class="text-slate-600 font-medium italic uppercase text-[10px] tracking-widest">Esperando datos de las casas...</p>
          </div>
        </ng-template>
      </div>
      <div class="lg:col-span-4 space-y-4">
        <div *ngIf="selectedGroup"
             class="bg-slate-900/40 p-6 rounded-xl border border-blue-500/30 backdrop-blur">
          <h3 class="text-blue-400 font-black uppercase text-[11px] mb-4 tracking-widest">Comparar Selecciones</h3>
          <p class="text-xs text-slate-400 mb-3">{{ selectedGroup.evento }} - {{ selectedGroup.mercado }}</p>
          <div class="space-y-3">
            <div *ngFor="let entry of objectKeys(selectedGroup.casas)">
              <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">{{ entry }}</label>
              <select [(ngModel)]="selectedCasaSelections[entry]"
                      (change)="onSelectionsChange.emit({ group: selectedGroup, selections: selectedCasaSelections })"
                      class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
                <option value="">-- Seleccionar --</option>
                <option *ngFor="let sel of selectedGroup.casas[entry]" [ngValue]="sel">
                  {{ sel.seleccion }} &#64; {{ sel.cuota | number:'1.2-2' }}
                </option>
              </select>
            </div>
            <button (click)="onCalculate.emit()"
                    class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded text-xs uppercase transition-all mt-2"
                    [disabled]="!readyToCalculate()">
              Calcular Surebet
            </button>
          </div>
        </div>
        <div *ngIf="selectedPair && selectedPair.cuotaA && selectedPair.cuotaB"
             class="bg-slate-900/40 p-4 rounded-xl border border-blue-500/30 backdrop-blur mt-3">
          <h3 class="text-blue-400 font-black uppercase text-[10px] mb-3 tracking-widest">Resultado</h3>
          <app-calculator [data]="selectedPair"></app-calculator>
        </div>
        <div *ngIf="teamMappingsList.length > 0"
             class="bg-slate-900/40 p-4 rounded-xl border border-slate-700/30 backdrop-blur mt-3">
          <button (click)="showTeamMappings = !showTeamMappings"
                  class="w-full flex items-center justify-between text-slate-500 hover:text-slate-300 transition-colors">
            <span class="text-[9px] uppercase font-black tracking-widest">Variantes Aprendidas ({{ teamMappingsList.length }})</span>
            <svg class="w-3 h-3 transition-transform duration-200" [class.rotate-180]="showTeamMappings" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
          <div *ngIf="showTeamMappings" class="mt-3 space-y-1 max-h-48 overflow-y-auto">
            <div *ngFor="let m of teamMappingsList.slice(0, 50)"
                 class="text-[9px] bg-slate-950/50 rounded p-1.5 border border-slate-800">
              <span class="text-emerald-400 font-bold">{{ m.original_name }}</span>
              <span class="text-slate-600 mx-1">→</span>
              <span class="text-slate-400">{{ m.casa }} ({{ m.count }}x)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class ScannerSectionComponent {
  @Input() preLiveFilter: 'pre_live' | 'live' | 'all' = 'pre_live';
  @Input() pairsPreLiveSurebets: any[] = [];
  @Input() pairsPreLiveNormal: any[] = [];
  @Input() pairsLiveSurebets: any[] = [];
  @Input() pairsLiveNormal: any[] = [];
  @Input() preLiveCount: number = 0;
  @Input() liveCount: number = 0;
  @Input() totalOdds: number = 0;
  @Input() casasConOdds: any[] = [];
  @Input() selectedGroup: any = null;
  @Input() selectedPair: any = null;
  @Input() teamMappingsList: any[] = [];
  @Input() houseColors: Record<string, string> = {};

  @Output() onFilterChange = new EventEmitter<'pre_live' | 'live' | 'all'>();
  @Output() onSelectPair = new EventEmitter<any>();
  @Output() onSelectSelection = new EventEmitter<any>();
  @Output() onSelectionsChange = new EventEmitter<any>();
  @Output() onCalculate = new EventEmitter<void>();

  showPreLiveNormal = false;
  showLiveNormal = false;
  showTeamMappings = false;
  casasExpandidas: Record<string, boolean> = {};
  selectedCasaSelections: any = {};
  expandedCasasGrupos: Record<string, number> = {};

  objectKeys(obj: any): string[] {
    return obj ? Object.keys(obj) : [];
  }

  toggleCasa(nombre: string) {
    this.casasExpandidas[nombre] = !this.casasExpandidas[nombre];
  }

  trackByOddIdx(index: number): number { return index; }
  trackByGrupo(index: number, g: any): string { return g.evento + '|' + g.mercado; }
  trackBySel(index: number, s: any): string { return s.seleccion + '|' + s.cuota; }

  getVisibleGrupos(casaNombre: string, grupos: any[]): any[] {
    const limit = this.expandedCasasGrupos[casaNombre] || 8;
    return grupos.slice(0, limit);
  }

  showMoreGrupos(casaNombre: string, total: number) {
    const current = this.expandedCasasGrupos[casaNombre] || 8;
    this.expandedCasasGrupos[casaNombre] = Math.min(current + 20, total);
  }

  readyToCalculate(): boolean {
    if (!this.selectedGroup) return false;
    const entries = Object.keys(this.selectedGroup.casas);
    const selectedCount = entries.filter((k: string) => this.selectedCasaSelections?.[k]).length;
    return selectedCount >= 2;
  }
}
