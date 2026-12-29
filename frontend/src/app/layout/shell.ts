import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth } from '../core/auth';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <nav class="side" aria-label="เมนูหลัก">
        <div class="brand">ร้านนวด · หน้าร้าน</div>
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">บันทึกรายการ</a>
        <a routerLink="/board" routerLinkActive="active">ห้อง &amp; คิว</a>
        <a routerLink="/close" routerLinkActive="active">ปิดยอดวันนี้</a>
        @if (auth.isOwner()) {
          <a routerLink="/reports" routerLinkActive="active">รายงาน</a>
        }
        <div class="who">
          <span>{{ auth.user()?.name || auth.user()?.username }}</span>
          <button type="button" class="link" (click)="auth.logout()">ออกจากระบบ</button>
        </div>
      </nav>
      <main class="content">
        <router-outlet />
      </main>
    </div>
  `,
})
export class Shell {
  protected auth = inject(Auth);
}
