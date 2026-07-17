import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { OddsService } from '../../../core/services/odds.service';
import { Subscription } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-house-status',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="bg-slate-900/40 p-6 rounded-xl border border-slate-800 backdrop-blur">
      <h3 class="text-slate-400 font-black uppercase text-[11px] mb-4 tracking-widest">Estado Casas</h3>
      
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div *ngFor="let casa of casas" 
             [style.border-color]="casa.activa ? casa.color + '40' : ''"
             [class]="casa.activa ? '' : 'bg-slate-800/30 border-slate-700/30'"
             class="p-3 rounded-lg border transition-all"
             [style.background]="casa.activa ? casa.color + '15' : ''">
          
          <div class="flex items-center gap-2 mb-1">
            <div [style.background]="casa.activa ? casa.color : ''"
                 [class]="casa.activa ? 'shadow-lg' : 'bg-slate-600'"
                 [style.box-shadow]="casa.activa ? '0 0 8px ' + casa.color + '80' : ''"
                 class="w-2 h-2 rounded-full transition-all"></div>
            <span [style.color]="casa.activa ? casa.color : ''"
                  [class]="casa.activa ? 'font-bold' : 'text-slate-500'"
                  class="text-sm uppercase font-black tracking-wider transition-colors">
              {{ casa.nombre }}
            </span>
          </div>
          
          <p class="text-[10px] text-slate-500">
            {{ casa.activa ? 'Activa' : 'Inactiva' }}
          </p>
        </div>
      </div>
    </div>
  `
})
export class HouseStatusComponent implements OnInit, OnDestroy {
  casas: any[] = [
    { nombre: 'Apuesta Total', activa: false, color: '#10b981' },
    { nombre: 'Betano', activa: false, color: '#f59e0b' },
    { nombre: 'Stake', activa: false, color: '#6366f1' },
    { nombre: 'OlimpoBet', activa: false, color: '#ef4444' },
    { nombre: 'DoradoBet', activa: false, color: '#eab308' },
    { nombre: 'Inkabet', activa: false, color: '#06b6d4' },
    { nombre: 'RushBet', activa: false, color: '#f97316' },
    { nombre: 'Atlantic', activa: false, color: '#8b5cf6' },
    { nombre: 'Betsson', activa: false, color: '#ec4899' },
    { nombre: 'Meridianbet', activa: false, color: '#14b8a6' },
    { nombre: 'Caliente', activa: false, color: '#f43f5e' },
    { nombre: 'Tinbet', activa: false, color: '#22d3ee' },
  ];

  private subscription: Subscription = new Subscription();
  private readonly STORAGE_KEY = 'odds_checker_active_houses';

  constructor(private oddsService: OddsService, private http: HttpClient) {}

  ngOnInit() {
    this._restaurarDeStorage();
    this.cargarCasasBackend();
    this.subscription.add(
      this.oddsService.odds$.subscribe(odds => {
        const activas = new Set(odds.map(o => o.casa).filter(Boolean));
        let cambio = false;
        this.casas.forEach(c => {
          if (activas.has(c.nombre) && !c.activa) {
            c.activa = true;
            cambio = true;
          }
        });
        if (cambio) this._guardarEnStorage();
      })
    );
  }

  private _restaurarDeStorage() {
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (stored) {
        const activas = JSON.parse(stored) as string[];
        this.casas.forEach(c => {
          if (activas.includes(c.nombre)) c.activa = true;
        });
      }
    } catch {}
  }

  private _guardarEnStorage() {
    try {
      const activas = this.casas.filter(c => c.activa).map(c => c.nombre);
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(activas));
    } catch {}
  }

  cargarCasasBackend() {
    this.http.get<string[]>(`${environment.apiUrl}/api/casas`).subscribe(data => {
      let cambio = false;
      (data || []).forEach(nombre => {
        const c = this.casas.find(x => x.nombre === nombre);
        if (c && !c.activa) {
          c.activa = true;
          cambio = true;
        }
      });
      if (cambio) this._guardarEnStorage();
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }
}
