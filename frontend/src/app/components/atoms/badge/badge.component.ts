import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-badge',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span [ngClass]="getStyles()" class="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase border">
      {{ label || value + '%' }}
    </span>
  `
})
export class BadgeComponent {
  @Input() value: number = 0;
  @Input() label?: string;

  getStyles() {
    if (this.value > 10) return 'bg-rose-500/10 text-rose-500 border-rose-500/20 animate-pulse';
    if (this.value > 5) return 'bg-orange-500/10 text-orange-500 border-orange-500/20';
    return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
  }
}