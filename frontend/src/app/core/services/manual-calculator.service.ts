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
    this.manualCalc = { ...data, resultado: { stakeA, stakeB, retorno, roi }, isThreeWay: false };
    this.manualApostado = false;
    this.mensajeManualApuesta = '';
  }

  calcManual3Way(data: any) {
    const ca = parseFloat(data.cuotaA);
    const cb = parseFloat(data.cuotaB);
    const cc = parseFloat(data.cuotaC);
    const monto = parseFloat(data.montoTotal) || 0;
    if (!ca || !cb || !cc || !monto || ca <= 1 || cb <= 1 || cc <= 1) { this.manualCalc.resultado = null; return; }
    const invA = 1 / ca, invB = 1 / cb, invC = 1 / cc, totalInv = invA + invB + invC;
    const stakeA = (monto * invA) / totalInv;
    const stakeB = (monto * invB) / totalInv;
    const stakeC = (monto * invC) / totalInv;
    const retorno = Math.min(stakeA * ca, stakeB * cb, stakeC * cc) - monto;
    const roi = Math.round((1 / totalInv - 1) * 10000) / 100;
    this.manualCalc = { ...data, resultado: { stakeA, stakeB, stakeC, retorno, roi }, isThreeWay: true };
    this.manualApostado = false;
    this.mensajeManualApuesta = '';
  }

  apostarManual() {
    if (!this.manualCalc.resultado) return;
    const r = this.manualCalc.resultado;
    const payload: any = {
      evento: this.manualCalc.evento || 'Manual',
      mercado: this.manualCalc.mercado || '',
      casaA: this.manualCalc.casaA,
      cuotaA: parseFloat(this.manualCalc.cuotaA),
      seleccionA: this.manualCalc.seleccionA || '',
      casaB: this.manualCalc.casaB,
      cuotaB: parseFloat(this.manualCalc.cuotaB),
      seleccionB: this.manualCalc.seleccionB || '',
      stakeA: Math.round(r.stakeA * 100) / 100,
      stakeB: Math.round(r.stakeB * 100) / 100
    };
    if (this.manualCalc.isThreeWay && this.manualCalc.casaC && this.manualCalc.cuotaC) {
      payload.casaC = this.manualCalc.casaC;
      payload.cuotaC = parseFloat(this.manualCalc.cuotaC);
      payload.seleccionC = this.manualCalc.seleccionC || '';
      payload.stakeC = r.stakeC ? Math.round(r.stakeC * 100) / 100 : 0;
    }
    this.http.post(`${environment.apiUrl}/api/bets`, payload).subscribe({
      next: () => { this.manualApostado = true; this.mensajeManualApuesta = 'Apuesta registrada en Banca'; this.errorManualApuesta = false; },
      error: (err) => { this.mensajeManualApuesta = err.error?.error || 'Error al registrar'; this.errorManualApuesta = true; }
    });
  }
}
