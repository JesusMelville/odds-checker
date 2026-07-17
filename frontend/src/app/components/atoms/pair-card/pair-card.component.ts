import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-pair-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div [class]="esSurebet
      ? 'bg-gradient-to-br from-rose-950 to-slate-900 border-2 border-rose-500/50 rounded-xl p-4 cursor-pointer hover:border-rose-400/80 transition-all shadow-lg shadow-rose-500/10'
      : 'bg-gradient-to-br from-slate-900 to-slate-800 border border-emerald-500/30 rounded-xl p-4 cursor-pointer hover:border-emerald-500/60 transition-all'"
      (click)="onSelect.emit(pair)">
      <div class="flex justify-between items-start mb-3">
        <div class="min-w-0 flex-1">
          <p class="font-black text-white text-sm truncate">{{ evento }}</p>
          <p class="text-xs text-slate-400 mt-0.5">{{ mercado }}</p>
        </div>
        <span *ngIf="esSurebet"
              class="text-xs bg-rose-500/20 text-rose-400 px-3 py-1.5 rounded-lg font-black ml-2 flex-shrink-0"
              title="Suma de inversas: {{ sumaInversas | number:'1.4-4' }}">
          +{{ roi }}% ROI
        </span>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div class="bg-slate-950/60 border border-slate-700/80 rounded-xl p-3">
          <p [style.color]="colorCasaA" class="text-xs uppercase font-bold tracking-wide">{{ casaA }}</p>
          <p class="text-2xl font-black text-emerald-400 font-mono">{{ cuotaA | number:'1.2-2' }}</p>
          <p class="text-sm text-white mt-0.5 font-medium truncate">{{ seleccion1 }}</p>
        </div>
        <div class="bg-slate-950/60 border border-slate-700/80 rounded-xl p-3">
          <p [style.color]="colorCasaB" class="text-xs uppercase font-bold tracking-wide">{{ casaB }}</p>
          <p class="text-2xl font-black text-emerald-400 font-mono">{{ cuotaB | number:'1.2-2' }}</p>
          <p class="text-sm text-white mt-0.5 font-medium truncate">{{ seleccion2 }}</p>
        </div>
      </div>
    </div>
  `
})
export class PairCardComponent {
  @Input() pair: any = {};
  @Input() evento: string = '';
  @Input() mercado: string = '';
  @Input() casaA: string = '';
  @Input() cuotaA: number = 0;
  @Input() seleccion1: string = '';
  @Input() casaB: string = '';
  @Input() cuotaB: number = 0;
  @Input() seleccion2: string = '';
  @Input() roi: number = 0;
  @Input() sumaInversas: number = 0;
  @Input() esSurebet: boolean = false;
  @Input() colorCasaA: string = '#64748b';
  @Input() colorCasaB: string = '#64748b';
  @Output() onSelect = new EventEmitter<any>();

  ngOnInit() {
    if (this.pair && Object.keys(this.pair).length > 0) {
      this.evento = this.evento || this.pair.eventoDisplay || this.pair.evento;
      this.mercado = this.mercado || this.pair.mercado;
      this.casaA = this.casaA || this.pair.casaA;
      this.cuotaA = this.cuotaA || this.pair.cuotaA;
      this.seleccion1 = this.seleccion1 || this.pair.seleccion1;
      this.casaB = this.casaB || this.pair.casaB;
      this.cuotaB = this.cuotaB || this.pair.cuotaB;
      this.seleccion2 = this.seleccion2 || this.pair.seleccion2;
      this.roi = this.roi ?? this.pair.roi;
      this.sumaInversas = this.sumaInversas || this.pair.suma_inversas;
      this.esSurebet = this.esSurebet ?? this.pair.esSurebet;
    }
  }
}
