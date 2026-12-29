import { HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, firstValueFrom, throwError } from 'rxjs';
import { Role, User } from './models';

const TOKEN_KEY = 'shop.token';
const USER_KEY = 'shop.user';

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly token = signal<string | null>(read(TOKEN_KEY));
  readonly user = signal<User | null>(JSON.parse(read(USER_KEY) ?? 'null'));
  readonly isOwner = computed(() => this.user()?.role === 'owner');

  async login(username: string, password: string) {
    const res = await firstValueFrom(this.http.post<{ token: string; user: User }>('/api/auth/login', { username, password }));
    this.token.set(res.token);
    this.user.set(res.user);
    try {
      localStorage.setItem(TOKEN_KEY, res.token);
      localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    } catch {
      /* โหมดส่วนตัวของเบราว์เซอร์: ใช้ได้จนปิดแท็บ */
    }
  }

  logout() {
    this.token.set(null);
    this.user.set(null);
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      /* ignore */
    }
    this.router.navigateByUrl('/login');
  }
}

/** แนบ token ทุก request และพาไปหน้า login เมื่อ token หมดอายุ */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const token = auth.token();
  const authed = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(authed).pipe(
    catchError((err) => {
      if (err.status === 401 && !req.url.endsWith('/auth/login')) auth.logout();
      return throwError(() => err);
    }),
  );
};

/** ต้องล็อกอิน และ (ถ้ากำหนด) ต้องมีบทบาทตามที่ระบุใน route data.roles */
export const authGuard: CanActivateFn = (route) => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!auth.token()) return router.parseUrl('/login');
  const roles = route.data?.['roles'] as Role[] | undefined;
  if (roles && !roles.includes(auth.user()?.role as Role)) return router.parseUrl('/');
  return true;
};
