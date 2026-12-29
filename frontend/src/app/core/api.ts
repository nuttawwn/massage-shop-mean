import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  Board, DailyCloseRecord, DailyCloseView, DailyRow, MonthReport, NewTransaction, Room, Service, Staff, StaffRow,
  Totals, Transaction,
} from './models';

/** เรียก backend ผ่าน /api (ตอน dev ใช้ proxy.conf.json ส่งต่อไป localhost:3000) */
@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);

  private get<T>(url: string, params?: Record<string, string | number>) {
    return firstValueFrom(this.http.get<T>(`/api${url}`, { params: params ? new HttpParams({ fromObject: params }) : undefined }));
  }
  private send<T>(method: 'post' | 'put' | 'patch', url: string, body: unknown) {
    return firstValueFrom(this.http.request<T>(method, `/api${url}`, { body }));
  }

  staff = () => this.get<Staff[]>('/staff');
  rooms = () => this.get<Room[]>('/rooms');
  services = () => this.get<Service[]>('/services');

  transactions = (date: string) => this.get<Transaction[]>('/transactions', { date });
  createTransaction = (body: NewTransaction) => this.send<Transaction>('post', '/transactions', body);
  voidTransaction = (id: string, reason: string) => this.send<Transaction>('patch', `/transactions/${id}/void`, { reason });

  board = (date?: string) => this.get<Board>('/board', date ? { date } : undefined);

  dailyClose = (date: string) => this.get<DailyCloseView>(`/daily-close/${date}`);
  saveDailyClose = (body: { businessDate: string; countedCash: number; note?: string }) =>
    this.send<DailyCloseRecord>('post', '/daily-close', body);

  daily = (from: string, to: string) => this.get<{ rows: DailyRow[]; totals: Totals }>('/reports/daily', { from, to });
  staffReport = (from: string, to: string) => this.get<StaffRow[]>('/reports/staff', { from, to });
  month = (year: number, month: number) => this.get<MonthReport>('/reports/month', { year, month });
}

/** ข้อความ error ภาษาไทยจาก backend ({ error: '...' }) */
export function errorMessage(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'ติดต่อเซิร์ฟเวอร์ไม่ได้ — backend รันอยู่หรือเปล่า?';
    return e.error?.error ?? `เกิดข้อผิดพลาด (${e.status})`;
  }
  return 'เกิดข้อผิดพลาด';
}

/** วันที่วันนี้ตามเวลาไทย 'YYYY-MM-DD' */
export const todayInShop = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

/** เวลาตอนนี้ (ไทย) ปัดลงทีละ 5 นาที 'HH:mm' */
export function nowInShop(): string {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date()).split(':').map(Number);
  return `${String(h % 24).padStart(2, '0')}:${String(Math.floor(m / 5) * 5).padStart(2, '0')}`;
}

export const PAYMENT_LABEL: Record<string, string> = { cash: 'เงินสด', card: 'บัตร', qr: 'QR' };
