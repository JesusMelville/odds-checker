import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PairCardComponent } from '../../atoms/pair-card/pair-card.component';
import { CalculatorComponent } from '../../molecules/calculator/calculator.component';

@Component({
  selector: 'app-pairs-list-section',
  standalone: true,
  imports: [CommonModule, PairCardComponent, CalculatorComponent],
  template: `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div class="lg:col-span-8">
        <h3 class="text-emerald-400 font-black uppercase text-sm mb-4 tracking-widest">Matches entre Casas</h3>
        <div *ngIf="pairs.length > 0; else noPairs" class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <app-pair-card
            *ngFor="let p of pairs"
            [pair]="p"
            [colorCasaA]="houseColors[p.casaA] || '#64748b'"
            [colorCasaB]="houseColors[p.casaB] || '#64748b'"
            (onSelect)="onSelectPair.emit($event)">
          </app-pair-card>
        </div>
        <ng-template #noPairs>
          <div class="bg-slate-900/40 border border-slate-700/60 rounded-2xl p-10 text-center">
            <p class="text-slate-500 text-base">No hay matches. Se necesitan 2+ casas con el mismo evento.</p>
          </div>
        </ng-template>
      </div>
      <div class="lg:col-span-4 space-y-4">
        <div *ngIf="selectedPair && selectedPair.cuotaA && selectedPair.cuotaB"
             class="bg-slate-900/40 p-4 rounded-xl border border-blue-500/30 backdrop-blur">
          <h3 class="text-blue-400 font-black uppercase text-[10px] mb-3 tracking-widest">Calcular Surebet Manual</h3>
          <app-calculator [data]="selectedPair"></app-calculator>
        </div>
        <div *ngIf="!selectedPair || !selectedPair.cuotaA || !selectedPair.cuotaB"
             class="bg-slate-900/40 p-6 rounded-xl border border-slate-700/30 backdrop-blur">
          <p class="text-slate-500 text-sm italic">Selecciona un match para calcular surebet...</p>
        </div>
      </div>
    </div>
  `
})
export class PairsListSectionComponent {
  @Input() pairs: any[] = [];
  @Input() selectedPair: any = null;
  @Input() houseColors: Record<string, string> = {};
  @Output() onSelectPair = new EventEmitter<any>();
}
