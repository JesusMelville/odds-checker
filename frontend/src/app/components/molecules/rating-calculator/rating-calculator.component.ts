import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

export type RatingType = 'rdr' | 'rdg' | 'rdb' | 'ree';

export interface RatingResult {
  payout1: number;
  payoutX: number;
  payout2: number;
  profit1: number;
  profitX: number;
  profit2: number;
  totalStake: number;
  rating: number;
}

@Component({
  selector: 'app-rating-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="bg-slate-900/80 border border-slate-700 rounded-2xl p-6 backdrop-blur-sm">
      <div class="flex items-center justify-between mb-6">
        <h3 class="text-sm font-black text-emerald-400 uppercase tracking-widest">Rating Calculator (LEV)</h3>
        <div class="flex gap-2">
          <button *ngFor="let rt of ratingTypes"
                  (click)="ratingType = rt.id; calculate()"
                  [class]="ratingType === rt.id ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'"
                  class="px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all">
            {{ rt.label }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div>
          <label class="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Cuota Local (1)</label>
          <input type="number" step="0.01" [(ngModel)]="odd1" (ngModelChange)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-emerald-400 font-mono text-sm focus:outline-none focus:border-emerald-500" />
        </div>
        <div>
          <label class="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Cuota Empate (X)</label>
          <input type="number" step="0.01" [(ngModel)]="oddX" (ngModelChange)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-amber-400 font-mono text-sm focus:outline-none focus:border-amber-500" />
        </div>
        <div>
          <label class="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Cuota Visitante (2)</label>
          <input type="number" step="0.01" [(ngModel)]="odd2" (ngModelChange)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-blue-400 font-mono text-sm focus:outline-none focus:border-blue-500" />
        </div>
        <div>
          <label class="text-[10px] text-slate-500 uppercase font-bold mb-1 block">Monto Base</label>
          <input type="number" step="0.01" [(ngModel)]="baseAmount" (ngModelChange)="calculate()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-emerald-500" />
        </div>
      </div>

      <div *ngIf="ratingType !== 'rdr'" class="mb-6 p-4 bg-slate-800/50 rounded-xl border border-slate-700/50">
        <label class="text-[10px] text-slate-500 uppercase font-bold mb-2 block">
          {{ ratingType === 'rdg' ? 'Reembolso Freebet' : ratingType === 'rdb' ? 'Reembolso Bono' : 'Reembolso' }}
        </label>
        <div class="flex items-center gap-3">
          <input type="number" step="1" [(ngModel)]="refundAmount" (ngModelChange)="calculate()"
                 class="w-32 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-emerald-500" />
          <div class="flex gap-2">
            <button *ngFor="let outcome of outcomes" (click)="toggleFreeOutcome(outcome)"
                    [class]="isFreeOutcome(outcome) ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400' : 'bg-slate-800 border-slate-700 text-slate-500'"
                    class="px-2 py-1 rounded text-[9px] font-bold border uppercase transition-all">
              {{ outcome }} Free
            </button>
          </div>
        </div>
      </div>

      <div *ngIf="result" class="space-y-4">
        <div class="grid grid-cols-3 gap-3">
          <div class="bg-cyan-500/10 border border-cyan-500/30 rounded-xl p-4 text-center">
            <p class="text-[9px] text-cyan-500 uppercase font-bold mb-1">Local (1)</p>
            <p class="text-xl font-black font-mono text-cyan-400">S/ {{ result.payout1 | number:'1.2-2' }}</p>
            <p class="text-[9px] mt-1" [class.text-emerald-400]="result.profit1 >= 0" [class.text-red-400]="result.profit1 < 0">
              {{ result.profit1 >= 0 ? '+' : '' }}{{ result.profit1 | number:'1.2-2' }}
            </p>
          </div>
          <div class="bg-purple-500/10 border border-purple-500/30 rounded-xl p-4 text-center">
            <p class="text-[9px] text-purple-500 uppercase font-bold mb-1">Empate (X)</p>
            <p class="text-xl font-black font-mono text-purple-400">S/ {{ result.payoutX | number:'1.2-2' }}</p>
            <p class="text-[9px] mt-1" [class.text-emerald-400]="result.profitX >= 0" [class.text-red-400]="result.profitX < 0">
              {{ result.profitX >= 0 ? '+' : '' }}{{ result.profitX | number:'1.2-2' }}
            </p>
          </div>
          <div class="bg-pink-500/10 border border-pink-500/30 rounded-xl p-4 text-center">
            <p class="text-[9px] text-pink-500 uppercase font-bold mb-1">Visitante (2)</p>
            <p class="text-xl font-black font-mono text-pink-400">S/ {{ result.payout2 | number:'1.2-2' }}</p>
            <p class="text-[9px] mt-1" [class.text-emerald-400]="result.profit2 >= 0" [class.text-red-400]="result.profit2 < 0">
              {{ result.profit2 >= 0 ? '+' : '' }}{{ result.profit2 | number:'1.2-2' }}
            </p>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div class="bg-slate-800/50 rounded-xl p-4 text-center border border-slate-700/50">
            <p class="text-[9px] text-slate-500 uppercase font-bold tracking-widest mb-1">Inversion Total</p>
            <p class="text-xl font-black font-mono text-white">S/ {{ result.totalStake | number:'1.2-2' }}</p>
          </div>
          <div class="rounded-xl p-4 text-center border"
               [class]="ratingBgClass">
            <p class="text-[9px] uppercase font-bold tracking-widest mb-1"
               [class]="ratingTextClass">Rating</p>
            <p class="text-3xl font-black font-mono"
               [class]="ratingTextClass">{{ result.rating }}%</p>
          </div>
        </div>

        <div class="bg-slate-800/30 rounded-xl p-4 border border-slate-700/30">
          <p class="text-[10px] text-slate-500 text-center">
            {{ ratingType === 'rdr' ? 'Dinero Real' : ratingType === 'rdg' ? 'Freebet' : ratingType === 'rdb' ? 'Dinero Bono' : 'Reembolso' }}
            — Rating >= 100% = Ganancia garantizada | Rating > 0% = Ganancia potencial con bonus
          </p>
        </div>
      </div>
    </div>
  `
})
export class RatingCalculatorComponent implements OnChanges {
  @Input() initialOdd1: number | null = null;
  @Input() initialOddX: number | null = null;
  @Input() initialOdd2: number | null = null;
  @Input() initialRatingType: RatingType = 'rdr';

  odd1: number | null = null;
  oddX: number | null = null;
  odd2: number | null = null;
  baseAmount: number = 100;
  refundAmount: number = 75;
  ratingType: RatingType = 'rdr';
  freeOutcomes: Set<string> = new Set();

  result: RatingResult | null = null;

  ratingTypes = [
    { id: 'rdr' as RatingType, label: 'Dinero Real' },
    { id: 'rdg' as RatingType, label: 'Freebet' },
    { id: 'rdb' as RatingType, label: 'Bono' },
    { id: 'ree' as RatingType, label: 'Reembolso' }
  ];

  outcomes = ['1', 'X', '2'];

  ngOnChanges(changes: SimpleChanges) {
    if (changes['initialOdd1'] && this.initialOdd1) this.odd1 = this.initialOdd1;
    if (changes['initialOddX'] && this.initialOddX) this.oddX = this.initialOddX;
    if (changes['initialOdd2'] && this.initialOdd2) this.odd2 = this.initialOdd2;
    if (changes['initialRatingType'] && this.initialRatingType) this.ratingType = this.initialRatingType;
    if (this.odd1 && this.oddX && this.odd2) this.calculate();
  }

  isFreeOutcome(outcome: string): boolean {
    return this.freeOutcomes.has(outcome);
  }

  toggleFreeOutcome(outcome: string) {
    if (this.freeOutcomes.has(outcome)) {
      this.freeOutcomes.delete(outcome);
    } else {
      this.freeOutcomes.add(outcome);
    }
    this.calculate();
  }

  calculate() {
    if (!this.odd1 || !this.oddX || !this.odd2 || this.odd1 <= 0 || this.oddX <= 0 || this.odd2 <= 0) {
      this.result = null;
      return;
    }

    const o1 = this.odd1;
    const oX = this.oddX;
    const o2 = this.odd2;
    const amount = this.baseAmount || 100;
    const refund = this.refundAmount || 0;
    const isFree1 = this.freeOutcomes.has('1');
    const isFreeX = this.freeOutcomes.has('X');
    const isFree2 = this.freeOutcomes.has('2');

    let payout1 = 0, payoutX = 0, payout2 = 0;
    let refund1 = 0, refundX = 0, refund2 = 0;

    if (this.ratingType === 'rdr') {
      payout1 = amount * o1;
      payoutX = amount * oX;
      payout2 = amount * o2;
    } else if (this.ratingType === 'rdg') {
      payout1 = isFree1 ? amount * (o1 - 1) : amount * o1;
      payoutX = isFreeX ? amount * (oX - 1) : amount * oX;
      payout2 = isFree2 ? amount * (o2 - 1) : amount * o2;
    } else if (this.ratingType === 'rdb') {
      payout1 = isFree1 ? amount * (o1 - 1) : amount * o1;
      payoutX = isFreeX ? amount * (oX - 1) : amount * oX;
      payout2 = isFree2 ? amount * (o2 - 1) : amount * o2;
    } else {
      refund1 = isFree1 ? refund : 0;
      refundX = isFreeX ? refund : 0;
      refund2 = isFree2 ? refund : 0;
      payout1 = amount * o1 + refundX + refund2;
      payoutX = amount * oX + refund1 + refund2;
      payout2 = amount * o2 + refund1 + refundX;
    }

    const totalStake = amount * 3;
    const profit1 = payout1 - totalStake;
    const profitX = payoutX - totalStake;
    const profit2 = payout2 - totalStake;
    const minProfit = Math.min(profit1, profitX, profit2);

    let rating: number;
    if (this.ratingType === 'rdg' || this.ratingType === 'rdb') {
      const freeTotal = (isFree1 ? amount : 0) + (isFreeX ? amount : 0) + (isFree2 ? amount : 0);
      if (freeTotal > 0) {
        rating = Math.round(100 * minProfit / freeTotal * 100) / 100;
      } else {
        rating = Math.round(100 * (1 + minProfit / totalStake) * 100) / 100;
      }
    } else {
      rating = Math.round(100 * (1 + minProfit / totalStake) * 100) / 100;
    }

    this.result = {
      payout1: Math.round(payout1 * 100) / 100,
      payoutX: Math.round(payoutX * 100) / 100,
      payout2: Math.round(payout2 * 100) / 100,
      profit1: Math.round(profit1 * 100) / 100,
      profitX: Math.round(profitX * 100) / 100,
      profit2: Math.round(profit2 * 100) / 100,
      totalStake: Math.round(totalStake * 100) / 100,
      rating: Math.round(rating * 100) / 100
    };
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
}
