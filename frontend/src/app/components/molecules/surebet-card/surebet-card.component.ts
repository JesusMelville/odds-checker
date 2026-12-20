import { Component, Input, Output, EventEmitter, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-surebet-card',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="bg-gradient-to-br from-slate-900 to-slate-800 border rounded-xl p-5 transition-all shadow-lg"
         [class]="corrigiendo ? 'border-amber-500/60 shadow-amber-500/10' : expandido ? 'border-emerald-500/60 shadow-emerald-500/10' : 'border-emerald-500/30 hover:border-emerald-500/60 shadow-emerald-500/5'">
      <!-- Header: Evento y ROI (click to expand) -->
      <div class="flex justify-between items-start mb-3 cursor-pointer" (click)="expandido = !expandido">
        <div class="min-w-0 flex-1 mr-3">
          <h3 class="font-black text-white text-lg leading-tight">{{ surebet.evento }}</h3>
          <p class="text-xs text-slate-400 uppercase font-semibold mt-0.5">{{ surebet.mercado }}</p>
          <div *ngIf="esRiesgoVoid()" class="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 text-[11px] font-bold rounded-lg bg-red-500/20 text-red-400 border border-red-500/40">
            <span>⚠️</span>
            <span>Riesgo de Anulación (Probable Error de Casa)</span>
          </div>
          <span *ngIf="corregido" class="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 cursor-pointer hover:bg-amber-500/30" (click)="limpiarCorreccion($event)" title="Clic para restaurar cuotas originales">
            Corregida manualmente &#10005;
          </span>
        </div>
        <div class="text-right flex-shrink-0">
          <span class="inline-block px-3 py-1.5 rounded-lg text-sm font-black tracking-wide" [class]="roiColorClass()">
            {{ roiDisplay }}% ROI
          </span>
          <p class="text-[11px] text-slate-500 mt-1 font-mono">∑ {{ sumaDisplay }}</p>
        </div>
      </div>

      <!-- Casas y Cuotas (always visible - 2-Way) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <!-- Casa A (Opción 1) -->
        <div class="bg-slate-950/60 border rounded-xl p-3 relative"
             [class]="corrigiendo ? 'border-amber-500/50' : 'border-slate-700/80'">
          <div class="flex items-center justify-between mb-1">
            <p class="text-xs text-slate-400 uppercase font-bold truncate">{{ surebet.casa_a }}</p>
            <a [href]="getHouseUrl(surebet.casa_a)" target="_blank" rel="noopener noreferrer"
               (click)="$event.stopPropagation()"
               class="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold uppercase flex items-center gap-1 hover:underline">
              <span>Abrir</span> ↗
            </a>
          </div>
          <div *ngIf="!corrigiendo">
            <p class="text-2xl md:text-3xl font-black text-emerald-400 font-mono tracking-tight">
              {{ surebet.cuota_a | number:'1.2-2' }}
            </p>
          </div>
          <div *ngIf="corrigiendo" class="flex items-center gap-2">
            <input type="number" step="0.01" [(ngModel)]="cuotaAEdit"
                   class="w-24 bg-slate-950 border border-amber-500/50 rounded-lg p-2 text-amber-400 font-mono text-xl font-black focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/50" />
            <span class="text-[10px] text-amber-500/60 line-through font-mono">{{ surebet.cuota_a | number:'1.2-2' }}</span>
          </div>
          <p class="text-sm text-white break-words mt-1 font-medium">{{ surebet.seleccion_a }}</p>
        </div>

        <!-- Casa B (Opción 2) -->
        <div class="bg-slate-950/60 border rounded-xl p-3 relative"
             [class]="corrigiendo ? 'border-amber-500/50' : 'border-slate-700/80'">
          <div class="flex items-center justify-between mb-1">
            <p class="text-xs text-slate-400 uppercase font-bold truncate">{{ surebet.casa_b }}</p>
            <a [href]="getHouseUrl(surebet.casa_b)" target="_blank" rel="noopener noreferrer"
               (click)="$event.stopPropagation()"
               class="text-[10px] text-emerald-400 hover:text-emerald-300 font-bold uppercase flex items-center gap-1 hover:underline">
              <span>Abrir</span> ↗
            </a>
          </div>
          <div *ngIf="!corrigiendo">
            <p class="text-2xl md:text-3xl font-black text-emerald-400 font-mono tracking-tight">
              {{ surebet.cuota_b | number:'1.2-2' }}
            </p>
          </div>
          <div *ngIf="corrigiendo" class="flex items-center gap-2">
            <input type="number" step="0.01" [(ngModel)]="cuotaBEdit"
                   class="w-24 bg-slate-950 border border-amber-500/50 rounded-lg p-2 text-amber-400 font-mono text-xl font-black focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/50" />
            <span class="text-[10px] text-amber-500/60 line-through font-mono">{{ surebet.cuota_b | number:'1.2-2' }}</span>
          </div>
          <p class="text-sm text-white break-words mt-1 font-medium">{{ surebet.seleccion_b }}</p>
        </div>
      </div>

      <!-- Correction action bar (always visible when expanded) -->
      <div *ngIf="expandido && !corrigiendo" class="mb-4">
        <button (click)="iniciarCorreccion($event)"
                class="w-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 hover:border-amber-500/50 text-amber-400 font-bold py-2 rounded-lg text-xs uppercase transition-all flex items-center justify-center gap-2">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
          Corregir cuotas
        </button>
      </div>

      <!-- Correction save/cancel bar -->
      <div *ngIf="corrigiendo" class="mb-4 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
        <p class="text-xs text-amber-400 uppercase font-bold mb-2">Corregir cuotas manualmente</p>
        <div class="grid grid-cols-2 gap-3 mb-3">
          <div>
            <label class="text-[10px] text-slate-500 uppercase">{{ surebet.casa_a }}</label>
            <div class="flex items-center gap-1">
              <input type="number" step="0.01" [(ngModel)]="cuotaAEdit"
                     class="w-full bg-slate-950 border border-amber-500/50 rounded-lg p-2 text-white font-mono text-sm focus:outline-none focus:border-amber-400" />
            </div>
          </div>
          <div>
            <label class="text-[10px] text-slate-500 uppercase">{{ surebet.casa_b }}</label>
            <div class="flex items-center gap-1">
              <input type="number" step="0.01" [(ngModel)]="cuotaBEdit"
                     class="w-full bg-slate-950 border border-amber-500/50 rounded-lg p-2 text-white font-mono text-sm focus:outline-none focus:border-amber-400" />
            </div>
          </div>
        </div>
        <p class="text-[11px] text-slate-400 mb-2" *ngIf="roiCorregido !== null">
          ROI con corrección: <span class="font-bold" [class]="roiCorregido >= 0 ? 'text-emerald-400' : 'text-red-400'">{{ roiCorregido }}%</span>
          <span *ngIf="roiCorregido !== roiOriginal" class="text-slate-500 ml-1">(era {{ roiOriginal }}%)</span>
        </p>
        <div class="grid grid-cols-2 gap-2">
          <button (click)="guardarCorreccion($event)"
                  class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-lg text-xs uppercase transition-all">
            Guardar
          </button>
          <button (click)="cancelarCorreccion($event)"
                  class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold py-2 rounded-lg text-xs uppercase transition-all">
            Cancelar
          </button>
        </div>
      </div>

      <!-- Expanded section (only when clicked) -->
      <div *ngIf="expandido && !corrigiendo">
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

      <!-- Freshness Badge & Timestamp -->
      <div class="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-800/80 text-xs font-mono">
        <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all"
             [ngClass]="freshnessBadgeClass()">
          <span class="w-1.5 h-1.5 rounded-full" [ngClass]="freshnessDotClass()"></span>
          <span>{{ freshnessText }}</span>
        </div>
        <span class="text-slate-500 text-[10px]">Detectado: {{ getLocalTimestamp() }}</span>
      </div>
    </div>
  `,
  styles: [`:host { display: block; }`]
})
export class SurebetCardComponent implements OnInit, OnDestroy {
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

  corrigiendo: boolean = false;
  cuotaAEdit: number = 0;
  cuotaBEdit: number = 0;
  corregido: boolean = false;
  cuotaACorregida: number | null = null;
  cuotaBCorregida: number | null = null;
  origCuotaA: number = 0;
  origCuotaB: number = 0;

  freshnessSeconds: number = 0;
  freshnessText: string = 'Reciente';
  private freshnessInterval: any;

  ngOnInit() {
    this.updateFreshness();
    this.freshnessInterval = setInterval(() => this.updateFreshness(), 3000);

    const key = this.correctionKey();
    const saved = localStorage.getItem(key);
    if (saved) {
      try {
        const data = JSON.parse(saved);
        this.corregido = true;
        this.cuotaACorregida = data.cuota_a;
        this.cuotaBCorregida = data.cuota_b;
        this.origCuotaA = data.orig_a || this.surebet.cuota_a;
        this.origCuotaB = data.orig_b || this.surebet.cuota_b;
        this.surebet.cuota_a = data.cuota_a;
        this.surebet.cuota_b = data.cuota_b;
        this.recalcularROI();
      } catch {}
    } else {
      this.origCuotaA = this.surebet.cuota_a;
      this.origCuotaB = this.surebet.cuota_b;
    }
  }

  ngOnDestroy() {
    if (this.freshnessInterval) {
      clearInterval(this.freshnessInterval);
    }
  }

  private correctionKey(): string {
    return `sb_corr_${this.surebet.evento}_${this.surebet.mercado}_${this.surebet.casa_a}_${this.surebet.casa_b}`;
  }

  get roiDisplay(): number {
    return parseFloat(this.surebet.roi_porcentaje) || 0;
  }

  get sumaDisplay(): number {
    return parseFloat(this.surebet.suma_inversas) || 0;
  }

  get roiOriginal(): number {
    if (this.origCuotaA <= 0 || this.origCuotaB <= 0) return 0;
    const suma = (1 / this.origCuotaA) + (1 / this.origCuotaB);
    return parseFloat(((1 - suma) * 100).toFixed(2));
  }

  get roiCorregido(): number | null {
    if (!this.corrigiendo) return null;
    const ca = this.cuotaAEdit;
    const cb = this.cuotaBEdit;
    if (ca <= 0 || cb <= 0) return null;
    const suma = (1 / ca) + (1 / cb);
    return parseFloat(((1 - suma) * 100).toFixed(2));
  }

  iniciarCorreccion(event: Event) {
    event.stopPropagation();
    this.corrigiendo = true;
    this.cuotaAEdit = this.surebet.cuota_a;
    this.cuotaBEdit = this.surebet.cuota_b;
  }

  cancelarCorreccion(event: Event) {
    event.stopPropagation();
    this.corrigiendo = false;
  }

  guardarCorreccion(event: Event) {
    event.stopPropagation();
    if (this.cuotaAEdit <= 0 || this.cuotaBEdit <= 0) return;
    this.surebet.cuota_a = this.cuotaAEdit;
    this.surebet.cuota_b = this.cuotaBEdit;
    localStorage.setItem(this.correctionKey(), JSON.stringify({
      cuota_a: this.cuotaAEdit,
      cuota_b: this.cuotaBEdit,
      orig_a: this.origCuotaA,
      orig_b: this.origCuotaB,
      fecha: new Date().toISOString()
    }));
    this.corregido = true;
    this.cuotaACorregida = this.cuotaAEdit;
    this.cuotaBCorregida = this.cuotaBEdit;
    this.recalcularROI();
    this.corrigiendo = false;
    this.calcularStakes();
  }

  private recalcularROI() {
    const ca = this.surebet.cuota_a;
    const cb = this.surebet.cuota_b;
    if (ca > 0 && cb > 0) {
      const suma = (1 / ca) + (1 / cb);
      this.surebet.suma_inversas = suma.toFixed(4);
      this.surebet.roi_porcentaje = ((1 - suma) * 100).toFixed(2);
    }
  }

  limpiarCorreccion(event: Event) {
    event.stopPropagation();
    const key = this.correctionKey();
    const saved = localStorage.getItem(key);
    let origA = this.origCuotaA;
    let origB = this.origCuotaB;
    if (saved) {
      try {
        const data = JSON.parse(saved);
        origA = data.orig_a || origA;
        origB = data.orig_b || origB;
      } catch {}
    }
    localStorage.removeItem(key);
    this.corregido = false;
    this.cuotaACorregida = null;
    this.cuotaBCorregida = null;
    this.surebet.cuota_a = origA;
    this.surebet.cuota_b = origB;
    this.origCuotaA = origA;
    this.origCuotaB = origB;
    this.recalcularROI();
    this.calcularStakes();
  }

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
    const cc = this.surebet.cuota_c || 0;
    const is3Way = !!this.surebet.casa_c && cc > 0;

    const ba = this.bonoA && this.montoBonoA > 0 ? this.montoBonoA : 0;
    const bb = this.bonoB && this.montoBonoB > 0 ? this.montoBonoB : 0;

    let stakeA: number, stakeB: number, stakeC: number = 0;

    if (is3Way) {
      const invA = 1 / ca;
      const invB = 1 / cb;
      const invC = 1 / cc;
      const sumInv = invA + invB + invC;
      stakeA = (this.presupuesto * invA) / sumInv;
      stakeB = (this.presupuesto * invB) / sumInv;
      stakeC = (this.presupuesto * invC) / sumInv;
    } else {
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
    }

    if (stakeA <= 0 || stakeB <= 0 || (is3Way && stakeC <= 0)) {
      this.stakesCalculados = {
        error: true,
        mensaje: 'Bonos demasiado altos para este surebet. Reduce el monto del bono.'
      };
      return;
    }

    const stakeARedondeado = this.redondeoInteligente(stakeA);
    const stakeBRedondeado = this.redondeoInteligente(stakeB);
    const stakeCRedondeado = is3Way ? this.redondeoInteligente(stakeC) : 0;
    const retornoA = stakeARedondeado * ca;
    const retornoB = stakeBRedondeado * cb;
    const retornoC = is3Way ? stakeCRedondeado * cc : Infinity;
    const cashA = ba > 0 ? 0 : stakeARedondeado;
    const cashB = bb > 0 ? 0 : stakeBRedondeado;
    const cashC = stakeCRedondeado;
    const totalCash = cashA + cashB + cashC;
    const gananciaMinima = is3Way ? Math.min(retornoA, retornoB, retornoC) - totalCash : Math.min(retornoA, retornoB) - totalCash;

    this.stakesCalculados = {
      presupuesto_total: this.presupuesto,
      total_cash: totalCash,
      stake_a: { casa: this.surebet.casa_a, seleccion: this.surebet.seleccion_a, cuota: ca, teorico: stakeA.toFixed(2), redondeado: stakeARedondeado, ganancia: (retornoA - totalCash).toFixed(2), bono: ba, cash: cashA },
      stake_b: { casa: this.surebet.casa_b, seleccion: this.surebet.seleccion_b, cuota: cb, teorico: stakeB.toFixed(2), redondeado: stakeBRedondeado, ganancia: (retornoB - totalCash).toFixed(2), bono: bb, cash: cashB },
      stake_c: is3Way ? { casa: this.surebet.casa_c, seleccion: this.surebet.seleccion_c, cuota: cc, teorico: stakeC.toFixed(2), redondeado: stakeCRedondeado, ganancia: (retornoC - totalCash).toFixed(2), bono: 0, cash: cashC } : null,
      ganancia_minima: gananciaMinima.toFixed(2),
      ganancia_igualitaria: is3Way ? ((retornoA + retornoB + retornoC) / 3 - totalCash).toFixed(2) : ((retornoA + retornoB) / 2 - totalCash).toFixed(2),
      bono_a: ba,
      bono_b: bb
    };
  }

  stealthMode = true;

  esRiesgoVoid(): boolean {
    return !!this.surebet?.riesgo_void || (parseFloat(this.surebet?.roi_porcentaje) > 25.0);
  }

  getHouseUrl(casa: string): string {
    const c = (casa || '').toLowerCase();
    if (c.includes('betano')) return 'https://www.betano.pe';
    if (c.includes('dorado')) return 'https://doradobet.com';
    if (c.includes('atlantic')) return 'https://www.casinoatlanticcity.com/apuestas-deportivas';
    if (c.includes('olimpo')) return 'https://www.olimpo.bet';
    if (c.includes('apuesta total')) return 'https://www.apuestatotal.com';
    if (c.includes('tinbet')) return 'https://tinbet.pe';
    if (c.includes('inkabet')) return 'https://inkabet.pe';
    if (c.includes('rushbet')) return 'https://www.rushbet.pe';
    if (c.includes('stake')) return 'https://stake.pe';
    if (c.includes('betsson')) return 'https://www.betsson.pe';
    if (c.includes('meridian')) return 'https://meridianbet.pe/es/apuestas/futbol';
    if (c.includes('caliente')) return 'https://sports.caliente.pe/';
    if (c.includes('bet365')) return 'https://www.bet365.com/';
    return '#';
  }

  private redondeoInteligente(monto: number): number {
    if (!this.stealthMode) return Math.round(monto * 100) / 100;
    return monto < 100 ? Math.round(monto) : Math.round(monto / 5) * 5;
  }

  getLocalTimestamp(): string {
    if (!this.surebet?.timestamp) return '';
    let ts = String(this.surebet.timestamp).trim();
    if (!ts.includes('T') && !ts.endsWith('Z')) {
      ts = ts.replace(' ', 'T') + 'Z';
    } else if (!ts.endsWith('Z') && !ts.includes('+') && !ts.includes('-')) {
      ts = ts + 'Z';
    }
    const d = new Date(ts);
    if (isNaN(d.getTime())) return String(this.surebet.timestamp);
    return d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  }

  updateFreshness() {
    if (!this.surebet?.timestamp) {
      this.freshnessText = 'En vivo';
      return;
    }
    let ts = String(this.surebet.timestamp).trim();
    if (!ts.includes('T') && !ts.endsWith('Z')) {
      ts = ts.replace(' ', 'T') + 'Z';
    } else if (!ts.endsWith('Z') && !ts.includes('+') && !ts.includes('-')) {
      ts = ts + 'Z';
    }
    const d = new Date(ts);
    if (isNaN(d.getTime())) {
      this.freshnessText = 'En vivo';
      return;
    }
    this.freshnessSeconds = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (this.freshnessSeconds < 10) {
      this.freshnessText = 'Hace segundos';
    } else if (this.freshnessSeconds < 60) {
      this.freshnessText = `Hace ${this.freshnessSeconds}s`;
    } else if (this.freshnessSeconds < 3600) {
      const mins = Math.floor(this.freshnessSeconds / 60);
      const secs = this.freshnessSeconds % 60;
      this.freshnessText = `Hace ${mins}m ${secs}s`;
    } else {
      const hours = Math.floor(this.freshnessSeconds / 3600);
      this.freshnessText = `Hace > ${hours}h`;
    }
  }

  freshnessBadgeClass(): string {
    if (this.freshnessSeconds < 30) {
      return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
    } else if (this.freshnessSeconds < 120) {
      return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
    } else {
      return 'bg-rose-500/10 text-rose-400 border-rose-500/30';
    }
  }

  freshnessDotClass(): string {
    if (this.freshnessSeconds < 30) {
      return 'bg-emerald-400 animate-pulse';
    } else if (this.freshnessSeconds < 120) {
      return 'bg-amber-400';
    } else {
      return 'bg-rose-400';
    }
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
