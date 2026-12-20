import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-pair-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div [class]="esSurebet
      ? 'bg-gradient-to-br from-rose-950/80 to-slate-900 border border-rose-500/60 rounded-xl p-3 cursor-pointer hover:border-rose-400 hover:bg-rose-950/90 transition-all shadow-md group'
      : 'bg-gradient-to-br from-slate-900/90 to-slate-800/80 border border-slate-700/60 hover:border-emerald-500/50 hover:bg-slate-800 rounded-xl p-3 cursor-pointer transition-all shadow-sm group'"
      (click)="onSelect.emit(pair)">
      <div class="flex justify-between items-start mb-2">
        <div class="min-w-0 flex-1 mr-1">
          <p class="font-bold text-white text-xs truncate group-hover:text-emerald-300 transition-colors" [title]="evento">{{ evento }}</p>
          <p class="text-[10px] text-slate-400 truncate mt-0.5" [title]="mercado">{{ mercado }}</p>
        </div>
        <span *ngIf="esSurebet"
              class="text-[9px] bg-rose-500/20 text-rose-400 px-1.5 py-0.5 rounded font-black ml-1 flex-shrink-0 font-mono">
          +{{ roi }}%
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div class="bg-slate-950/70 border border-slate-800/80 rounded-lg p-2 text-center">
          <p [style.color]="colorCasaA" class="text-[10px] uppercase font-black truncate tracking-wide mb-0.5">{{ casaA }}</p>
          <p class="text-base font-black text-emerald-400 font-mono">{{ cuotaA | number:'1.2-2' }}</p>
          <p class="text-[10px] text-slate-400 mt-0.5 truncate" [title]="seleccion1">{{ seleccion1 }}</p>
        </div>
        <div class="bg-slate-950/70 border border-slate-800/80 rounded-lg p-2 text-center">
          <p [style.color]="colorCasaB" class="text-[10px] uppercase font-black truncate tracking-wide mb-0.5">{{ casaB }}</p>
          <p class="text-base font-black text-emerald-400 font-mono">{{ cuotaB | number:'1.2-2' }}</p>
          <p class="text-[10px] text-slate-400 mt-0.5 truncate" [title]="seleccion2">{{ seleccion2 }}</p>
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
