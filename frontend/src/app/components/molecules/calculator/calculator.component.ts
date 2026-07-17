import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="flex flex-wrap gap-3 text-white">
      <div class="w-full bg-slate-900/50 p-3 rounded-lg border border-slate-800">
        <label class="text-[9px] uppercase font-black text-slate-500 block mb-1.5">Inversion Total</label>
        <div class="relative">
          <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-sm">S/</span>
          <input type="number" [(ngModel)]="totalStake" (input)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded p-1.5 pl-7 focus:outline-none focus:border-emerald-500 font-mono text-base">
        </div>
      </div>

      <div class="w-full flex flex-wrap gap-3">
        <div class="flex-1 min-w-[120px] bg-slate-900/50 p-3 rounded-lg border border-slate-800">
          <p class="text-[8px] text-slate-500 uppercase font-bold truncate">{{ data?.casaA }} ({{ data?.cuotaA }})</p>
          <p class="text-base font-mono font-bold text-emerald-400">S/ {{ stakeA | number:'1.2-2' }}</p>
        </div>
        <div class="flex-1 min-w-[120px] bg-slate-900/50 p-3 rounded-lg border border-slate-800">
          <p class="text-[8px] text-slate-500 uppercase font-bold truncate">{{ data?.casaB }} ({{ data?.cuotaB }})</p>
          <p class="text-base font-mono font-bold text-emerald-400">S/ {{ stakeB | number:'1.2-2' }}</p>
        </div>
      </div>

      <div class="w-full bg-emerald-500/10 border border-emerald-500/20 p-2 rounded-md flex justify-between items-center">
        <span class="text-[10px] font-bold text-emerald-500 uppercase tracking-widest">Ganancia Asegurada</span>
        <span class="text-sm font-mono font-black"
              [class.text-emerald-400]="profit >= 0"
              [class.text-rose-400]="profit < 0">
          {{ profit >= 0 ? '+' : '' }} S/ {{ profit | number:'1.2-2' }}
        </span>
      </div>

      <div class="w-full grid grid-cols-2 gap-2">
        <div class="bg-slate-900/50 p-2 rounded border border-slate-800">
          <label class="flex items-center gap-2 mb-1">
            <input type="checkbox" [(ngModel)]="bonoA" (change)="calculate()" class="accent-emerald-500">
            <span class="text-[8px] text-slate-400 uppercase font-bold">Bono {{ data?.casaA }}</span>
          </label>
          <div class="relative" *ngIf="bonoA">
            <span class="absolute left-1.5 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-[8px]">S/</span>
            <input type="number" [(ngModel)]="montoBonoA" (input)="calculate()"
                   class="w-full bg-slate-950 border border-slate-700 rounded p-0.5 pl-4 focus:outline-none focus:border-emerald-500 font-mono text-xs">
          </div>
        </div>
        <div class="bg-slate-900/50 p-2 rounded border border-slate-800">
          <label class="flex items-center gap-2 mb-1">
            <input type="checkbox" [(ngModel)]="bonoB" (change)="calculate()" class="accent-emerald-500">
            <span class="text-[8px] text-slate-400 uppercase font-bold">Bono {{ data?.casaB }}</span>
          </label>
          <div class="relative" *ngIf="bonoB">
            <span class="absolute left-1.5 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-[8px]">S/</span>
            <input type="number" [(ngModel)]="montoBonoB" (input)="calculate()"
                   class="w-full bg-slate-950 border border-slate-700 rounded p-0.5 pl-4 focus:outline-none focus:border-emerald-500 font-mono text-xs">
          </div>
        </div>
      </div>

      <button (click)="apostar()" [disabled]="!stakeA || !stakeB || stakeA <= 0 || stakeB <= 0"
              class="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-black py-2.5 rounded text-xs uppercase transition-all tracking-widest">
        {{ apostado ? 'APOSTADO' : 'APOSTAR AHORA' }}
      </button>
      <p *ngIf="mensajeApuesta" class="text-[10px] text-center" [class.text-emerald-400]="!errorApuesta" [class.text-rose-400]="errorApuesta">{{ mensajeApuesta }}</p>
    </div>
  `
})
export class CalculatorComponent implements OnChanges {
  @Input() data: any;
  totalStake: number = 100;
  stakeA: number = 0;
  stakeB: number = 0;
  profit: number = 0;
  apostado = false;
  mensajeApuesta = '';
  errorApuesta = false;

  constructor(private http: HttpClient) {}

  ngOnChanges(changes: SimpleChanges) {
    if (changes['data']) {
      this.totalStake = 100;
      this.apostado = false;
      this.mensajeApuesta = '';
      this.calculate();
    }
  }

  bonoA: boolean = false;
  montoBonoA: number = 0;
  bonoB: boolean = false;
  montoBonoB: number = 0;

  calculate() {
    if (!this.data) return;
    const cA = this.data.cuotaA;
    const cB = this.data.cuotaB;
    const ba = this.bonoA && this.montoBonoA > 0 ? this.montoBonoA : 0;
    const bb = this.bonoB && this.montoBonoB > 0 ? this.montoBonoB : 0;

    if (ba > 0 && bb > 0) {
      this.stakeA = ba;
      this.stakeB = bb;
      const retA = this.stakeA * cA;
      const retB = this.stakeB * cB;
      this.profit = Math.min(retA, retB);
    } else if (ba > 0) {
      this.stakeA = ba;
      this.stakeB = (ba * cA) / cB;
      this.profit = this.stakeA * cA - this.stakeB;
    } else if (bb > 0) {
      this.stakeB = bb;
      this.stakeA = (bb * cB) / cA;
      this.profit = this.stakeB * cB - this.stakeA;
    } else {
      const denom = cA + cB;
      if (denom <= 0) return;
      this.stakeA = (this.totalStake * cB) / denom;
      this.stakeB = (this.totalStake * cA) / denom;
      this.profit = this.stakeA * cA - this.totalStake;
    }
    if (this.stakeA <= 0 || this.stakeB <= 0) {
      this.stakeA = 0;
      this.stakeB = 0;
      this.profit = 0;
    }
  }

  apostar() {
    if (!this.data || !this.stakeA || !this.stakeB) return;
    this.http.post(`${environment.apiUrl}/api/bets`, {
      evento: this.data.evento || 'Manual',
      mercado: this.data.mercado || '',
      casaA: this.data.casaA,
      cuotaA: this.data.cuotaA,
      seleccionA: this.data.seleccion1 || this.data.seleccionA || '',
      casaB: this.data.casaB,
      cuotaB: this.data.cuotaB,
      seleccionB: this.data.seleccion2 || this.data.seleccionB || '',
      stakeA: Math.round(this.stakeA * 100) / 100,
      stakeB: Math.round(this.stakeB * 100) / 100
    }).subscribe({
      next: () => {
        this.apostado = true;
        this.mensajeApuesta = 'Apuesta registrada en Banca';
        this.errorApuesta = false;
      },
      error: (err) => {
        this.mensajeApuesta = err.error?.error || 'Error al registrar';
        this.errorApuesta = true;
      }
    });
  }
}
