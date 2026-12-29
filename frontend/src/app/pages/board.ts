import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Board } from '../core/models';

const fmt = (mins: number) => `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;

@Component({
  selector: 'app-board',
  imports: [RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1>ห้อง &amp; คิวพนักงาน</h1>
        <div class="sub">อัปเดตทุก 30 วินาที · ตอนนี้ {{ board()?.now ?? '–' }}</div>
      </div>
      <div class="legend">
        <span><i class="sw free"></i>ว่าง {{ counts().free }}</span>
        <span><i class="sw busy"></i>มีลูกค้า {{ counts().busy }}</span>
      </div>
    </div>
    @if (error()) {
      <div class="alert error" role="alert">{{ error() }}</div>
    }
    <div class="row">
      <section class="grid">
        @for (r of board()?.rooms ?? []; track r.id) {
          @if (r.status === 'busy') {
            <div class="room busy" [class.soon]="(r.minutesLeft ?? 99) <= 10">
              <div class="top"><b>{{ r.name }}</b><span class="left">เหลือ {{ left(r.minutesLeft!) }}</span></div>
              <div>#{{ r.staffCode }} · {{ r.serviceType }} {{ r.hours }} ชม</div>
              <div class="sub">{{ r.timeIn }} → {{ r.timeOut }}</div>
              <div class="bar"><div [style.width.%]="progress(r.minutesLeft!, r.hours!)"></div></div>
            </div>
          } @else {
            <div class="room free">
              <b>{{ r.name }}</b>
              <div class="sub">ว่าง</div>
              <a class="btn small" routerLink="/">+ รับลูกค้า</a>
            </div>
          }
        }
      </section>
      <aside class="card stack queue">
        <h2>คิวพนักงาน (วนคิว)</h2>
        <div class="sub">คนบนสุดที่ว่าง = คิวถัดไป (รับลูกค้าน้อยสุดวันนี้)</div>
        @for (q of board()?.queue ?? []; track q.id; let i = $index) {
          <div class="q" [class.next]="i === 0 && !q.busyUntil" [class.busy]="q.busyUntil">
            <b class="n">{{ q.busyUntil ? '–' : i + 1 }}</b>
            <div style="flex: 1">
              <b>#{{ q.code }}{{ q.nickname ? ' ' + q.nickname : '' }}</b>
              <div class="sub">
                @if (q.busyUntil) { {{ q.roomName }} ถึง {{ q.busyUntil }} } @else { ว่าง }
                · วันนี้ {{ q.customersToday }} คิว
              </div>
            </div>
            @if (i === 0 && !q.busyUntil) { <span class="tag">คิวถัดไป</span> }
          </div>
        }
      </aside>
    </div>
  `,
  styles: `
    .legend { display: flex; gap: 16px; font-size: 14px; }
    .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
    .sw.free { background: var(--ok-bg); border: 1px solid var(--brand); }
    .sw.busy { background: var(--busy-bg); border: 1px solid #b45309; }
    .grid { flex: 999 1 560px; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
    .room { border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 6px; }
    .room.free { background: var(--ok-bg); border: 1px solid #a9d3c9; }
    .room.free .btn { display: flex; align-items: center; justify-content: center; text-decoration: none; margin-top: 6px; }
    .room.busy { background: var(--busy-bg); border: 1px solid var(--busy-line); }
    .room.soon { border: 2px solid #b45309; }
    .top { display: flex; justify-content: space-between; }
    .left { font-size: 13px; color: var(--busy-ink); }
    .bar { height: 6px; background: #f3d8ba; border-radius: 3px; }
    .bar div { height: 6px; background: #b45309; border-radius: 3px; }
    .queue { flex: 1 1 280px; gap: 10px; }
    .q { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 12px; background: var(--ground); }
    .q.next { background: var(--ok-bg); border: 2px solid var(--brand); }
    .q.busy { background: #fbf3ea; }
    .n { font-size: 20px; width: 28px; }
    .tag { font-size: 12px; font-weight: 600; color: var(--brand); }
  `,
})
export class BoardPage implements OnInit, OnDestroy {
  private api = inject(Api);
  protected board = signal<Board | null>(null);
  protected error = signal('');
  private timer?: ReturnType<typeof setInterval>;

  protected counts = computed(() => {
    const rooms = this.board()?.rooms ?? [];
    return { free: rooms.filter((r) => r.status === 'free').length, busy: rooms.filter((r) => r.status === 'busy').length };
  });

  ngOnInit() {
    this.load();
    this.timer = setInterval(() => this.load(), 30_000);
  }
  ngOnDestroy() {
    clearInterval(this.timer);
  }

  async load() {
    try {
      this.board.set(await this.api.board());
      this.error.set('');
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  protected left = fmt;
  protected progress = (minutesLeft: number, hours: number) => Math.max(0, Math.min(100, 100 - (minutesLeft / (hours * 60)) * 100));
}
