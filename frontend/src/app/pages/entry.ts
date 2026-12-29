import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Api, PAYMENT_LABEL, errorMessage, nowInShop, todayInShop } from '../core/api';
import { BoardRoom, Payment, Room, Service, Staff, Transaction } from '../core/models';

@Component({
  selector: 'app-entry',
  imports: [FormsModule, DecimalPipe, DatePipe],
  templateUrl: './entry.html',
  styles: `
    .form { flex: 1 1 420px; }
    .list { flex: 1 1 460px; }
    .two { display: flex; flex-wrap: wrap; gap: 16px; }
    .total { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      background: var(--brand-soft); border-radius: 12px; padding: 14px 16px; }
    .price { font-size: 30px; font-weight: 700; color: var(--brand); }
    .void-box { display: flex; gap: 6px; }
    .void-box .input { height: 36px; font-size: 14px; width: 120px; }
    .kpi3 { flex: 0 1 560px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .compact th, .compact td { padding: 10px 8px; }
    @media (max-width: 700px) { .kpi3 { grid-template-columns: 1fr 1fr; } }
  `,
})
export class EntryPage implements OnInit {
  private api = inject(Api);
  protected readonly payLabel = PAYMENT_LABEL;
  protected readonly payments: Payment[] = ['cash', 'card', 'qr'];

  protected date = signal(todayInShop());
  protected staff = signal<Staff[]>([]);
  protected rooms = signal<Room[]>([]);
  protected services = signal<Service[]>([]);
  protected list = signal<Transaction[]>([]);
  protected board = signal<BoardRoom[]>([]);

  // ฟอร์ม
  protected roomId = signal('');
  protected staffId = signal('');
  protected type = signal('');
  protected hours = signal(0);
  protected timeIn = signal(nowInShop());
  protected payment = signal<Payment>('cash');
  protected note = signal('');

  protected saving = signal(false);
  protected error = signal('');
  protected message = signal('');
  protected voidingId = signal<string | null>(null);
  protected voidReason = signal('');

  protected activeStaff = computed(() => this.staff().filter((s) => s.active));
  protected activeRooms = computed(() => this.rooms().filter((r) => r.active));
  protected types = computed(() => [...new Set(this.services().filter((s) => s.active).map((s) => s.type))]);
  protected hoursOptions = computed(() =>
    this.services().filter((s) => s.active && s.type === this.type()).map((s) => s.hours).sort((a, b) => a - b),
  );
  protected service = computed(() => this.services().find((s) => s.type === this.type() && s.hours === this.hours()));
  protected selectedStaff = computed(() => this.staff().find((s) => s._id === this.staffId()));
  protected commission = computed(() => (this.service()?.hours ?? 0) * (this.selectedStaff()?.commissionPerHour ?? 0));
  protected timeOut = computed(() => {
    const [h, m] = this.timeIn().split(':').map(Number);
    if (Number.isNaN(h) || !this.service()) return '–';
    const end = h * 60 + m + this.service()!.hours * 60;
    return `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  });
  protected busyRooms = computed(() => new Map(this.board().filter((r) => r.status === 'busy').map((r) => [r.id, r])));
  protected canSave = computed(() => !!(this.roomId() && this.staffId() && this.service() && /^\d{2}:\d{2}$/.test(this.timeIn())));

  protected live = computed(() => this.list().filter((t) => !t.voidedAt));
  protected totals = computed(() => {
    const l = this.live();
    const sum = (f: (t: Transaction) => boolean) => l.filter(f).reduce((a, t) => a + t.amount, 0);
    return {
      total: sum(() => true),
      cash: sum((t) => t.payment === 'cash'),
      other: sum((t) => t.payment !== 'cash'),
      customers: l.reduce((a, t) => a + t.customerCount, 0),
    };
  });

  async ngOnInit() {
    try {
      const [staff, rooms, services] = await Promise.all([this.api.staff(), this.api.rooms(), this.api.services()]);
      this.staff.set(staff);
      this.rooms.set(rooms);
      this.services.set(services);
      if (this.types().length) this.pickType(this.types()[0]);
      await this.refresh();
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  async refresh() {
    const [list, board] = await Promise.all([this.api.transactions(this.date()), this.api.board(this.date())]);
    this.list.set(list);
    this.board.set(board.rooms);
  }

  pickType(type: string) {
    this.type.set(type);
    const opts = this.hoursOptions();
    if (!opts.includes(this.hours())) this.hours.set(opts[0] ?? 0);
  }

  async save() {
    const service = this.service();
    if (!service) return;
    this.saving.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const t = await this.api.createTransaction({
        businessDate: this.date(), roomId: this.roomId(), staffId: this.staffId(), serviceId: service._id,
        timeIn: this.timeIn(), payment: this.payment(), note: this.note() || undefined,
      });
      this.message.set(`บันทึกแล้ว: ${t.roomName} · #${t.staffCode} · ${t.serviceType} ${t.hours} ชม · ${t.amount} ฿`);
      this.roomId.set('');
      this.note.set('');
      await this.refresh();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  async confirmVoid(t: Transaction) {
    try {
      await this.api.voidTransaction(t._id, this.voidReason());
      this.voidingId.set(null);
      this.voidReason.set('');
      await this.refresh();
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}
