import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-surebet-card',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="bg-gradient-to-br from-slate-900 to-slate-800 border border-emerald-500/30 rounded-xl p-5 hover:border-emerald-500/60 transition-all shadow-lg shadow-emerald-500/5">
      <!-- Header: Evento y ROI (click to expand) -->
      <div class="flex justify-between items-start mb-4 cursor-pointer" (click)="expandido = !expandido">
        <div class="min-w-0 flex-1 mr-3">
          <h3 class="font-black text-white text-lg leading-tight">{{ surebet.evento }}</h3>
          <p class="text-xs text-slate-400 uppercase font-semibold mt-0.5">{{ surebet.mercado }}</p>
        </div>
        <div class="text-right flex-shrink-0">
          <span class="inline-block px-3 py-1.5 rounded-lg text-sm font-black tracking-wide" [class]="roiColorClass()">
            {{ surebet.roi_porcentaje }}% ROI
          </span>
          <p class="text-[11px] text-slate-500 mt-1 font-mono">∑ {{ surebet.suma_inversas }}</p>
        </div>
      </div>

      <!-- Casas y Cuotas (always visible) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div class="bg-slate-950/60 border border-slate-700/80 rounded-xl p-3">
          <p class="text-xs text-slate-400 uppercase font-bold truncate mb-1">{{ surebet.casa_a }}</p>
          <p class="text-2xl md:text-3xl font-black text-emerald-400 font-mono tracking-tight">{{ surebet.cuota_a | number:'1.2-2' }}</p>
          <p class="text-sm text-white break-words mt-1 font-medium">{{ surebet.seleccion_a }}</p>
        </div>
        <div class="bg-slate-950/60 border border-slate-700/80 rounded-xl p-3">
          <p class="text-xs text-slate-400 uppercase font-bold truncate mb-1">{{ surebet.casa_b }}</p>
          <p class="text-2xl md:text-3xl font-black text-emerald-400 font-mono tracking-tight">{{ surebet.cuota_b | number:'1.2-2' }}</p>
          <p class="text-sm text-white break-words mt-1 font-medium">{{ surebet.seleccion_b }}</p>
        </div>
      </div>

      <!-- Expanded section (only when clicked) -->
      <div *ngIf="expandido">
        <div *ngIf="surebet.alertas && surebet.alertas.length > 0" class="mb-3 bg-red-500/10 border border-red-500/30 rounded-lg p-3">
          <p class="text-xs text-red-400 uppercase font-bold mb-1">Alertas</p>
          <div *ngFor="let alerta of surebet.alertas" class="text-xs text-red-300">{{ alerta }}</div>
        </div>

        <div class="grid grid-cols-2 gap-3 mb-4 text-sm">
          <div class="bg-slate-950/50 rounded-lg p-3">
            <span class="text-slate-500 text-xs">Estado:</span>
            <p class="font-bold text-emerald-400 text-base">{{ surebet.estado | uppercase }}</p>
          </div>
          <div class="bg-slate-950/50 rounded-lg p-3">
            <span class="text-slate-500 text-xs">Seguro:</span>
            <p class="font-bold text-base" [class]="surebet.es_seguro ? 'text-emerald-400' : 'text-red-400'">
              {{ surebet.es_seguro ? 'SI' : 'NO' }}
            </p>
          </div>
        </div>

        <div class="mb-4 bg-slate-950/30 rounded-xl p-4 border border-slate-700/80">
          <label class="text-xs text-slate-400 uppercase font-bold block mb-3">Presupuesto Total (S/)</label>
          <input type="number" [(ngModel)]="presupuesto" (input)="calcularStakes()"
                 class="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white font-mono text-base focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/50 mb-4" />

          <div class="grid grid-cols-2 gap-3 mb-4">
            <div class="bg-slate-950/50 rounded-xl p-3 border border-slate-700/60">
              <label class="flex items-center gap-2 mb-2">
                <input type="checkbox" [(ngModel)]="bonoA" (change)="calcularStakes()" class="accent-emerald-500 w-4 h-4">
                <span class="text-xs text-slate-300 uppercase font-bold">Bono {{ surebet.casa_a }}</span>
              </label>
              <div class="relative" *ngIf="bonoA">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-sm">S/</span>
                <input type="number" [(ngModel)]="montoBonoA" (input)="calcularStakes()"
                       class="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 pl-8 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/50 font-mono text-sm text-white">
              </div>
            </div>
            <div class="bg-slate-950/50 rounded-xl p-3 border border-slate-700/60">
              <label class="flex items-center gap-2 mb-2">
                <input type="checkbox" [(ngModel)]="bonoB" (change)="calcularStakes()" class="accent-emerald-500 w-4 h-4">
                <span class="text-xs text-slate-300 uppercase font-bold">Bono {{ surebet.casa_b }}</span>
              </label>
              <div class="relative" *ngIf="bonoB">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500 font-bold text-sm">S/</span>
                <input type="number" [(ngModel)]="montoBonoB" (input)="calcularStakes()"
                       class="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 pl-8 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/50 font-mono text-sm text-white">
              </div>
            </div>
          </div>

          <div *ngIf="stakesCalculados && !stakesCalculados.error" class="grid grid-cols-2 gap-3">
            <div class="bg-slate-950/50 rounded-xl p-3 text-center border border-slate-700/60">
              <p class="text-xs text-slate-500 uppercase font-bold mb-1">{{ stakesCalculados.stake_a.casa }}</p>
              <p class="text-xl md:text-2xl font-black text-emerald-400 font-mono">S/ {{ stakesCalculados.stake_a.redondeado | number:'1.0-0' }}</p>
              <p class="text-xs text-slate-400 mt-1 leading-relaxed">
                <ng-container *ngIf="stakesCalculados.stake_a.bono > 0">
                  <span class="text-amber-400 font-semibold">Bono S/ {{ stakesCalculados.stake_a.bono | number:'1.0-0' }}</span><br>
                </ng-container>
                <ng-container *ngIf="stakesCalculados.stake_a.cash > 0">
                  <span class="text-slate-400">Cash S/ {{ stakesCalculados.stake_a.cash | number:'1.0-0' }}</span><br>
                </ng-container>
                <span class="text-emerald-500 font-semibold">G: +S/ {{ stakesCalculados.stake_a.ganancia | number:'1.2-2' }}</span>
              </p>
            </div>
            <div class="bg-slate-950/50 rounded-xl p-3 text-center border border-slate-700/60">
              <p class="text-xs text-slate-500 uppercase font-bold mb-1">{{ stakesCalculados.stake_b.casa }}</p>
              <p class="text-xl md:text-2xl font-black text-emerald-400 font-mono">S/ {{ stakesCalculados.stake_b.redondeado | number:'1.0-0' }}</p>
              <p class="text-xs text-slate-400 mt-1 leading-relaxed">
                <ng-container *ngIf="stakesCalculados.stake_b.bono > 0">
                  <span class="text-amber-400 font-semibold">Bono S/ {{ stakesCalculados.stake_b.bono | number:'1.0-0' }}</span><br>
                </ng-container>
                <ng-container *ngIf="stakesCalculados.stake_b.cash > 0">
                  <span class="text-slate-400">Cash S/ {{ stakesCalculados.stake_b.cash | number:'1.0-0' }}</span><br>
                </ng-container>
                <span class="text-emerald-500 font-semibold">G: +S/ {{ stakesCalculados.stake_b.ganancia | number:'1.2-2' }}</span>
              </p>
            </div>
          </div>

          <div *ngIf="stakesCalculados && stakesCalculados.error" class="mt-3 bg-red-500/10 rounded-xl p-3 text-center border border-red-500/20">
            <p class="text-sm text-red-400 font-semibold">{{ stakesCalculados.mensaje }}</p>
          </div>

          <div *ngIf="stakesCalculados && !stakesCalculados.error" class="mt-3 bg-emerald-500/10 rounded-xl p-4 text-center border border-emerald-500/20">
            <p class="text-xs text-emerald-600 uppercase font-bold tracking-wider">Ganancia Minima</p>
            <p class="text-2xl md:text-3xl font-black text-emerald-400 mt-1">+S/ {{ stakesCalculados.ganancia_minima | number:'1.2-2' }}</p>
            <p *ngIf="stakesCalculados.total_cash > 0" class="text-xs text-slate-400 mt-2">
              Tu cash: S/ {{ stakesCalculados.total_cash | number:'1.0-0' }}
            </p>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <button (click)="onApostar()" [disabled]="surebet.estado === 'apostado'"
                  class="bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-bold py-3 rounded-xl text-sm uppercase transition-all shadow-lg shadow-emerald-600/20">
            {{ surebet.estado === 'apostado' ? 'APOSTADO' : 'APOSTAR AHORA' }}
          </button>
          <button (click)="onCancel()"
                  class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold py-3 rounded-xl text-sm uppercase transition-all">
            CERRAR
          </button>
        </div>
      </div>

      <p class="text-xs text-slate-600 text-center mt-3 font-mono">
        Detectado: {{ surebet.timestamp | date:'HH:mm:ss' }}
      </p>
    </div>
  `,
  styles: [`:host { display: block; }`]
})
export class SurebetCardComponent {
  @Input() surebet: any;
  @Output() onBet = new EventEmitter<any>();
  @Output() onClose = new EventEmitter<void>();

  presupuesto: number = 200;
  stakesCalculados: any = null;
  expandido: boolean = false;
  bonoA: boolean = false;
  montoBonoA: number = 0;
  bonoB: boolean = false;
  montoBonoB: number = 0;

  roiColorClass(): string {
    const r = parseFloat(this.surebet?.roi_porcentaje) || 0;
    if (r >= 5) return 'bg-rose-500/20 text-rose-400';
    if (r >= 2) return 'bg-emerald-500/20 text-emerald-400';
    if (r >= 1) return 'bg-yellow-500/20 text-yellow-400';
    if (r >= 0) return 'bg-amber-500/20 text-amber-400';
    return 'bg-slate-500/20 text-slate-400';
  }

  calcularStakes() {
    if (!this.surebet) return;
    const ca = this.surebet.cuota_a;
    const cb = this.surebet.cuota_b;
    const ba = this.bonoA && this.montoBonoA > 0 ? this.montoBonoA : 0;
    const bb = this.bonoB && this.montoBonoB > 0 ? this.montoBonoB : 0;

    let stakeA: number, stakeB: number;
    if (ba > 0 && bb > 0) {
      stakeA = ba;
      stakeB = bb;
    } else if (ba > 0) {
      stakeA = ba;
      stakeB = (ba * ca) / cb;
    } else if (bb > 0) {
      stakeB = bb;
      stakeA = (bb * cb) / ca;
    } else {
      const denom = ca + cb;
      if (denom <= 0) return;
      stakeA = (this.presupuesto * cb) / denom;
      stakeB = (this.presupuesto * ca) / denom;
    }

    if (stakeA <= 0 || stakeB <= 0) {
      this.stakesCalculados = {
        error: true,
        mensaje: 'Bonos demasiado altos para este surebet. Reduce el monto del bono.'
      };
      return;
    }

    const stakeARedondeado = this.redondeoInteligente(stakeA);
    const stakeBRedondeado = this.redondeoInteligente(stakeB);
    const retornoA = stakeARedondeado * ca;
    const retornoB = stakeBRedondeado * cb;
    const cashA = ba > 0 ? 0 : stakeARedondeado;
    const cashB = bb > 0 ? 0 : stakeBRedondeado;
    const totalCash = cashA + cashB;
    const gananciaMinima = Math.min(retornoA, retornoB) - totalCash;

    this.stakesCalculados = {
      presupuesto_total: this.presupuesto,
      total_cash: totalCash,
      stake_a: { casa: this.surebet.casa_a, seleccion: this.surebet.seleccion_a, cuota: ca, teorico: stakeA.toFixed(2), redondeado: stakeARedondeado, ganancia: (retornoA - totalCash).toFixed(2), bono: ba, cash: cashA },
      stake_b: { casa: this.surebet.casa_b, seleccion: this.surebet.seleccion_b, cuota: cb, teorico: stakeB.toFixed(2), redondeado: stakeBRedondeado, ganancia: (retornoB - totalCash).toFixed(2), bono: bb, cash: cashB },
      ganancia_minima: gananciaMinima.toFixed(2),
      ganancia_igualitaria: ((retornoA + retornoB) / 2 - totalCash).toFixed(2),
      bono_a: ba,
      bono_b: bb
    };
  }

  private redondeoInteligente(monto: number): number {
    return monto < 100 ? Math.round(monto) : Math.round(monto / 5) * 5;
  }

  onApostar() {
    if (this.stakesCalculados) {
      this.onBet.emit({ surebet: this.surebet, stakes: this.stakesCalculados, presupuesto: this.presupuesto });
    }
  }

  onCancel() {
    this.onClose.emit();
  }
}
