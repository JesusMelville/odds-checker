import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-scanner-filters',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex gap-2 items-center">
      <button (click)="onFilterChange.emit('pre_live')"
              [class]="activeFilter === 'pre_live' ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-400'"
              class="px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border border-slate-700">
        Pre-Live ({{ preLiveCount }})
      </button>
      <button (click)="onFilterChange.emit('live')"
              [class]="activeFilter === 'live' ? 'bg-amber-500 text-white' : 'bg-slate-800 text-slate-400'"
              class="px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border border-slate-700">
        En Vivo ({{ liveCount }})
      </button>
      <button (click)="onFilterChange.emit('all')"
              [class]="activeFilter === 'all' ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-400'"
              class="px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border border-slate-700">
        Todos ({{ totalCount }})
      </button>
    </div>
  `
})
export class ScannerFiltersComponent {
  @Input() activeFilter: 'pre_live' | 'live' | 'all' = 'pre_live';
  @Input() preLiveCount: number = 0;
  @Input() liveCount: number = 0;
  @Input() totalCount: number = 0;
  @Output() onFilterChange = new EventEmitter<'pre_live' | 'live' | 'all'>();
}
