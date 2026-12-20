import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export interface DutcherItem {
  evento: string;
  liga: string;
  fecha?: string;
  betType: string;
  bet1: string;
  bet2: string;
  bookmaker1: string;
  bookmaker2: string;
  odd1: number;
  odd2: number;
  rating: number;
  bookmaker1Url?: string;
  bookmaker2Url?: string;
}

@Component({
  selector: 'app-dutcher-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="bg-slate-900/80 border border-slate-700 rounded-2xl p-6 backdrop-blur-sm">
      <div class="flex items-center justify-between mb-6">
        <h3 class="text-sm font-black text-emerald-400 uppercase tracking-widest">Dutcher Calculator</h3>
        <button *ngIf="!isModal" (click)="reset()" class="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-400 px-3 py-1.5 rounded-lg font-bold uppercase transition-all">
          Reset
        </button>
      </div>

      <!-- Event Info -->
      <div *ngIf="item" class="mb-6 p-4 bg-slate-800/50 rounded-xl border border-slate-700/50">
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-[11px]">
          <div>
            <span class="text-slate-500 uppercase font-bold">Evento</span>
            <p class="text-white font-bold truncate">{{ item.evento }}</p>
          </div>
          <div>
            <span class="text-slate-500 uppercase font-bold">Liga</span>
            <p class="text-slate-300 font-bold">{{ item.liga }}</p>
          </div>
          <div>
            <span class="text-slate-500 uppercase font-bold">Tipo</span>
            <p class="text-cyan-400 font-bold">{{ item.betType }}</p>
          </div>
          <div>
            <span class="text-slate-500 uppercase font-bold">Fecha</span>
            <p class="text-slate-300 font-bold">{{ formatDate(item.fecha) }}</p>
          </div>
        </div>
      </div>

      <!-- Bookmaker Comparison -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <!-- Bookmaker 1 (Favor) -->
        <div class="bg-cyan-500/10 border border-cyan-500/30 rounded-xl p-5">
          <h4 class="text-[10px] text-cyan-400 uppercase font-black mb-3 tracking-widest">Favor</h4>
          <div class="space-y-3">
            <div>
              <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Casa</label>
              <input type="text" [(ngModel)]="casa1" (ngModelChange)="calculate()"
                     class="w-full bg-slate-950 border border-cyan-500/30 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-500"
                     placeholder="Ej: Betano" />
            </div>
            <div>
              <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Selección</label>
              <input type="text" [(ngModel)]="seleccion1" (ngModelChange)="calculate()"
                     class="w-full bg-slate-950 border border-cyan-500/30 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-cyan-500"
                     placeholder="Ej: Local" />
            </div>
            <div>
              <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Cuota</label>
              <input type="number" step="0.01" [(ngModel)]="odd1" (ngModelChange)="calculate()"
                     class="w-full bg-slate-950 border border-cyan-500/30 rounded-lg px-3 py-2 text-cyan-400 font-mono text-lg font-black focus:outline-none focus:border-cyan-500"
                     placeholder="0.00" />
            </div>
            <div *ngIf="result" class="text-center pt-2 border-t border-cyan-500/20">
              <p class="text-[9px] text-cyan-600 uppercase font-bold">Payout</p>
              <p class="text-xl font-black font-mono text-cyan-400">S/ {{ result.payout1 | number:'1.2-2' }}</p>
              <p class="text-[9px] mt-1" [class.text-emerald-400]="result.profit1 >= 0" [class.text-red-400]="result.profit1 < 0">
                {{ result.profit1 >= 0 ? '+' : '' }}{{ result.profit1 | number:'1.2-2' }}
              </p>
            </div>
          </div>
        </div>

        <!-- Bookmaker 2 (Contra) -->
        <div class="bg-pink-500/10 border border-pink-500/30 rounded-xl p-5">
          <h4 class="text-[10px] text-pink-400 uppercase font-black mb-3 tracking-widest">Contra</h4>
          <div class="space-y-3">
            <div>
              <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Casa</label>
              <input type="text" [(ngModel)]="casa2" (ngModelChange)="calculate()"
                     class="w-full bg-slate-950 border border-pink-500/30 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-pink-500"
                     placeholder="Ej: Stake" />
            </div>
            <div>
              <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Selección</label>
              <input type="text" [(ngModel)]="seleccion2" (ngModelChange)="calculate()"
                     class="w-full bg-slate-950 border border-pink-500/30 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-pink-500"
                     placeholder="Ej: Visitante" />
            </div>
            <div>
              <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Cuota</label>
              <input type="number" step="0.01" [(ngModel)]="odd2" (ngModelChange)="calculate()"
                     class="w-full bg-slate-950 border border-pink-500/30 rounded-lg px-3 py-2 text-pink-400 font-mono text-lg font-black focus:outline-none focus:border-pink-500"
                     placeholder="0.00" />
            </div>
            <div *ngIf="result" class="text-center pt-2 border-t border-pink-500/20">
              <p class="text-[9px] text-pink-600 uppercase font-bold">Payout</p>
              <p class="text-xl font-black font-mono text-pink-400">S/ {{ result.payout2 | number:'1.2-2' }}</p>
              <p class="text-[9px] mt-1" [class.text-emerald-400]="result.profit2 >= 0" [class.text-red-400]="result.profit2 < 0">
                {{ result.profit2 >= 0 ? '+' : '' }}{{ result.profit2 | number:'1.2-2' }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- Stake Input -->
      <div class="mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Monto Apostar en Favor</label>
          <input type="number" step="0.01" [(ngModel)]="stake1" (ngModelChange)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                 placeholder="100" />
        </div>
        <div>
          <label class="text-[9px] text-slate-500 uppercase font-bold mb-1 block">Monto Apostar en Contra</label>
          <input type="number" step="0.01" [(ngModel)]="stake2" (ngModelChange)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                 placeholder="100" />
        </div>
      </div>

      <!-- Results -->
      <div *ngIf="result" class="space-y-4">
        <div class="grid grid-cols-3 gap-3">
          <div class="bg-slate-800/50 rounded-xl p-4 text-center border border-slate-700/50">
            <p class="text-[9px] text-slate-500 uppercase font-bold mb-1">Inversión Total</p>
            <p class="text-xl font-black font-mono text-white">S/ {{ result.totalStake | number:'1.2-2' }}</p>
          </div>
          <div class="bg-slate-800/50 rounded-xl p-4 text-center border border-slate-700/50">
            <p class="text-[9px] text-slate-500 uppercase font-bold mb-1">Min Payout</p>
            <p class="text-xl font-black font-mono text-amber-400">S/ {{ result.minPayout | number:'1.2-2' }}</p>
          </div>
          <div class="rounded-xl p-4 text-center border"
               [class]="ratingBgClass">
            <p class="text-[9px] uppercase font-bold tracking-widest mb-1"
               [class]="ratingTextClass">Rating</p>
            <p class="text-3xl font-black font-mono"
               [class]="ratingTextClass">{{ result.rating }}%</p>
          </div>
        </div>

        <!-- Verdict -->
        <div class="p-4 rounded-xl border text-center"
             [class]="verdictBgClass">
          <p class="text-sm font-black" [class]="verdictTextClass">{{ verdict }}</p>
          <p class="text-[10px] mt-1 text-slate-400">{{ verdictDetail }}</p>
        </div>

        <!-- Action Buttons -->
        <div class="flex gap-3">
          <button *ngIf="item?.bookmaker1Url" (click)="openUrl(item!.bookmaker1Url!)"
                  class="flex-1 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-300 py-2 rounded-lg text-xs font-bold transition-all">
            Ir a {{ casa1 || 'Casa 1' }}
          </button>
          <button *ngIf="item?.bookmaker2Url" (click)="openUrl(item!.bookmaker2Url!)"
                  class="flex-1 bg-pink-500/20 hover:bg-pink-500/30 border border-pink-500/30 text-pink-300 py-2 rounded-lg text-xs font-bold transition-all">
            Ir a {{ casa2 || 'Casa 2' }}
          </button>
          <button (click)="onCalculate.emit(getData())"
                  class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-black uppercase transition-all">
            Calcular LEV
          </button>
        </div>
      </div>

      <!-- Empty State -->
      <div *ngIf="!result && !item" class="text-center py-8">
        <p class="text-slate-500 text-sm italic">Ingresa dos bookmakers y sus cuotas para comparar...</p>
      </div>
    </div>
  `
})
export class DutcherCalculatorComponent {
  @Input() isModal = false;
  @Input() item: DutcherItem | null = null;
  @Output() onCalculate = new EventEmitter<any>();

  casa1 = '';
  seleccion1 = '';
  odd1: number | null = null;
  casa2 = '';
  seleccion2 = '';
  odd2: number | null = null;
  stake1 = 100;
  stake2 = 100;

  result: {
    payout1: number;
    payout2: number;
    profit1: number;
    profit2: number;
    totalStake: number;
    minPayout: number;
    rating: number;
  } | null = null;

  ngOnChanges() {
    if (this.item) {
      this.casa1 = this.item.bookmaker1 || '';
      this.seleccion1 = this.item.bet1 || '';
      this.odd1 = this.item.odd1 || null;
      this.casa2 = this.item.bookmaker2 || '';
      this.seleccion2 = this.item.bet2 || '';
      this.odd2 = this.item.odd2 || null;
      this.calculate();
    }
  }

  calculate() {
    const o1 = this.odd1;
    const o2 = this.odd2;
    const s1 = this.stake1 || 100;
    const s2 = this.stake2 || 100;

    if (!o1 || !o2 || o1 <= 0 || o2 <= 0) {
      this.result = null;
      return;
    }

    const payout1 = Math.round(s1 * o1 * 100) / 100;
    const payout2 = Math.round(s2 * o2 * 100) / 100;
    const totalStake = Math.round((s1 + s2) * 100) / 100;
    const minPayout = Math.min(payout1, payout2);
    const profit1 = Math.round((payout1 - totalStake) * 100) / 100;
    const profit2 = Math.round((payout2 - totalStake) * 100) / 100;
    const rating = Math.round(100 * (1 + (minPayout - totalStake) / totalStake) * 100) / 100;

    this.result = { payout1, payout2, profit1, profit2, totalStake, minPayout, rating };
  }

  reset() {
    this.casa1 = '';
    this.seleccion1 = '';
    this.odd1 = null;
    this.casa2 = '';
    this.seleccion2 = '';
    this.odd2 = null;
    this.stake1 = 100;
    this.stake2 = 100;
    this.result = null;
  }

  getData() {
    return {
      casa1: this.casa1, seleccion1: this.seleccion1, odd1: this.odd1, stake1: this.stake1,
      casa2: this.casa2, seleccion2: this.seleccion2, odd2: this.odd2, stake2: this.stake2,
      isThreeWay: false
    };
  }

  formatDate(fecha?: string): string {
    if (!fecha) return '-';
    try {
      return new Date(fecha).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch { return fecha; }
  }

  openUrl(url: string) {
    window.open(url, '_blank');
  }

  get ratingBgClass(): string {
    if (!this.result) return 'bg-slate-800/50 border-slate-700/50';
    if (this.result.rating >= 100) return 'bg-emerald-500/15 border-emerald-500/40';
    if (this.result.rating > 0) return 'bg-yellow-500/15 border-yellow-500/40';
    return 'bg-red-500/15 border-red-500/40';
  }

  get ratingTextClass(): string {
    if (!this.result) return 'text-slate-400';
    if (this.result.rating >= 100) return 'text-emerald-400';
    if (this.result.rating > 0) return 'text-yellow-400';
    return 'text-red-400';
  }

  get verdict(): string {
    if (!this.result) return '';
    if (this.result.rating >= 100) return 'GARANTIZADO — Rating >= 100%';
    if (this.result.rating > 0) return 'POTENCIAL — Rating > 0%';
    return 'NO RENTABLE — Rating < 0%';
  }

  get verdictDetail(): string {
    if (!this.result) return '';
    if (this.result.rating >= 100) {
      const minProfit = Math.min(this.result.profit1, this.result.profit2);
      return `Ganancia mínima: S/ ${minProfit.toFixed(2)}`;
    }
    if (this.result.rating > 0) {
      return 'Posible ganancia con bonificaciones';
    }
    return 'Pérdida garantizada en esta configuración';
  }

  get verdictBgClass(): string {
    if (!this.result) return 'bg-slate-800/50 border-slate-700/50';
    if (this.result.rating >= 100) return 'bg-emerald-500/10 border border-emerald-500/30';
    if (this.result.rating > 0) return 'bg-yellow-500/10 border border-yellow-500/30';
    return 'bg-red-500/10 border border-red-500/30';
  }

  get verdictTextClass(): string {
    if (!this.result) return 'text-slate-400';
    if (this.result.rating >= 100) return 'text-emerald-400';
    if (this.result.rating > 0) return 'text-yellow-400';
    return 'text-red-400';
  }
}
