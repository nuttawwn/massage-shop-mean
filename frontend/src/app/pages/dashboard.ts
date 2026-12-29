import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage, todayInShop } from '../core/api';
import { MonthReport } from '../core/models';

const WEEKDAYS = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

@Component({
  selector: 'app-dashboard',
  imports: [FormsModule, DecimalPipe, PercentPipe],
  template: `
    <div class="page-head">
      <div>
        <h1>รายงานประจำเดือน</h1>
        <div class="sub">{{ r()?.from }} ถึง {{ r()?.to }}</div>
      </div>
      <div>
        <label class="label" for="m">เดือน</label>
        <input id="m" class="input" type="month" [ngModel]="month()" (ngModelChange)="changeMonth($event)" />
      </div>
    </div>
    @if (error()) {
      <div class="alert error" role="alert">{{ error() }}</div>
    }
    @if (r(); as r) {
      <div class="kpis">
        <div class="kpi"><div class="k">ยอดรวมทั้งเดือน</div><div class="v">{{ r.totals.total | number }} ฿</div>
          <div class="s">เฉลี่ย {{ r.averagePerDay | number: '1.0-0' }} ฿ / วัน</div></div>
        <div class="kpi"><div class="k">ลูกค้า</div><div class="v">{{ r.totals.customers | number }}</div>
          <div class="s">เฉลี่ย {{ r.averagePerCustomer | number: '1.0-0' }} ฿ / คน</div></div>
        <div class="kpi"><div class="k">ค่าคอมพนักงาน</div><div class="v">{{ r.totals.commission | number }} ฿</div>
          <div class="s">{{ r.totals.total ? (r.totals.commission / r.totals.total | percent) : '–' }} ของยอด</div></div>
        <div class="kpi"><div class="k">เงินสดคงเหลือ</div><div class="v">{{ r.totals.cashBalance | number }} ฿</div>
          <div class="s">หลังหักค่าคอม</div></div>
      </div>

      <section class="card">
        <div class="page-head" style="margin-bottom: 16px">
          <h2>ยอดรายวัน</h2>
          @if (best(); as b) { <span class="sub">สูงสุด {{ b.max.total | number }} ฿ ({{ dayLabel(b.max.businessDate) }}) · ต่ำสุด {{ b.min.total | number }} ฿ ({{ dayLabel(b.min.businessDate) }})</span> }
        </div>
        @if (bars().length) {
          <div class="table-wrap">
            <div class="chart" role="img" [attr.aria-label]="'กราฟยอดขายรายวัน ' + r.from + ' ถึง ' + r.to">
              @for (b of bars(); track b.date) {
                <div class="bar" [style.height.%]="b.pct" [class.top]="b.top" [title]="dayLabel(b.date) + ': ' + b.total + ' ฿'"></div>
              }
            </div>
          </div>
        } @else {
          <div class="empty">ยังไม่มีข้อมูลเดือนนี้</div>
        }
      </section>

      <div class="row">
        <section class="card stack" style="flex: 1 1 360px; gap: 10px">
          <h2>ยอดเฉลี่ยตามวันในสัปดาห์</h2>
          @for (d of weekdays(); track d.label) {
            <div class="wd"><span class="wl">{{ d.label }}</span>
              <div class="track"><div [style.width.%]="d.pct" [class.top]="d.top"></div></div>
              <span class="wv">{{ d.average | number: '1.0-0' }}</span></div>
          }
        </section>
        <section class="card" style="flex: 1 1 420px">
          <h2 style="margin-bottom: 12px">ยอดรายพนักงาน</h2>
          <div class="table-wrap">
            <table class="t">
              <thead><tr><th scope="col">พนักงาน</th><th scope="col" class="num">ลูกค้า</th><th scope="col" class="num">ชั่วโมง</th>
                <th scope="col" class="num">ยอดขาย</th><th scope="col" class="num">ค่าคอม</th></tr></thead>
              <tbody>
                @for (s of r.staff; track s.staffCode) {
                  <tr><th scope="row">#{{ s.staffCode }}</th><td class="num">{{ s.customers }}</td><td class="num">{{ s.hours }}</td>
                    <td class="num">{{ s.sales | number }}</td><td class="num">{{ s.commission | number }}</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      </div>
    }
  `,
  styles: `
    .chart { min-width: 620px; height: 200px; display: flex; align-items: flex-end; gap: 4px; border-bottom: 1px solid #cbd5d2; }
    .bar { flex: 1; background: #2f8a7e; border-radius: 3px 3px 0 0; min-height: 2px; }
    .top { background: var(--accent) !important; }
    .wd { display: flex; align-items: center; gap: 10px; font-size: 14px; }
    .wl { width: 44px; }
    .wv { width: 50px; text-align: right; }
    .track { flex: 1; height: 14px; background: #eef2f1; border-radius: 7px; }
    .track div { height: 14px; border-radius: 7px; background: #2f8a7e; }
  `,
})
export class DashboardPage implements OnInit {
  private api = inject(Api);
  protected month = signal(todayInShop().slice(0, 7));
  protected r = signal<MonthReport | null>(null);
  protected error = signal('');

  protected bars = computed(() => {
    const days = this.r()?.days ?? [];
    const max = Math.max(1, ...days.map((d) => d.total));
    return days.map((d) => ({ date: d.businessDate, total: d.total, pct: (d.total / max) * 100, top: d.total === max }));
  });
  protected best = computed(() => {
    const days = (this.r()?.days ?? []).filter((d) => d.total > 0);
    if (!days.length) return null;
    return {
      max: days.reduce((a, b) => (b.total > a.total ? b : a)),
      min: days.reduce((a, b) => (b.total < a.total ? b : a)),
    };
  });
  protected weekdays = computed(() => {
    const w = this.r()?.byWeekday ?? [];
    const max = Math.max(1, ...w.map((x) => x.average));
    return w.map((x) => ({ label: WEEKDAYS[x.weekday], average: x.average, pct: (x.average / max) * 100, top: x.average === max && max > 1 }));
  });

  ngOnInit() {
    this.load();
  }

  changeMonth(m: string) {
    if (!m) return;
    this.month.set(m);
    this.load();
  }

  async load() {
    const [y, m] = this.month().split('-').map(Number);
    try {
      this.r.set(await this.api.month(y, m));
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  protected dayLabel(d: string) {
    const [, m, day] = d.split('-').map(Number);
    return `${day} ${MONTHS[m - 1]}`;
  }
}
