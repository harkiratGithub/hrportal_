# PeopleHub — HR Portal (Angular 22 + ASP.NET Core 10)

Full-stack HR app with two roles:

| Role | Signs in with | Can do |
|---|---|---|
| **HR / Admin** | username + password | Dashboard KPIs & charts, manage employees (add / edit / deactivate), approve or reject leave, company-wide attendance |
| **Employee** | Employee ID (e.g. `EMP1001`) + password | Own dashboard, attendance history, leave balances, upcoming leave, apply / cancel leave, profile, change password |

## Run it

Prerequisites: **.NET SDK 10.0.x** and **Node.js 22.22+, 24.15+ or 26+**.

```bash
# 1) API  → http://localhost:5080  (creates + seeds hr.db on first start)
cd backend/HrApp.Api
dotnet run --launch-profile http

# 2) Web  → http://localhost:4200  (proxies /api to :5080)
cd frontend
npm install
npm start
```

### Demo accounts

| Portal | Login | Password |
|---|---|---|
| HR | `admin` | `Admin@123` |
| HR | `hr.manager` | `Hr@12345` |
| Employee | `EMP1001` … `EMP1060` | `Emp@1234` |

`EMP1008`, `EMP1027` and `EMP1046` are **Inactive** and are refused at login (shows the deactivated-account path).
Dummy data is generated relative to the first start date. To regenerate it, stop the API and delete `backend/HrApp.Api/hr.db`
(or set `Database:ResetOnStartup` to `true`).

## Versions (all mutually compatible)

| Layer | Package | Version | Why it fits |
|---|---|---|---|
| Runtime | .NET SDK / ASP.NET Core | **10.0** (SDK 10.0.404) | Current LTS |
| API | Microsoft.AspNetCore.Authentication.JwtBearer | **10.0.15** | Same major as the runtime (11.x targets net11 only) |
| API | Microsoft.EntityFrameworkCore.Sqlite | **10.0.15** | EF Core 10 ↔ .NET 10 |
| API | Microsoft.AspNetCore.OpenApi | **10.0.15** | Template default |
| API | BCrypt.Net-Next | **4.2.0** | netstandard2.0+, works on .NET 10 |
| Web | Angular (core, router, forms, common, CLI, build) | **22.3.0** | All Angular packages on the same version |
| Web | TypeScript | **~6.0.2** | Version required by Angular 22 compiler |
| Web | RxJS | **~7.8** | Angular 22 peer range |
| Web | Node.js | **26.14** used (22.22+ / 24.15+ / 26+ supported) | From `@angular/core` engines |
| DB | SQLite | via EF Core provider | Zero-install file DB |

No UI component library is used — pagination, sorting headers, badges, modal and charts are small in-house components, so there are no extra peer-dependency constraints.

## Approach

### Backend (`backend/HrApp.Api`)
- **Layering**: Controllers → EF Core `AppDbContext` → SQLite. DTOs (records) keep entities out of the API surface; LINQ projections (`QueryHelpers`) select only needed columns.
- **Authentication**: `POST /api/auth/login` takes `loginType` (`HR` | `Employee`), `loginId`, `password`.
  - Passwords hashed with **BCrypt**.
  - Signed **JWT (HS256)**, 60 min, carrying `sub`, `jti`, `role`, `employee_id`.
  - **Account lockout** after 5 wrong passwords (15 min) and a per-IP **rate limiter** on login (10/min).
  - Same error message for unknown user / wrong role / wrong password (no account enumeration).
  - **Logout** revokes the token's `jti` server-side (in-memory denylist checked on every request), so a logged-out token is rejected with 401.
- **Authorization**: `[Authorize(Roles = "HR")]` on HR controllers, `[Authorize(Roles = "Employee")]` on `/api/me/*`. Employee endpoints always scope by the `employee_id` claim — never by an id from the client.
- **Validation**: DataAnnotations + `IValidatableObject` for cross-field rules (date ranges, age 18–70, weekend-only ranges, reject needs a comment), plus business checks in controllers (overlapping leave, insufficient balance, duplicate email). Errors return RFC 9110 `ValidationProblemDetails` keyed by field.
- **Paging / filtering / sorting** are done **server-side** (`page`, `pageSize` 1–100, `sortBy` from a whitelist, `sortDir` asc|desc, filters). Responses are `PagedResult<T>`.
- **Dummy data**: `DataSeeder` with a fixed random seed → 60 employees in 7 departments, ~90 days of weekday attendance, past and upcoming leave (pending/approved/rejected), statuses derived consistently (e.g. an approved leave covering today ⇒ employee is *On Leave*).

### Frontend (`frontend`)
- **Angular 22 standalone components, zoneless, OnPush by default**: all UI state is held in **signals**; lazy-loaded routes per page.
- **Auth**: `AuthService` (signal session in `sessionStorage`, auto-logout at token expiry), functional `authInterceptor` (adds Bearer token; 401 → logout, 403/429/5xx/offline → toast), guards `authGuard`, `roleGuard('HR' | 'Employee')`, `guestGuard`. `returnUrl` is only honoured inside the user's own area.
- **Logout**: sidebar + top-bar buttons with a confirm dialog → server-side revoke → back to login.
- **Validation on every form** (Reactive Forms): login (pattern switches with role), add/edit employee, apply leave (not in past, end ≥ start, live working-day count vs. balance), review leave (comment required when rejecting), change password (strength + match), and the filter forms (max length, From ≤ To, no future dates). Server-side field errors are mapped back onto the same controls (`applyServerErrors`).
- **Tables**: `PagedList` helper (signals + `switchMap` to cancel stale requests) drives pagination (page numbers, first/prev/next/last, rows per page), sortable headers (click or keyboard, `aria-sort`), and debounced filters.
- **Color coding** from one map (`TONES` in `shared/ui.ts`): employee status (Active green, Probation blue, On Leave amber, Inactive red), attendance (Present green, Late amber, WFH blue, Half day purple, Absent red, On leave gray), leave status (Pending amber, Approved green, Rejected red, Cancelled gray), leave types, employment types; plus tinted rows (absent/late/inactive), status stripes on leave rows, KPI accents, and leave-balance meters that turn amber/red as balance runs low. Every color is paired with a text label, never color alone.

## API overview

| Method | Path | Role |
|---|---|---|
| POST | `/api/auth/login` · `/api/auth/logout` · `/api/auth/change-password` · GET `/api/auth/me` | any / signed-in |
| GET | `/api/hr/dashboard` | HR |
| GET/POST | `/api/employees` · GET/PUT/DELETE `/api/employees/{id}` | HR |
| GET | `/api/leaves` · PUT `/api/leaves/{id}/review` | HR |
| GET | `/api/attendance` · `/api/attendance/summary` | HR |
| GET | `/api/me/dashboard` · `/api/me/leave-balances` · `/api/me/attendance` (+`/summary`) · `/api/me/leaves` | Employee |
| POST | `/api/me/leaves` · `/api/me/leaves/{id}/cancel` | Employee |
| GET | `/api/lookups` | signed-in |

## Production notes
- Move `Jwt:Key` out of `appsettings.Development.json` into user-secrets / a vault (startup refuses keys under 32 bytes).
- Replace the in-memory revocation list with Redis or a DB table when running more than one instance, and consider refresh tokens / HttpOnly cookies.
- Swap SQLite for SQL Server/PostgreSQL by changing the EF provider and connection string.
