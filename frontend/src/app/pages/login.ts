import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/api';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
    <div class="wrap">
      <form class="card stack" (ngSubmit)="submit()">
        <h1>ร้านนวด · หน้าร้าน</h1>
        <div class="sub">เข้าสู่ระบบเพื่อบันทึกรายการ</div>
        <div>
          <label class="label" for="u">ชื่อผู้ใช้</label>
          <input id="u" class="input w" name="username" autocomplete="username" [(ngModel)]="username" required />
        </div>
        <div>
          <label class="label" for="p">รหัสผ่าน</label>
          <input id="p" class="input w" name="password" type="password" autocomplete="current-password" [(ngModel)]="password" required />
        </div>
        @if (error()) {
          <div class="alert error" role="alert">{{ error() }}</div>
        }
        <button class="btn" type="submit" [disabled]="busy() || !username || !password">เข้าสู่ระบบ</button>
      </form>
    </div>
  `,
  styles: `
    .wrap { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
    form { width: min(380px, 100%); }
    .w { width: 100%; }
  `,
})
export class LoginPage {
  private auth = inject(Auth);
  private router = inject(Router);
  protected username = '';
  protected password = '';
  protected busy = signal(false);
  protected error = signal('');

  async submit() {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.login(this.username, this.password);
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
