# Courier & Logistics Management Platform — API

Category: Logistics / Operations

All responses use the envelope `{ success, statusCode, message, data, meta? }`.
Auth is a JWT stored in the `accessToken` cookie (a `Bearer` token is also accepted).
`resources` in the original brief maps to **shipments**; every endpoint below is
scoped by role (customer → own shipments, courier → assigned shipments, admin → all).

## Authentication

| Method | Path                           | Access                                                                                |
| ------ | ------------------------------ | ------------------------------------------------------------------------------------- |
| POST   | `/api/v1/auth/register`        | public (creates a CUSTOMER)                                                           |
| POST   | `/api/v1/auth/login`           | public                                                                                |
| POST   | `/api/v1/auth/refresh-token`   | refresh cookie (or body `{ refreshToken }`) - rotates tokens                          |
| GET    | `/api/v1/auth/me`              | any logged-in user                                                                    |
| POST   | `/api/v1/auth/logout`          | any logged-in user - revokes current session and clears cookies                       |
| POST   | `/api/v1/auth/logout-all`      | any logged-in user - revokes all own active sessions and clears cookies               |
| GET    | `/api/v1/auth/sessions`        | any logged-in user - lists own active sessions                                        |
| POST   | `/api/v1/auth/forgot-password` | public, body `{ email }` - sends 6-digit OTP by email                                 |
| POST   | `/api/v1/auth/verify-otp`      | public, body `{ email, otp }`                                                         |
| POST   | `/api/v1/auth/reset-password`  | public, body `{ email, otp, newPassword }` - OTP is single-use, revokes all sessions  |
| POST   | `/api/v1/auth/google`          | public, body `{ idToken }` - verifies Google ID token, signs in or registers CUSTOMER |

Login, registration and Google sign-in each create a tracked `sessions` row (IP, user-agent,
expiry) storing only the SHA-256 hash of the refresh token. Every `refresh-token` call rotates
both tokens in place (no duplicate sessions); replaying an old refresh token revokes all of that
user's sessions and writes a `REFRESH_TOKEN_REUSE_DETECTED` audit entry. Access tokens are bound
to their session and stop working immediately on logout, logout-all, password reset or reuse
detection. `GET /api/v1/auth/sessions` returns only `id`, `ipAddress`, `userAgent`, `createdAt`,
`expiresAt`, `lastUsedAt`, `current` — never tokens or hashes.

Welcome email (`template/welcome.ejs`) is sent on registration and Google account creation;
password-reset OTP email (`template/forgot-password.ejs`) is sent on forgot-password.
OTP hashes are stored in `verifications` with a 5-minute expiry (configurable) and a 60-second resend cooldown (Redis-backed when `REDIS_URL` is set).

## User / Profile

| Method | Path               | Access |
| ------ | ------------------ | ------ |
| GET    | `/api/v1/users/me` | any    |
| PATCH  | `/api/v1/users/me` | any    |

## Shipments (core resource)

| Method | Path                            | Access                    | Notes                                                                   |
| ------ | ------------------------------- | ------------------------- | ----------------------------------------------------------------------- |
| POST   | `/api/v1/shipments`             | CUSTOMER, ADMIN           | price computed from PricingRule, status `AWAITING_PAYMENT`              |
| GET    | `/api/v1/shipments`             | any (scoped)              | `?page=1&limit=10&status=&serviceType=&q=`                              |
| GET    | `/api/v1/shipments/search?q=`   | any (scoped)              | tracking no., sender/recipient name & phone                             |
| GET    | `/api/v1/shipments/my-assigned` | COURIER, ADMIN            | `?status=`                                                              |
| GET    | `/api/v1/shipments/:id`         | any (scoped)              | timeline, transfers, payments                                           |
| PATCH  | `/api/v1/shipments/:id`         | CUSTOMER, ADMIN           | only while `AWAITING_PAYMENT`; re-prices if hubs/weight/service changed |
| DELETE | `/api/v1/shipments/:id`         | CUSTOMER, ADMIN           | soft delete                                                             |
| POST   | `/api/v1/shipments/:id/assign`  | ADMIN                     | body `{ courierId }`                                                    |
| PATCH  | `/api/v1/shipments/:id/status`  | COURIER (assigned), ADMIN | body `{ status, note? }` — state machine enforced                       |
| POST   | `/api/v1/shipments/:id/cancel`  | CUSTOMER, ADMIN           | only before `PICKED_UP`                                                 |

