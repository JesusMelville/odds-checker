import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ManualCalculatorComponent } from '../../molecules/manual-calculator/manual-calculator.component';
import { HouseStatusComponent } from '../../atoms/house-status/house-status.component';

@Component({
  selector: 'app-calculadora-section',
  standalone: true,
  imports: [CommonModule, FormsModule, ManualCalculatorComponent, HouseStatusComponent],
  template: `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div class="col-span-12 lg:col-span-8">
        <div class="bg-slate-900 p-8 rounded-2xl border border-slate-800">
          <h2 class="text-emerald-500 font-black mb-6">Calculadora Manual de Surebet</h2>
          <app-manual-calculator
            [casasDisponibles]="casasDisponibles"
            [isThreeWay]="calcValues?.isThreeWay || false"
            [prefill]="calcValues"
            (onCalculate)="onCalcValues.emit($event)">
          </app-manual-calculator>
        </div>
      </div>
      <div class="lg:col-span-4 space-y-4">
        <div *ngIf="resultado" class="bg-slate-900/40 p-6 rounded-xl border border-emerald-500/30 backdrop-blur">
          <h3 class="text-emerald-400 font-black uppercase text-[11px] mb-4 tracking-widest">Resultado</h3>
          <div class="space-y-3">
            <div class="bg-slate-950/50 rounded-lg p-4 border border-slate-700">
              <p [style.color]="houseColors[calcValues.casaA] || '#64748b'" class="text-[9px] uppercase font-bold">{{ calcValues.casaA }} ({{ calcValues.cuotaA }})</p>
              <p class="text-2xl font-black font-mono text-emerald-400">S/ {{ resultado.stakeA | number:'1.2-2' }}</p>
              <p class="text-[9px] text-slate-500">{{ calcValues.seleccionA }}</p>
            </div>
            <div class="bg-slate-950/50 rounded-lg p-4 border border-slate-700">
              <p [style.color]="houseColors[calcValues.casaB] || '#64748b'" class="text-[9px] uppercase font-bold">{{ calcValues.casaB }} ({{ calcValues.cuotaB }})</p>
              <p class="text-2xl font-black font-mono text-emerald-400">S/ {{ resultado.stakeB | number:'1.2-2' }}</p>
              <p class="text-[9px] text-slate-500">{{ calcValues.seleccionB }}</p>
            </div>
            <div *ngIf="calcValues?.isThreeWay && resultado.stakeC != null" class="bg-slate-950/50 rounded-lg p-4 border border-slate-700">
              <p [style.color]="houseColors[calcValues.casaC] || '#64748b'" class="text-[9px] uppercase font-bold">{{ calcValues.casaC }} ({{ calcValues.cuotaC }})</p>
              <p class="text-2xl font-black font-mono text-emerald-400">S/ {{ resultado.stakeC | number:'1.2-2' }}</p>
              <p class="text-[9px] text-slate-500">{{ calcValues.seleccionC }}</p>
            </div>
            <div class="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-4 text-center">
              <p class="text-[9px] text-emerald-600 uppercase font-bold tracking-widest">Inversion Total</p>
              <p class="text-xl font-black font-mono text-emerald-400">S/ {{ calcValues.montoTotal | number:'1.2-2' }}</p>
            </div>
            <div class="bg-rose-500/10 border border-rose-500/20 rounded-lg p-4 text-center">
              <p class="text-[9px] text-rose-400 uppercase font-bold tracking-widest">Retorno Asegurado</p>
              <p class="text-2xl font-black font-mono text-rose-400">+ S/ {{ resultado.retorno | number:'1.2-2' }}</p>
            </div>
            <div class="bg-blue-500/10 border border-blue-500/20 rounded-lg p-4 text-center">
              <p class="text-[9px] text-blue-400 uppercase font-bold tracking-widest">ROI</p>
              <p class="text-xl font-black font-mono" [class.text-emerald-400]="resultado.roi >= 0" [class.text-red-400]="resultado.roi < 0">{{ resultado.roi }}%</p>
            </div>
            <button (click)="onApostar.emit()" [disabled]="manualApostado"
                    class="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-black py-3 rounded text-xs uppercase transition-all tracking-widest">
              {{ manualApostado ? 'APOSTADO' : 'APOSTAR AHORA' }}
            </button>
            <p *ngIf="mensajeApuesta" class="text-[10px] text-center"
               [class.text-emerald-400]="!errorApuesta" [class.text-rose-400]="errorApuesta">{{ mensajeApuesta }}</p>
          </div>
        </div>
        <div *ngIf="!resultado" class="bg-slate-900/40 p-6 rounded-xl border border-slate-700/30 backdrop-blur">
          <p class="text-slate-500 text-sm italic">Ingresa cuotas y monto para calcular...</p>
        </div>
      </div>
    </div>
  `
})
export class CalculadoraSectionComponent {
  @Input() calcValues: any = {};
  @Input() resultado: any = null;
  @Input() manualApostado: boolean = false;
  @Input() mensajeApuesta: string = '';
  @Input() errorApuesta: boolean = false;
  @Input() casasDisponibles: string[] = [];
  @Input() houseColors: Record<string, string> = {};

  @Output() onCalcValues = new EventEmitter<any>();
  @Output() onApostar = new EventEmitter<void>();
}
