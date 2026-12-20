import { Component, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  template: `
    <div class="flex min-h-screen bg-[#020617] text-slate-200 font-sans">
      <!-- Mobile menu toggle -->
      <button (click)="menuOpen = !menuOpen"
              class="md:hidden fixed top-4 left-4 z-50 w-10 h-10 bg-slate-900 border border-slate-700 rounded-lg flex items-center justify-center text-slate-400 hover:text-white transition-all">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path *ngIf="!menuOpen" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
          <path *ngIf="menuOpen" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
        </svg>
      </button>

      <!-- Mobile overlay -->
      <div *ngIf="menuOpen" (click)="menuOpen = false"
           class="md:hidden fixed inset-0 bg-black/60 z-40 backdrop-blur-sm"></div>

      <!-- Sidebar -->
      <aside [class.-translate-x-full]="!menuOpen" [class.translate-x-0]="menuOpen"
             class="fixed md:static z-40 w-64 h-full border-r border-slate-800 p-6 bg-[#020617] flex flex-col justify-between transition-transform duration-200 md:translate-x-0">
        <div>
          <div class="text-2xl font-black text-white mb-10 flex items-center gap-2">
            <div class="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center text-black text-sm italic font-extrabold">S</div>
            SCANNER
          </div>
          <nav class="space-y-2">
             <a routerLink="/" routerLinkActive="bg-emerald-500/10 text-emerald-500 font-bold border-emerald-500/20" [routerLinkActiveOptions]="{exact:true}"
                class="flex items-center gap-3 p-3 rounded-lg text-slate-400 hover:bg-slate-800 transition border border-transparent" (click)="menuOpen = false">Dashboard</a>
             <a routerLink="/analisis" routerLinkActive="bg-emerald-500/10 text-emerald-500 font-bold border-emerald-500/20"
                class="flex items-center gap-3 p-3 rounded-lg text-slate-400 hover:bg-slate-800 transition border border-transparent" (click)="menuOpen = false">Analisis</a>
             <a routerLink="/historial" routerLinkActive="bg-emerald-500/10 text-emerald-500 font-bold border-emerald-500/20"
                class="flex items-center gap-3 p-3 rounded-lg text-slate-400 hover:bg-slate-800 transition border border-transparent" (click)="menuOpen = false">Historial</a>
          </nav>
        </div>

        <!-- Bot Alerts Switch in Sidebar -->
        <div class="pt-6 border-t border-slate-800/80">
          <div class="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
            <span>Bot Discord</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded font-mono font-bold"
                  [ngClass]="botEnabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'">
              {{ botEnabled ? 'ONLINE' : 'MUTED' }}
            </span>
          </div>

          <button (click)="toggleBot()"
                  class="w-full flex items-center justify-between p-3 rounded-xl border font-semibold text-xs transition-all duration-200 shadow-sm cursor-pointer"
                  [ngClass]="botEnabled 
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/50' 
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400 hover:bg-rose-500/20 hover:border-rose-500/50'">
            <span class="flex items-center gap-2.5">
              <span class="w-2.5 h-2.5 rounded-full" 
                    [ngClass]="botEnabled ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse' : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]'"></span>
              <span>{{ botEnabled ? 'Alertas Activas' : 'Alertas Pausadas' }}</span>
            </span>
            <span class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase"
              [ngClass]="botEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-rose-500 text-white'">
              {{ botEnabled ? 'Pausar' : 'Reanudar' }}
            </span>
          </button>
        </div>
      </aside>

      <main class="flex-1 p-3 md:p-8 pt-16 md:pt-8">
        <ng-content select="[header]"></ng-content>
        <ng-content select="[content]"></ng-content>
      </main>
    </div>
  `
})
export class MainLayoutComponent implements OnInit {
  menuOpen = false;
  botEnabled = false;
  private http = inject(HttpClient);

  ngOnInit() {
    this.http.get<{ enabled: boolean }>(`${environment.apiUrl}/api/alerts/status`).subscribe({
      next: (res) => this.botEnabled = res.enabled,
      error: () => {
        this.http.get<{ enabled: boolean }>('/api/alerts/status').subscribe({
          next: (res) => this.botEnabled = res.enabled,
          error: () => {}
        });
      }
    });
  }

  toggleBot() {
    const url = `${environment.apiUrl}/api/alerts/toggle`;
    this.http.post<{ enabled: boolean }>(url, {}).subscribe({
      next: (res) => this.botEnabled = res.enabled,
      error: () => {
        this.http.post<{ enabled: boolean }>('/api/alerts/toggle', {}).subscribe({
          next: (res) => this.botEnabled = res.enabled,
          error: () => {}
        });
      }
    });
  }
}