import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MainLayoutComponent } from '../../app/components/templates/main-layout/main-layout.component';

@Component({
  selector: 'app-analisis-page',
  standalone: true,
  imports: [CommonModule, MainLayoutComponent],
  template: `
    <app-main-layout>
      <div header class="mb-10">
        <h1 class="text-2xl font-black text-white">Analisis</h1>
      </div>
      <div content>
        <div class="bg-slate-900/30 border border-slate-700 rounded-2xl p-20 text-center">
          <div class="text-6xl mb-6">🔧</div>
          <h2 class="text-2xl font-black text-emerald-400 mb-3">Proximamente</h2>
          <p class="text-slate-500 italic">Estadisticas avanzadas, historial de cuotas, y deteccion de valor</p>
        </div>
      </div>
    </app-main-layout>
  `
})
export class AnalisisPageComponent {}
