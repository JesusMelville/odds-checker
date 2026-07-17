import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ManualCalculatorService {
  manualCalc: any = { casaA: 'OlimpoBet', cuotaA: null, seleccionA: '', casaB: 'Apuesta Total', cuotaB: null, seleccionB: '', montoTotal: 100, resultado: null };
  manualApostado = false;
  mensajeManualApuesta = '';
  errorManualApuesta = false;

  constructor(private http: HttpClient) {}

  calcManual(data: any) {
    const ca = parseFloat(data.cuotaA);
    const cb = parseFloat(data.cuotaB);
    const monto = parseFloat(data.montoTotal) || 0;
    if (!ca || !cb || !monto || ca <= 1 || cb <= 1) { this.manualCalc.resultado = null; return; }
    const invA = 1 / ca, invB = 1 / cb, totalInv = invA + invB;
    const stakeA = (monto * invA) / totalInv, stakeB = (monto * invB) / totalInv;
    const retorno = Math.min(stakeA * ca, stakeB * cb) - monto;
    const roi = Math.round((1 / totalInv - 1) * 10000) / 100;
    this.manualCalc = { ...data, resultado: { stakeA, stakeB, retorno, roi } };
    this.manualApostado = false;
    this.mensajeManualApuesta = '';
  }

  apostarManual() {
    if (!this.manualCalc.resultado) return;
    const r = this.manualCalc.resultado;
    this.http.post(`${environment.apiUrl}/api/bets`, {
      evento: 'Manual', mercado: '',
      casaA: this.manualCalc.casaA, cuotaA: parseFloat(this.manualCalc.cuotaA), seleccionA: this.manualCalc.seleccionA || '',
      casaB: this.manualCalc.casaB, cuotaB: parseFloat(this.manualCalc.cuotaB), seleccionB: this.manualCalc.seleccionB || '',
      stakeA: Math.round(r.stakeA * 100) / 100, stakeB: Math.round(r.stakeB * 100) / 100
    }).subscribe({
      next: () => { this.manualApostado = true; this.mensajeManualApuesta = 'Apuesta registrada en Banca'; this.errorManualApuesta = false; },
      error: (err) => { this.mensajeManualApuesta = err.error?.error || 'Error al registrar'; this.errorManualApuesta = true; }
    });
  }
}