### Shipment state machine

```
AWAITING_PAYMENT → PICKUP_REQUESTED → COURIER_ASSIGNED → PICKED_UP
  → AT_ORIGIN_HUB → IN_TRANSIT → AT_DESTINATION_HUB → OUT_FOR_DELIVERY → DELIVERED
OUT_FOR_DELIVERY → DELIVERY_FAILED → OUT_FOR_DELIVERY | RETURN_IN_TRANSIT → RETURNED
CANCELLED allowed from AWAITING_PAYMENT, PICKUP_REQUESTED, COURIER_ASSIGNED
```

Pricing: `baseCents + perKgCents × ceil(weightGrams / 1000) + crossZoneCents`
(cross-zone when origin and destination hubs are in different zones).

Courier earns 80% of the shipment amount on `DELIVERED`.

## Payments

| Method | Path                                    | Access          | Notes                                                     |
| ------ | --------------------------------------- | --------------- | --------------------------------------------------------- |
| POST   | `/api/v1/payments/initiate`             | CUSTOMER, ADMIN | body `{ shipmentId }`; reuses a pending attempt           |
| POST   | `/api/v1/payments/webhook`              | public          | `x-webhook-secret` header; idempotent via `stripe_events` |
| GET    | `/api/v1/payments/:id`                  | owner, ADMIN    |                                                           |
| GET    | `/api/v1/payments/shipment/:shipmentId` | owner, ADMIN    | payment attempts                                          |

Supported webhook events: `checkout.session.completed`, `payment_intent.succeeded`
(mark PAID and move the shipment to `PICKUP_REQUESTED`),
`checkout.session.expired`, `payment_intent.payment_failed`.

## Admin

| Method | Path                                  | Access                      |
| ------ | ------------------------------------- | --------------------------- |
| GET    | `/api/v1/admin/users`                 | ADMIN — `?role=&status=&q=` |
| PATCH  | `/api/v1/admin/users/:id/role`        | ADMIN                       |
| PATCH  | `/api/v1/admin/users/:id/status`      | ADMIN                       |
| PATCH  | `/api/v1/admin/users/:id/active`      | ADMIN                       |
| DELETE | `/api/v1/admin/users/:id`             | ADMIN (archive)             |
| GET    | `/api/v1/admin/dashboard-stats`       | ADMIN (alias: `/dashboard`) |
| GET    | `/api/v1/admin/audit-logs`            | ADMIN (alias: `/logs`)      |
| GET    | `/api/v1/admin/couriers/:id/earnings` | ADMIN                       |

## Zones, Hubs & Pricing (admin)

| Method | Path                           | Access                |
| ------ | ------------------------------ | --------------------- |
| GET    | `/api/v1/zones`                | ADMIN                 |
| POST   | `/api/v1/zones`                | ADMIN                 |
| DELETE | `/api/v1/zones/:id`            | ADMIN                 |
| GET    | `/api/v1/hubs`                 | ADMIN — `?zoneId=&q=` |
| POST   | `/api/v1/hubs`                 | ADMIN                 |
| PATCH  | `/api/v1/hubs/:id`             | ADMIN                 |
| DELETE | `/api/v1/hubs/:id`             | ADMIN                 |
| GET    | `/api/v1/pricing`              | public                |
| PUT    | `/api/v1/pricing/:serviceType` | ADMIN                 |

## Env additions

```
PAYMENT_CHECKOUT_BASE_URL=https://checkout.example.com/session
PAYMENT_WEBHOOK_SECRET=change-me

OTP_EXPIRY_MINUTES=10
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
GOOGLE_CLIENT_ID=
REDIS_URL=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```
