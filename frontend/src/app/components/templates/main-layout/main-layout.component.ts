import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CommonModule } from '@angular/common';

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
             class="fixed md:static z-40 w-64 h-full border-r border-slate-800 p-6 bg-[#020617] transition-transform duration-200 md:translate-x-0">
        <div class="text-2xl font-black text-white mb-10 flex items-center gap-2">
          <div class="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center text-black text-sm italic">S</div>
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
      </aside>

      <main class="flex-1 p-3 md:p-8 pt-16 md:pt-8">
        <ng-content select="[header]"></ng-content>
        <ng-content select="[content]"></ng-content>
      </main>
    </div>
  `
})
export class MainLayoutComponent {
  menuOpen = false;
}