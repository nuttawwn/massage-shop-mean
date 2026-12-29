import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage, todayInShop } from '../core/api';
import { Auth } from '../core/auth';
import { DailyCloseView } from '../core/models';

@Component({
  selector: 'app-close',
  imports: [FormsModule, DecimalPipe, DatePipe],
  template: `
    <div class="page-head">
      <div>
        <h1>ปิดยอดประจำวัน</h1>
        <div class="sub">{{ date() | date: 'EEEEที่ d MMMM y' }} · {{ view()?.summary?.customers ?? 0 }} ลูกค้า</div>
      </div>
      <div>
        <label class="label" for="d">วันที่</label>
        <input id="d" class="input" type="date" [ngModel]="date()" (ngModelChange)="changeDate($event)" />
      </div>
    </div>

    @if (error()) {
      <div class="alert error" role="alert">{{ error() }}</div>
    }

    @if (view(); as v) {
      <div class="kpis">
        <div class="kpi"><div class="k">ยอดรวม</div><div class="v">{{ v.summary.total | number }} ฿</div></div>
        <div class="kpi"><div class="k">เงินสด</div><div class="v">{{ v.summary.cash | number }} ฿</div></div>
        <div class="kpi"><div class="k">บัตร + QR</div><div class="v">{{ v.summary.card + v.summary.qr | number }} ฿</div>
          <div class="s">บัตร {{ v.summary.card | number }} · QR {{ v.summary.qr | number }}</div></div>
        <div class="kpi"><div class="k">ค่าคอมรวม</div><div class="v">{{ v.summary.commission | number }} ฿</div></div>
      </div>

      <div class="row">
        <section class="card" style="flex: 1 1 440px">
          <h2>ค่าคอมรายพนักงาน</h2>
          <div class="sub" style="margin-bottom: 12px">คำนวณจากชั่วโมง × เรทของแต่ละคน</div>
          <div class="table-wrap">
            <table class="t">
              <thead><tr>
                <th scope="col">พนักงาน</th><th scope="col" class="num">ลูกค้า</th><th scope="col" class="num">ชั่วโมง</th>
                <th scope="col" class="num">ยอดขาย</th><th scope="col" class="num">ค่าคอม</th>
              </tr></thead>
              <tbody>
                @for (s of v.staff; track s.staffCode) {
                  <tr><th scope="row">#{{ s.staffCode }}</th><td class="num">{{ s.customers }}</td><td class="num">{{ s.hours }}</td>
                    <td class="num">{{ s.sales | number }}</td><td class="num">{{ s.commission | number }}</td></tr>
                } @empty {
                  <tr><td colspan="5" class="empty">ยังไม่มีรายการ</td></tr>
                }
              </tbody>
              <tfoot><tr><th scope="row">รวม</th><td class="num">{{ v.summary.customers }}</td><td class="num">{{ totalHours() }}</td>
                <td class="num">{{ v.summary.total | number }}</td><td class="num">{{ v.summary.commission | number }}</td></tr></tfoot>
            </table>
          </div>
        </section>

        <form class="card stack" style="flex: 1 1 340px" (ngSubmit)="save()">
          <h2>นับเงินสดในลิ้นชัก</h2>
          <div class="line"><span>เงินสดรับ</span><span>{{ v.summary.cash | number }}</span></div>
          <div class="line"><span>หัก ค่าคอมจ่ายสด</span><span>− {{ v.summary.commission | number }}</span></div>
          <div class="line big"><span>ควรเหลือในลิ้นชัก</span><span>{{ v.expectedCash | number }} ฿</span></div>
          <div>
            <label class="label" for="cnt">นับได้จริง</label>
            <input id="cnt" class="input" style="width: 100%; font-size: 22px; font-weight: 600" type="number" min="0" inputmode="numeric"
                   name="counted" [ngModel]="counted()" (ngModelChange)="counted.set($event)" />
          </div>
          @if (diff() !== null) {
            @if (diff() === 0) {
              <div class="alert ok">ยอดตรง</div>
            } @else {
              <div class="alert error">เงิน{{ diff()! < 0 ? 'ขาด' : 'เกิน' }} {{ abs(diff()!) | number }} ฿ — ตรวจรายการเงินสด หรือใส่หมายเหตุ</div>
            }
          }
          <div>
            <label class="label" for="note">หมายเหตุ</label>
            <input id="note" class="input" style="width: 100%" name="note" placeholder="เช่น ทอนเงินผิด" [ngModel]="note()" (ngModelChange)="note.set($event)" />
          </div>
          @if (v.closed) {
            <div class="alert ok" role="status">ปิดยอดแล้ว: นับได้ {{ v.closed.countedCash | number }} ฿ (ต่าง {{ v.closed.difference | number }})
              · {{ v.closed.updatedAt | date: 'HH:mm' }}</div>
          }
          @if (saved()) {
            <div class="alert ok" role="status">{{ saved() }}</div>
          }
          <button class="btn" type="submit" [disabled]="counted() === null || counted() === '' || (!!v.closed && !auth.isOwner())">
            {{ v.closed ? 'แก้ไขการปิดยอด' : 'ปิดยอด' }}
          </button>
          @if (v.closed && !auth.isOwner()) {
            <div class="sub">ปิดยอดแล้ว ถ้าต้องแก้ ให้เจ้าของร้านเข้าระบบ</div>
          }
        </form>
      </div>
    }
  `,
  styles: `
    .line { display: flex; justify-content: space-between; font-size: 15px; }
    .line.big { font-size: 17px; font-weight: 700; border-top: 1px solid var(--line); padding-top: 10px; }
  `,
})
export class ClosePage implements OnInit {
  private api = inject(Api);
  protected auth = inject(Auth);
  protected date = signal(todayInShop());
  protected view = signal<DailyCloseView | null>(null);
  protected counted = signal<number | null | ''>(null);
  protected note = signal('');
  protected error = signal('');
  protected saved = signal('');

  protected diff = computed(() => {
    const c = this.counted();
    const v = this.view();
    return c === null || c === '' || !v ? null : Number(c) - v.expectedCash;
  });
  protected totalHours = computed(() => (this.view()?.staff ?? []).reduce((a, s) => a + s.hours, 0));
  protected abs = Math.abs;

  ngOnInit() {
    this.load();
  }

  changeDate(d: string) {
    if (!d) return;
    this.date.set(d);
    this.load();
  }

  async load() {
    this.error.set('');
    this.saved.set('');
    try {
      const v = await this.api.dailyClose(this.date());
      this.view.set(v);
      this.counted.set(v.closed?.countedCash ?? null);
      this.note.set(v.closed?.note ?? '');
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  async save() {
    try {
      const r = await this.api.saveDailyClose({ businessDate: this.date(), countedCash: Number(this.counted()), note: this.note() || undefined });
      await this.load();
      this.saved.set(r.difference === 0 ? 'ปิดยอดเรียบร้อย ยอดตรง' : `ปิดยอดเรียบร้อย (ต่าง ${r.difference} ฿)`);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
