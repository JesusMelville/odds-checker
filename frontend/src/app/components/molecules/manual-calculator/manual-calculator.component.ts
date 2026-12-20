import { Component, Input, Output, EventEmitter, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-manual-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6" [class.md:grid-cols-3]="isThreeWay">
      <div class="bg-slate-800/50 rounded-xl p-5 border border-slate-700/50">
        <h3 class="text-blue-400 font-black uppercase text-[10px] mb-4 tracking-widest">Seleccion A (Local)</h3>
        <div class="space-y-3">
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Casa</label>
            <select [(ngModel)]="casaA" (change)="onChange()"
                    class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
              <option *ngFor="let c of casasDisponibles" [value]="c">{{ c }}</option>
            </select>
          </div>
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Cuota</label>
            <input type="number" step="0.01" [(ngModel)]="cuotaA" (input)="onChange()"
                   class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono text-sm focus:border-emerald-500 focus:outline-none" placeholder="2.10" />
          </div>
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Seleccion</label>
            <select [(ngModel)]="seleccionA" (change)="onCambioA()"
                    class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
              <option value="">-- Seleccionar --</option>
              <option *ngFor="let opt of seleccionOptions" [value]="opt.valor">{{ opt.label }}</option>
            </select>
          </div>
        </div>
      </div>
      <div class="bg-slate-800/50 rounded-xl p-5 border border-slate-700/50">
        <h3 class="text-amber-400 font-black uppercase text-[10px] mb-4 tracking-widest">Seleccion B (Empate)</h3>
        <div class="space-y-3">
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Casa</label>
            <select [(ngModel)]="casaB" (change)="onChange()"
                    class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
              <option *ngFor="let c of casasDisponibles" [value]="c">{{ c }}</option>
            </select>
          </div>
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Cuota</label>
            <input type="number" step="0.01" [(ngModel)]="cuotaB" (input)="onChange()"
                   class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono text-sm focus:border-emerald-500 focus:outline-none" placeholder="1.85" />
          </div>
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Seleccion</label>
            <select [(ngModel)]="seleccionB" (change)="onCambioB()"
                    class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
              <option value="">-- Seleccionar --</option>
              <option *ngFor="let opt of seleccionOptions" [value]="opt.valor">{{ opt.label }}</option>
            </select>
          </div>
        </div>
      </div>
      <div *ngIf="isThreeWay" class="bg-slate-800/50 rounded-xl p-5 border border-slate-700/50">
        <h3 class="text-purple-400 font-black uppercase text-[10px] mb-4 tracking-widest">Seleccion C (Visitante)</h3>
        <div class="space-y-3">
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Casa</label>
            <select [(ngModel)]="casaC" (change)="onChange()"
                    class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
              <option *ngFor="let c of casasDisponibles" [value]="c">{{ c }}</option>
            </select>
          </div>
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Cuota</label>
            <input type="number" step="0.01" [(ngModel)]="cuotaC" (input)="onChange()"
                   class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono text-sm focus:border-emerald-500 focus:outline-none" placeholder="3.20" />
          </div>
          <div>
            <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Seleccion</label>
            <select [(ngModel)]="seleccionC" (change)="onChange()"
                    class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
              <option value="">-- Seleccionar --</option>
              <option *ngFor="let opt of seleccionOptions" [value]="opt.valor">{{ opt.label }}</option>
            </select>
          </div>
        </div>
      </div>
    </div>
    <div class="mt-6 flex items-center gap-4">
      <div class="flex-1 bg-slate-800/30 rounded-xl p-5 border border-slate-700/50">
        <label class="text-[9px] text-slate-500 uppercase font-bold block mb-2">Monto Total a Invertir (S/)</label>
        <input type="number" [(ngModel)]="montoTotal" (input)="onChange()"
               class="w-full bg-slate-950 border border-slate-700 rounded p-3 text-white font-mono text-lg focus:border-emerald-500 focus:outline-none" />
      </div>
      <div class="flex gap-2">
        <button (click)="setThreeWay(false)" [class]="!isThreeWay ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-400'"
                class="px-4 py-3 rounded-xl text-xs font-black uppercase transition-all">2-Way</button>
        <button (click)="setThreeWay(true)" [class]="isThreeWay ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-400'"
                class="px-4 py-3 rounded-xl text-xs font-black uppercase transition-all">3-Way</button>
      </div>
    </div>
  `
})
export class ManualCalculatorComponent implements OnChanges {
  @Input() casasDisponibles: string[] = [];
  @Input() isThreeWay: boolean = false;
  @Input() prefill: any = null;
  @Output() onCalculate = new EventEmitter<any>();

  casaA: string = 'OlimpoBet';
  cuotaA: number | null = null;
  seleccionA: string = '';
  casaB: string = 'Apuesta Total';
  cuotaB: number | null = null;
  seleccionB: string = '';
  casaC: string = 'Betano';
  cuotaC: number | null = null;
  seleccionC: string = '';
  montoTotal: number = 100;

  seleccionOptions: { label: string; valor: string }[] = [];

  ngOnChanges() {
    if (!this.seleccionOptions.length) {
      this._generarSeleccionOptions();
    }
    if (this.casasDisponibles.length > 0) {
      if (this.casasDisponibles.indexOf(this.casaA) === -1) this.casaA = this.casasDisponibles[0];
      if (this.casasDisponibles.indexOf(this.casaB) === -1) this.casaB = this.casasDisponibles[Math.min(1, this.casasDisponibles.length - 1)];
      if (this.casasDisponibles.indexOf(this.casaC) === -1) this.casaC = this.casasDisponibles[Math.min(2, this.casasDisponibles.length - 1)];
    }
    if (this.prefill) {
      this.casaA = this.prefill.casaA || this.casaA;
      this.cuotaA = this.prefill.cuotaA || this.cuotaA;
      this.seleccionA = this.prefill.seleccionA || this.seleccionA;
      this.casaB = this.prefill.casaB || this.casaB;
      this.cuotaB = this.prefill.cuotaB || this.cuotaB;
      this.seleccionB = this.prefill.seleccionB || this.seleccionB;
      this.isThreeWay = this.prefill.isThreeWay || this.isThreeWay;
      if (this.isThreeWay) {
        this.casaC = this.prefill.casaC || this.casaC;
        this.cuotaC = this.prefill.cuotaC || this.cuotaC;
        this.seleccionC = this.prefill.seleccionC || this.seleccionC;
      }
      this.montoTotal = this.prefill.montoTotal || this.montoTotal;
    }
  }

  setThreeWay(val: boolean) {
    this.isThreeWay = val;
    this.onChange();
  }

  private _generarSeleccionOptions() {
    const opts: { label: string; valor: string }[] = [];
    for (let i = 0.5; i <= 20.5; i += 1.0) {
      const n = i.toFixed(1);
      opts.push({ label: `Más de ${n}`, valor: `Más de ${n}` });
      opts.push({ label: `Menos de ${n}`, valor: `Menos de ${n}` });
    }
    this.seleccionOptions = opts;
  }

  onCambioA() {
    const val = this.seleccionA;
    if (val) {
      const esMas = val.startsWith('Más');
      const num = val.match(/(\d+(?:\.\d+)?)/)?.[1];
      if (num) {
        this.seleccionB = esMas ? `Menos de ${num}` : `Más de ${num}`;
      }
    }
    this.onChange();
  }

  onCambioB() {
    const val = this.seleccionB;
    if (val) {
      const esMas = val.startsWith('Más');
      const num = val.match(/(\d+(?:\.\d+)?)/)?.[1];
      if (num) {
        this.seleccionA = esMas ? `Menos de ${num}` : `Más de ${num}`;
      }
    }
    this.onChange();
  }

  onChange() {
    const data: any = {
      casaA: this.casaA, cuotaA: this.cuotaA, seleccionA: this.seleccionA,
      casaB: this.casaB, cuotaB: this.cuotaB, seleccionB: this.seleccionB,
      montoTotal: this.montoTotal, isThreeWay: this.isThreeWay
    };
    if (this.isThreeWay) {
      data.casaC = this.casaC;
      data.cuotaC = this.cuotaC;
      data.seleccionC = this.seleccionC;
    }
    this.onCalculate.emit(data);
  }
}
