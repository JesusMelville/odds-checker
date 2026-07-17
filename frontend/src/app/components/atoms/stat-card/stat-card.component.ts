import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-stat-card',
  standalone: true,
  template: `
    <div class="bg-slate-900 border border-slate-800 p-4 rounded-xl">
      <p class="text-slate-500 text-xs font-bold uppercase tracking-widest">{{ label }}</p>
      <p class="text-2xl font-mono font-bold mt-1" [class]="colorClass">{{ value }}</p>
    </div>
  `
})
export class StatCardComponent {
  @Input() label: string = '';
  @Input() value: string | number = '';
  @Input() colorClass: string = 'text-white';
}