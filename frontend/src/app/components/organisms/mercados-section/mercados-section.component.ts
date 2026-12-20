import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-mercados-section',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="space-y-6">
      <div class="bg-slate-900 p-6 rounded-2xl border border-slate-800">
        <h2 class="text-emerald-500 font-black mb-2">Mercados por Casa — Nombres Canónicos</h2>
        <p class="text-[10px] text-slate-500 mb-6">Los nombres exactos que cada scraper usa como <code class="text-emerald-400 bg-slate-800 px-1 rounded">mercado</code>.</p>

        <div class="overflow-x-auto">
          <table class="w-full text-[10px] font-mono border-collapse">
            <thead>
              <tr class="border-b border-slate-700">
                <th class="text-left py-2 pr-3 text-slate-400 uppercase tracking-wider font-black">Mercado</th>
                <th *ngFor="let col of columnas; trackBy: trackByCol" class="text-center py-2 px-1 uppercase tracking-wider font-black" [style.color]="houseColors[col] || '#10b981'">{{ col }}</th>
              </tr>
            </thead>
            <tbody>
              <tr class="border-b border-slate-800 hover:bg-slate-800/30 transition-colors" *ngFor="let m of mercadosRef; trackBy: trackByNombre">
                <td class="py-2 pr-3 text-white font-bold">{{ m.nombre }}</td>
                <td *ngFor="let col of columnas; trackBy: trackByCol" class="text-center py-2 px-1">
                  <span [class]="(m.casas[col] || 0) === 1 ? 'text-emerald-400' : (m.casas[col] || 0) === 2 ? 'text-rose-500' : 'text-slate-700'">
                    {{ (m.casas[col] || 0) === 1 ? '✓' : (m.casas[col] || 0) === 2 ? '≈' : '–' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-[9px] text-slate-600 mt-4">✓ = soporte directo &nbsp; ≈ = vía fallback (market_variants) &nbsp; – = no disponible</p>
      </div>

      <div class="bg-slate-900 p-6 rounded-2xl border border-slate-800">
        <h2 class="text-emerald-500 font-black mb-4">Nombres Exactos por Casa</h2>
        <div *ngFor="let casa of detalleCasas; trackBy: trackByCasa" class="mb-3">
          <button (click)="casa.expanded = !casa.expanded"
                  class="w-full text-left bg-slate-800/50 hover:bg-slate-800 p-4 rounded-xl border border-slate-700/50 transition-all flex justify-between items-center">
            <div>
              <span class="font-black text-white text-sm">{{ casa.nombre }}</span>
              <span class="text-[9px] text-slate-500 ml-2">({{ casa.mercados.length }} mercados)</span>
            </div>
            <span class="text-slate-500 text-xs transition-transform" [class.rotate-180]="casa.expanded">▼</span>
          </button>
          <div *ngIf="casa.expanded" class="mt-2 bg-slate-950/50 rounded-xl border border-slate-700/30 overflow-hidden">
            <div *ngFor="let m of casa.mercados; trackBy: trackByNombre" class="px-4 py-2 flex justify-between items-center border-b border-slate-800 last:border-b-0">
              <span class="text-xs text-white font-mono">{{ m.nombre }}</span>
              <span class="text-[9px] text-slate-500">{{ m.unidad ? '(' + m.unidad + ')' : '' }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
})
export class MercadosSectionComponent {
  @Input() mercadosRef: any[] = [];
  @Input() detalleCasas: any[] = [];
  @Input() columnas: string[] = [];
  @Input() houseColors: Record<string, string> = {};

  trackByNombre(index: number, item: any): string { return item.nombre || index; }
  trackByCol(index: number, item: string): string { return item; }
  trackByCasa(index: number, item: any): string { return item.nombre || index; }
}
