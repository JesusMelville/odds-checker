import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { MainLayoutComponent } from '../../app/components/templates/main-layout/main-layout.component';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-historial-page',
  standalone: true,
  imports: [CommonModule, MainLayoutComponent],
  template: `
    <app-main-layout>
      <div header class="mb-10">
        <div class="flex justify-between items-center mb-8">
          <h1 class="text-2xl font-black text-white">Historial de Cuotas</h1>
          <div class="flex items-center gap-3">
            <span class="text-[10px] text-slate-500 uppercase font-black">Registros</span>
            <span class="text-lg font-mono text-emerald-400 font-black">{{ history.length }}</span>
          </div>
        </div>
      </div>
      <div content>
        <div *ngIf="history.length > 0; else emptyHist" class="space-y-2">
          <div *ngFor="let h of history; trackBy: trackByHistory" class="bg-slate-900/40 border border-slate-800 rounded-lg p-3 flex items-center gap-4 text-xs hover:border-slate-700 transition-all">
            <div class="w-16 flex-shrink-0 text-[9px] text-slate-500 font-mono">{{ h.fecha | date:'HH:mm:ss' }}</div>
            <div class="w-8 h-8 rounded-full flex items-center justify-center text-[9px] font-black"
                 [ngClass]="{
                   'bg-blue-500/20': h.casa === 'Apuesta Total',
                   'bg-amber-500/20': h.casa === 'OlimpoBet',
                   'bg-rose-500/20': h.casa === 'Betano',
                   'bg-slate-500/20': !['Apuesta Total','OlimpoBet','Betano'].includes(h.casa)
                 }">
              <span class="uppercase"
                    [class.text-blue-400]="h.casa === 'Apuesta Total'"
                    [class.text-amber-400]="h.casa === 'OlimpoBet'"
                    [class.text-rose-400]="h.casa === 'Betano'"
                    [class.text-slate-400]="!['Apuesta Total','OlimpoBet','Betano'].includes(h.casa)">
                {{ h.casa?.charAt(0) || '?' }}
              </span>
            </div>
            <div class="flex-1 min-w-0">
              <p class="font-bold text-white truncate">{{ h.evento }}</p>
              <p class="text-[9px] text-slate-500">
                <span *ngIf="h.mercado" class="mr-2">{{ h.mercado }}</span>
                <span *ngIf="h.seleccion" class="text-slate-600">{{ h.seleccion }}</span>
              </p>
            </div>
            <div class="text-right flex-shrink-0">
              <p class="text-lg font-black font-mono text-emerald-400">{{ h.cuota | number:'1.2-2' }}</p>
              <p *ngIf="h.liga" class="text-[9px] text-slate-600">{{ h.liga }}</p>
            </div>
          </div>
        </div>
        <ng-template #emptyHist>
          <div class="p-20 text-center bg-slate-900/10 rounded-xl border border-slate-800">
            <p class="text-slate-600 font-medium italic uppercase text-[10px] tracking-widest">Sin registros aun. Ejecuta los scrapers para ver datos.</p>
          </div>
        </ng-template>
      </div>
    </app-main-layout>
  `
})
export class HistorialPageComponent implements OnInit {
  history: any[] = [];

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.http.get<any[]>(`${environment.apiUrl}/api/history`).subscribe(data => {
      this.history = (data || []).map(o => ({
        ...o,
        eventoDisplay: o.evento.replace(/([A-Z])/g, (m: string) => ' ' + m).trim().replace(/VS/g, ' vs ')
      }));
    });
  }

  trackByHistory(index: number, item: any): any { return item.id || index; }
}
