import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PairCardComponent } from '../../atoms/pair-card/pair-card.component';
import { CalculatorComponent } from '../../molecules/calculator/calculator.component';

@Component({
  selector: 'app-pairs-list-section',
  standalone: true,
  imports: [CommonModule, PairCardComponent, CalculatorComponent],
  template: `
    <div class="space-y-3.5">
      <!-- Header with counter and toggle -->
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <h3 class="text-emerald-400 font-black uppercase text-xs tracking-widest flex items-center gap-2">
            Matches entre Casas
            <span class="text-[10px] text-slate-400 bg-slate-900 border border-slate-700/60 px-2 py-0.5 rounded-full font-mono font-bold">
              {{ pairs.length }}
            </span>
          </h3>
        </div>
        <button *ngIf="pairs.length > 3" (click)="showAll = !showAll"
                class="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold uppercase transition-colors flex items-center gap-1 cursor-pointer">
          <span>{{ showAll ? '▲ Colapsar a 2x2' : 'Ver todos (' + pairs.length + ')' }}</span>
        </button>
      </div>

      <!-- 2x2 Grid or Expanded List -->
      <div *ngIf="pairs.length > 0; else noPairs">
        <!-- 2x2 Compact Grid -->
        <div *ngIf="!showAll" class="grid grid-cols-2 gap-2.5">
          <app-pair-card
            *ngFor="let p of pairs.slice(0, pairs.length > 3 ? 3 : 4); trackBy: trackByPair"
            [pair]="p"
            [colorCasaA]="houseColors[p.casaA] || '#64748b'"
            [colorCasaB]="houseColors[p.casaB] || '#64748b'"
            (onSelect)="onSelectPair.emit($event)">
          </app-pair-card>

          <!-- 4th Cell: Ver más card button if > 3 matches -->
          <div *ngIf="pairs.length > 3"
               (click)="showAll = true"
               class="bg-gradient-to-br from-slate-900/90 to-slate-950/90 border border-dashed border-emerald-500/40 hover:border-emerald-400 rounded-xl p-3 flex flex-col items-center justify-center text-center cursor-pointer group hover:bg-slate-900 transition-all shadow-md min-h-[105px]">
            <div class="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:scale-110 group-hover:bg-emerald-500 group-hover:text-slate-950 transition-all mb-1">
              <span class="text-xs font-black">+{{ pairs.length - 3 }}</span>
            </div>
            <p class="text-xs font-black text-white group-hover:text-emerald-400 uppercase tracking-wider transition-colors">Ver más</p>
            <p class="text-[9px] text-slate-500 font-medium">Matches entre casas</p>
          </div>
        </div>

        <!-- Expanded View with scroll -->
        <div *ngIf="showAll" class="space-y-2.5">
          <div class="grid grid-cols-2 gap-2.5 max-h-[500px] overflow-y-auto pr-1">
            <app-pair-card
              *ngFor="let p of pairs; trackBy: trackByPair"
              [pair]="p"
              [colorCasaA]="houseColors[p.casaA] || '#64748b'"
              [colorCasaB]="houseColors[p.casaB] || '#64748b'"
              (onSelect)="onSelectPair.emit($event)">
            </app-pair-card>
          </div>
          <button (click)="showAll = false"
                  class="w-full text-center py-2 text-xs font-bold text-slate-400 hover:text-white bg-slate-900/80 border border-slate-800 rounded-lg uppercase tracking-wider transition-all hover:bg-slate-800 cursor-pointer">
            ▲ Colapsar a 2x2
          </button>
        </div>
      </div>

      <ng-template #noPairs>
        <div class="bg-slate-900/40 border border-slate-700/60 rounded-xl p-6 text-center">
          <p class="text-slate-500 text-xs">No hay matches. Se necesitan 2+ casas con el mismo evento.</p>
        </div>
      </ng-template>

      <!-- Calculator Panel if a match is selected -->
      <div *ngIf="selectedPair && selectedPair.cuotaA && selectedPair.cuotaB"
           class="bg-slate-900/70 p-4 rounded-xl border border-blue-500/40 backdrop-blur shadow-lg">
        <div class="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-800">
          <h4 class="text-blue-400 font-black uppercase text-[11px] tracking-widest flex items-center gap-1.5">
            <span>🧮</span>
            <span>Calcular Surebet Manual</span>
          </h4>
          <button (click)="onSelectPair.emit(null)" class="text-slate-400 hover:text-white text-xs font-bold cursor-pointer">✕</button>
        </div>
        <app-calculator [data]="selectedPair"></app-calculator>
      </div>
    </div>
  `
})
export class PairsListSectionComponent {
  @Input() pairs: any[] = [];
  @Input() selectedPair: any = null;
  @Input() houseColors: Record<string, string> = {};
  @Output() onSelectPair = new EventEmitter<any>();

  showAll = false;

  trackByPair(index: number, p: any): string {
    return `${p.casaA}|${p.casaB}|${p.evento}|${p.mercado}|${p.seleccion1}|${p.seleccion2}`;
  }
}
