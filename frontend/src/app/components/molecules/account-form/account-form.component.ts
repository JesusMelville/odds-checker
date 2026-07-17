import { Component, Input, Output, EventEmitter, OnChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-account-form',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="bg-slate-900 p-6 rounded-xl border border-blue-500/30">
      <h3 class="text-blue-400 font-black uppercase text-[11px] mb-4 tracking-widest">{{ editando ? 'Editar' : 'Nueva' }} Cuenta</h3>
      <p *ngIf="error"
           class="text-[10px] text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded p-2 mb-3 font-bold">{{ error }}</p>
      <div class="space-y-3">
        <div>
          <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Casa</label>
          <select [(ngModel)]="form.casa"
                  class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none">
            <option *ngFor="let c of casasDisponibles" [value]="c">{{ c }}</option>
          </select>
        </div>
        <div>
          <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Usuario</label>
          <input [(ngModel)]="form.usuario"
                 class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none" placeholder="Tu usuario en la casa" />
        </div>
        <div>
          <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Correo</label>
          <input [(ngModel)]="form.correo"
                 class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm focus:border-emerald-500 focus:outline-none" placeholder="email@ejemplo.com" />
        </div>
        <div>
          <label class="text-[9px] text-slate-500 uppercase font-bold block mb-1">Saldo (S/)</label>
          <input type="number" [(ngModel)]="form.saldo"
                 class="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white text-sm font-mono focus:border-emerald-500 focus:outline-none" />
        </div>
        <div class="flex gap-2">
          <button (click)="onSave.emit(form)"
                  class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded text-xs uppercase transition-all">Guardar</button>
          <button (click)="onCancel.emit()"
                  class="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold py-2 rounded text-xs uppercase transition-all">Cancelar</button>
        </div>
      </div>
    </div>
  `
})
export class AccountFormComponent implements OnChanges {
  @Input() casasDisponibles: string[] = [];
  @Input() editando: any = null;
  @Input() error: string = '';
  @Output() onSave = new EventEmitter<any>();
  @Output() onCancel = new EventEmitter<void>();

  form: any = { casa: 'Apuesta Total', usuario: '', correo: '', saldo: 0 };

  ngOnChanges() {
    if (this.editando) {
      this.form = { ...this.editando };
    } else {
      this.form = { casa: this.casasDisponibles[0] || 'Apuesta Total', usuario: '', correo: '', saldo: 0 };
    }
  }
}
