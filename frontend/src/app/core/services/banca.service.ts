import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class BancaService {
  private pnlStatsSubject = new BehaviorSubject<any>(null);
  private pnlDetalleSubject = new BehaviorSubject<any[]>([]);
  private accountsSubject = new BehaviorSubject<any[]>([]);
  private totalCapitalSubject = new BehaviorSubject<number>(0);

  pnlStats$ = this.pnlStatsSubject.asObservable();
  pnlDetalle$ = this.pnlDetalleSubject.asObservable();
  accounts$ = this.accountsSubject.asObservable();
  totalCapital$ = this.totalCapitalSubject.asObservable();

  get pnlStats() { return this.pnlStatsSubject.value; }
  get pnlDetalle() { return this.pnlDetalleSubject.value; }
  get accounts() { return this.accountsSubject.value; }
  get totalCapital() { return this.totalCapitalSubject.value; }

  showFormCuenta = false;
  editandoCuenta: any = null;
  formCuenta: any = { casa: 'Apuesta Total', usuario: '', correo: '', saldo: 0 };
  errorCuenta = '';

  constructor(private http: HttpClient) {}

  cargarPnl() {
    this.http.get<any>(`${environment.apiUrl}/api/pnl`).subscribe({
      next: (d) => { this.pnlStatsSubject.next(d); },
      error: () => {}
    });
  }

  cargarDetallePnl() {
    this.http.get<any[]>(`${environment.apiUrl}/api/pnl/detalle`).subscribe({
      next: (d) => { this.pnlDetalleSubject.next(d); },
      error: () => {}
    });
  }

  loadAccounts() {
    this.http.get<any>(`${environment.apiUrl}/api/my-accounts`).subscribe(res => {
      this.accountsSubject.next(res.accounts || []);
      this.totalCapitalSubject.next(res.totalCapital || 0);
    });
  }

  editarCuenta(acct: any) { this.editandoCuenta = acct; this.formCuenta = { ...acct }; this.showFormCuenta = true; }
  agregarCuenta() { this.editandoCuenta = null; this.formCuenta = { casa: 'Apuesta Total', usuario: '', correo: '', saldo: 0 }; this.showFormCuenta = true; }
  cancelarEditarCuenta() { this.showFormCuenta = false; this.editandoCuenta = null; this.formCuenta = { casa: 'Apuesta Total', usuario: '', correo: '', saldo: 0 }; }

  guardarCuenta() {
    this.errorCuenta = '';
    const obs = this.editandoCuenta
      ? this.http.put(`${environment.apiUrl}/api/accounts/${this.editandoCuenta.id}`, this.formCuenta)
      : this.http.post(`${environment.apiUrl}/api/accounts`, this.formCuenta);
    obs.subscribe({
      next: () => { this.loadAccounts(); this.cancelarEditarCuenta(); },
      error: (err) => { this.errorCuenta = err.error?.error || 'Error al guardar la cuenta'; }
    });
  }

  eliminarCuenta(acct: any) {
    if (!confirm(`Eliminar cuenta de ${acct.casa} (${acct.usuario || acct.correo})?`)) return;
    this.http.delete(`${environment.apiUrl}/api/accounts/${acct.id}`).subscribe({
      next: () => this.loadAccounts(),
      error: (err) => alert(err.error?.error || 'Error al eliminar')
    });
  }

  eliminarApuesta(ap: any) {
    if (!confirm(`Eliminar apuesta de ${ap.evento}?`)) return;
    this.http.delete(`${environment.apiUrl}/api/surebet/${ap.id}`).subscribe({
      next: () => { this.cargarDetallePnl(); this.cargarPnl(); },
      error: (err) => alert(err.error?.error || 'Error al eliminar')
    });
  }

  marcarResultado(ap: any, resultado: string) {
    const ganancia = resultado === 'ganada' ? ((ap.stake_a * ap.cuota_a - ap.stake_a) + (ap.stake_b * ap.cuota_b - ap.stake_b)) : resultado === 'perdida' ? -(ap.stake_a + ap.stake_b) : 0;
    this.http.post(`${environment.apiUrl}/api/surebet/${ap.id}/mark-result`, { resultado, ganancia }).subscribe({
      next: () => { this.cargarDetallePnl(); this.cargarPnl(); },
      error: () => {}
    });
  }
}
