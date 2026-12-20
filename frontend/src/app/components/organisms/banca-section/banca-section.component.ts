import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AccountFormComponent } from '../../molecules/account-form/account-form.component';
import { HouseStatusComponent } from '../../atoms/house-status/house-status.component';

@Component({
  selector: 'app-banca-section',
  standalone: true,
  imports: [CommonModule, FormsModule, AccountFormComponent, HouseStatusComponent],
  template: `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div class="col-span-12 lg:col-span-8 space-y-6">
        <div class="bg-slate-900 p-6 rounded-2xl border border-slate-800">
          <div class="flex justify-between items-center mb-4">
            <h2 class="text-emerald-500 font-black">P&L General</h2>
            <button (click)="onRefreshPnl.emit()" class="text-[9px] text-slate-500 hover:text-slate-300 uppercase font-black tracking-widest transition-colors">⟳ Actualizar</button>
          </div>
          <div *ngIf="pnlStats" class="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
            <div class="bg-slate-800/50 rounded-xl p-3 border border-slate-700/50">
              <p class="text-[9px] text-slate-500 uppercase font-bold">Total Apostadas</p>
              <p class="text-lg font-black font-mono text-white">{{ pnlStats.total_apostadas }}</p>
            </div>
            <div class="bg-slate-800/50 rounded-xl p-3 border border-slate-700/50">
              <p class="text-[9px] text-slate-500 uppercase font-bold">Ganadas</p>
              <p class="text-lg font-black font-mono text-emerald-400">{{ pnlStats.ganadas }} <span class="text-xs text-slate-600">/ {{ pnlStats.perdidas }} perdidas</span></p>
            </div>
            <div class="bg-slate-800/50 rounded-xl p-3 border border-slate-700/50">
              <p class="text-[9px] text-slate-500 uppercase font-bold">Ganancia Neta</p>
              <p class="text-lg font-black font-mono" [class.text-emerald-400]="pnlStats.ganancia_neta >= 0" [class.text-rose-400]="pnlStats.ganancia_neta < 0">
                S/ {{ pnlStats.ganancia_neta | number:'1.2-2' }}
              </p>
            </div>
            <div class="bg-slate-800/50 rounded-xl p-3 border border-slate-700/50">
              <p class="text-[9px] text-slate-500 uppercase font-bold">ROI</p>
              <p class="text-lg font-black font-mono" [class.text-emerald-400]="pnlStats.roi_porcentaje >= 0" [class.text-rose-400]="pnlStats.roi_porcentaje < 0">
                {{ pnlStats.roi_porcentaje }}%
              </p>
            </div>
          </div>
          <div class="flex gap-2 text-[9px] text-slate-600">
            <span>Invertido: S/ {{ pnlStats?.total_invertido | number:'1.2-2' }}</span>
            <span>|</span>
            <span>Pendientes: {{ pnlStats?.pendientes }}</span>
          </div>
        </div>

        <div class="bg-slate-900 p-6 rounded-2xl border border-slate-800">
          <div class="flex justify-between items-center mb-4">
            <h2 class="text-emerald-500 font-black">Cuentas y Saldos</h2>
            <p class="text-slate-400 text-sm">Capital Total: <span class="text-emerald-400 font-black font-mono text-lg">S/ {{ totalCapital | number:'1.2-2' }}</span></p>
          </div>
          <div *ngIf="accounts.length > 0; else emptyAccts">
            <div *ngFor="let acct of accounts; trackBy: trackById" class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-slate-800/50 rounded-xl mb-3 border border-slate-700/50">
              <div class="flex items-center gap-4">
                <div class="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center">
                  <span class="text-emerald-400 font-black text-sm">{{ acct.casa.charAt(0) }}</span>
                </div>
                <div>
                  <p class="font-bold text-white">{{ acct.casa }}</p>
                  <p class="text-[10px] text-slate-500">{{ acct.usuario || 'Sin usuario' }}</p>
                </div>
              </div>
              <div class="flex items-center gap-4">
                <div class="text-right">
                  <p class="text-lg font-black font-mono" [class.text-emerald-400]="acct.saldo > 0" [class.text-slate-500]="acct.saldo === 0">S/ {{ acct.saldo | number:'1.2-2' }}</p>
                </div>
                <button (click)="onEditAccount.emit(acct)" class="text-[10px] bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded font-bold uppercase transition-all">Editar</button>
                <button (click)="onDeleteAccount.emit(acct)" class="text-[10px] bg-rose-700 hover:bg-rose-600 text-white px-3 py-1.5 rounded font-bold uppercase transition-all">Eliminar</button>
              </div>
            </div>
          </div>
          <ng-template #emptyAccts>
            <p class="text-slate-500 text-sm italic text-center py-8">No hay cuentas registradas.</p>
          </ng-template>
          <button (click)="onAddAccount.emit()" class="mt-4 w-full bg-emerald-600 hover:bg-emerald-500 text-white font-black py-3 rounded-xl text-xs uppercase transition-all tracking-widest">+ Agregar Cuenta</button>
        </div>

        <div class="bg-slate-900 p-6 rounded-2xl border border-slate-800">
          <div class="flex justify-between items-center mb-4">
            <h2 class="text-emerald-500 font-black">Detalle de Apuestas</h2>
            <button (click)="onRefreshDetalle.emit()" class="text-[9px] text-slate-500 hover:text-slate-300 uppercase font-black tracking-widest transition-colors">⟳ Actualizar</button>
          </div>
          <div *ngIf="pnlDetalle.length > 0; else emptyPnl">
            <div *ngFor="let ap of pnlDetalle; trackBy: trackByApuesta" class="flex items-center justify-between gap-2 p-3 bg-slate-800/50 rounded-xl mb-2 border border-slate-700/50">
              <div class="min-w-0 flex-1">
                <p class="text-xs font-bold text-white truncate">{{ ap.evento }}</p>
                <p class="text-[9px] text-slate-500">{{ ap.casa_a }} &#64;{{ ap.cuota_a }} vs {{ ap.casa_b }} &#64;{{ ap.cuota_b }} | {{ ap.mercado }}</p>
                <p class="text-[9px] text-slate-600" *ngIf="ap.roi_porcentaje">ROI: {{ ap.roi_porcentaje }}%</p>
              </div>
              <div class="flex items-center gap-1 flex-shrink-0">
                <span *ngIf="ap.resultado === 'ganada'" class="text-[10px] bg-emerald-500/20 text-emerald-400 px-2 py-1 rounded font-bold">+S/{{ ap.ganancia }}</span>
                <span *ngIf="ap.resultado === 'perdida'" class="text-[10px] bg-rose-500/20 text-rose-400 px-2 py-1 rounded font-bold">-S/{{ ap.stake_a + ap.stake_b }}</span>
                <span *ngIf="ap.resultado === 'cancelada'" class="text-[10px] bg-slate-500/20 text-slate-400 px-2 py-1 rounded font-bold">Cancelada</span>
                <span *ngIf="ap.resultado === 'pendiente' && ap.estado === 'apostado'" class="text-[10px] bg-amber-500/20 text-amber-400 px-2 py-1 rounded font-bold">Pendiente</span>
                <div *ngIf="ap.resultado === 'pendiente'" class="flex gap-1 ml-1">
                  <button (click)="onMarkResult.emit({ apuesta: ap, resultado: 'ganada' })" class="text-[9px] bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-1 rounded font-bold transition-all">Ganó</button>
                  <button (click)="onMarkResult.emit({ apuesta: ap, resultado: 'perdida' })" class="text-[9px] bg-rose-600 hover:bg-rose-500 text-white px-2 py-1 rounded font-bold transition-all">Perdió</button>
                  <button (click)="onMarkResult.emit({ apuesta: ap, resultado: 'cancelada' })" class="text-[9px] bg-slate-600 hover:bg-slate-500 text-white px-2 py-1 rounded font-bold transition-all">X</button>
                </div>
                <button (click)="onDeleteBet.emit(ap)" class="text-[9px] bg-rose-700 hover:bg-rose-600 text-white px-2 py-1 rounded font-bold transition-all ml-1">Eliminar</button>
              </div>
            </div>
          </div>
          <ng-template #emptyPnl>
            <p class="text-slate-500 text-sm italic text-center py-6">No hay apuestas registradas aun.</p>
          </ng-template>
        </div>
      </div>
      <div class="lg:col-span-4 space-y-4">
        <app-account-form
          *ngIf="showFormCuenta"
          [casasDisponibles]="casasDisponibles"
          [editando]="editandoCuenta"
          [error]="errorCuenta"
          (onSave)="onSaveAccount.emit($event)"
          (onCancel)="onCancelAccount.emit()">
        </app-account-form>
      </div>
    </div>
  `
})
export class BancaSectionComponent {
  @Input() pnlStats: any = null;
  @Input() pnlDetalle: any[] = [];
  @Input() accounts: any[] = [];
  @Input() totalCapital: number = 0;
  @Input() showFormCuenta: boolean = false;
  @Input() editandoCuenta: any = null;
  @Input() errorCuenta: string = '';
  @Input() casasDisponibles: string[] = [];

  @Output() onRefreshPnl = new EventEmitter<void>();
  @Output() onRefreshDetalle = new EventEmitter<void>();
  @Output() onAddAccount = new EventEmitter<void>();
  @Output() onEditAccount = new EventEmitter<any>();
  @Output() onDeleteAccount = new EventEmitter<any>();
  @Output() onSaveAccount = new EventEmitter<any>();
  @Output() onCancelAccount = new EventEmitter<void>();
  @Output() onMarkResult = new EventEmitter<any>();
  @Output() onDeleteBet = new EventEmitter<any>();

  trackById(index: number, item: any): any { return item.id || index; }
  trackByApuesta(index: number, item: any): any { return item.id || index; }
}
