# CredGuard

CredGuard is a Node.js/Express authentication and profile-management starter with a MySQL database and a small browser-based dashboard. It demonstrates cookie-based sessions, CSRF checks, rotating refresh tokens, profile editing, and safely processed avatar uploads.

> **Status:** This is a learning/demo project, not a production-ready identity service. The production gaps at the end of this document are important; review them before handling real users or sensitive data.

## Contents

- [What it does](#what-it-does)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Use the app](#use-the-app)
- [Database and stored data](#database-and-stored-data)
- [API](#api)
- [How security works](#how-security-works)
- [Repository layout](#repository-layout)
- [Current limitations before production use](#current-limitations-before-production-use)
- [License](#license)

## What it does

- Register with a name, email, international phone number, password, and location.
- Sign in using either email or phone from one login form.
- Store access and refresh credentials in `httpOnly` cookies rather than browser storage.
- Refresh short-lived access tokens and revoke a refresh-token family if a rotated token is reused.
- View and update optional profile details.
- Choose, crop, zoom, and upload a profile photo.
- Look up countries, states, and cities through API routes backed by `country-state-city`.

## Technology

| Area | Technology |
|---|---|
| Runtime and API | Node.js, Express |
| Database | MySQL, `mysql2` |
| Authentication | `jsonwebtoken`, `bcryptjs`, `cookie-parser` |
| Input and request protection | `express-validator`, `helmet`, `cors`, `hpp`, `xss-clean`, `express-rate-limit` |
| Avatar upload | Multer memory storage, `file-type`, Sharp |
| Frontend | HTML, CSS, browser JavaScript |
| Tests | Node.js built-in test runner |

## Run locally

### Requirements

- Node.js **20.9 or later** (required by the installed Sharp version)
- npm
- MySQL running locally or reachable from this machine

### 1. Get the code and install dependencies

```bash
git clone https://github.com/dhruvvasvani/credguard.git
cd credguard
npm ci
```

### 2. Configure the environment

Create a `.env` file in the project root. Generate a fresh secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Put the generated value in `JWT_SECRET`; do not commit `.env` or share the secret.

```dotenv
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:5000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_local_mysql_password
DB_NAME=credguard

JWT_SECRET=replace_with_the_generated_64_character_hex_secret
JWT_ISSUER=credguard-api
JWT_AUDIENCE=credguard-web
JWT_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_IN=30d
```

Use the credentials for your local MySQL installation. Startup creates the configured database and the `users` and `refresh_tokens` tables if needed, and adds `users.avatar_url` to an existing schema when missing. The MySQL account therefore needs database/table creation and alteration privileges during initialization. `database.sql` contains the schema and can also be run manually; use the same database name as `DB_NAME`.

### 3. Start the app

```bash
npm run dev
```

Open [http://localhost:5000](http://localhost:5000). For a non-watching start, use `npm start`.

To run the automated tests:

```bash
npm test
```

The automated suite covers CSRF validation, environment/JWT behavior, and image processing. It does not currently run database integration tests or browser automation.

## Use the app

1. Choose **Sign Up** and complete the form. Select a country, state, and city; enter a phone number without the country code because the form adds the selected dial code.
2. On the sign-in form, select **Email** or **Phone**, then enter the email address or registered phone number and password in the single identifier field.
3. On the dashboard, update optional profile fields and save.
4. To change the profile photo, select a JPEG or PNG up to 5 MB, drag it in the square crop area, adjust zoom, choose **Use this crop**, then **Upload Photo**.
5. Use **Logout** to clear the browser's authentication cookies and revoke the current refresh token.

The browser crop is a convenience only. The server independently checks and decodes each uploaded image before storing a newly encoded copy.

### Manual smoke test

- Register a disposable test user, then sign out and verify login works with both that user's email and phone.
- Confirm profile requests fail when signed out and that mutating API calls fail without a valid CSRF header.
- Upload a valid JPEG and PNG; try a renamed non-image and a file larger than 5 MB and confirm the server rejects them.
- Change crop position and zoom before upload; verify the dashboard shows the saved square image afterward.
- Remove the disposable test account from the local database and delete only its generated avatar file after testing; the app has no account-deletion screen.

## Database and stored data

CredGuard currently uses **MySQL** through `mysql2`; PostgreSQL is not configured.

- `users` stores account credentials (bcrypt password hashes), unique email/phone values, optional profile fields, and the relative `avatar_url`.
- `refresh_tokens` stores SHA-256 hashes of refresh tokens, token-family IDs, expiry/revocation timestamps, and a foreign key to the user.
- Avatar image bytes are stored on local disk under `uploads/avatars/`. The database stores only the generated relative path, not the image itself.

Database/table initialization runs at server startup. `database.sql` is the checked-in MySQL schema. There is no migration runner yet; deploy schema changes deliberately and back up the database before applying them.

## API

All API routes use the `/api` prefix. JSON request bodies are limited to 10 KB. State-changing methods (`POST`, `PUT`, `PATCH`, `DELETE`) require a CSRF token, including authentication and upload requests.

### CSRF request flow

1. Call `GET /api/auth/csrf`. The response contains a `csrfToken` and sets a matching `httpOnly` cookie.
2. Keep the cookie and send the returned value in the `X-CSRF-Token` header with every state-changing request.
3. Keep the cookie jar for subsequent authenticated requests.

The included [api_tests.http](./api_tests.http) demonstrates this flow and is ready to use with the VS Code REST Client extension.

### Authentication routes

| Method and path | Purpose |
|---|---|
| `GET /api/auth/csrf` | Issue or reuse a signed CSRF token. |
| `POST /api/auth/register` | Create an account. Requires `name`, `email`, `phone`, and `password`; profile location fields are optional to the API. |
| `POST /api/auth/login` | Sign in with an `identifier` containing either an email or phone number, plus `password`. |
| `POST /api/auth/refresh` | Rotate the refresh token and issue a new access token. |
| `POST /api/auth/logout` | Revoke the current refresh token and clear auth cookies. An already-issued access token can remain valid until it expires. |

Registration example:

```http
POST /api/auth/register
Content-Type: application/json
X-CSRF-Token: <csrf-token>

{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "phone": "+14155552671",
  "password": "StrongPassword123!",
  "country": "United States",
  "state": "California",
  "city": "San Francisco",
  "pincode": "94105"
}
```

Login example (use a phone number in `identifier` instead if preferred):

```http
POST /api/auth/login
Content-Type: application/json
X-CSRF-Token: <csrf-token>

{
  "identifier": "jane@example.com",
  "password": "StrongPassword123!"
}
```

Successful registration and login set cookies; tokens are not returned in the JSON body.

### Profile routes

All profile routes require a valid access-token cookie.

| Method and path | Purpose |
|---|---|
| `GET /api/profile` | Read the signed-in user's profile. |
| `PUT /api/profile` | Update `age`, `country`, `state`, `city`, and `pincode`. Send every value you want to retain; fields omitted from the request are written as `NULL`. |
| `POST /api/profile/avatar` | Upload one multipart file named `avatar`; requires CSRF and allows up to 5 uploads per hour per user. |
| `GET /api/profile/avatar` | Return the signed-in user's processed avatar. |

The upload endpoint accepts JPEG/PNG only and has a 5 MB limit. Avatar files are stored under `uploads/avatars/`, outside the public static directory, with random server-generated names. The image response is authenticated and includes `X-Content-Type-Options: nosniff` and private, no-store caching headers.

### Location routes

| Method and path | Purpose |
|---|---|
| `GET /api/countries` | List countries from the `country-state-city` package. |
| `GET /api/states/:countryCode` | List states for a country ISO2 code such as `IN` or `US`. |
| `GET /api/cities/:stateCode` | List cities for a state code from that package. |

The registration page currently loads its cascading country/state/city choices from the third-party CountriesNow service, with a small fallback list if that service is unavailable. The API routes above use the local `country-state-city` package.

## How security works

- **Passwords:** Hashed with bcryptjs at cost factor 12; plaintext passwords are not stored.
- **Access tokens:** HS256 JWTs with issuer and audience checks, restricted to 15 minutes or less.
- **Refresh tokens:** Random opaque tokens are stored as SHA-256 hashes in MySQL, scoped to `/api/auth`, rotated on refresh, and revoked by family if reuse is detected.
- **Cookies:** The `token` access cookie, `refreshToken` cookie (scoped to `/api/auth`), and `csrfToken` cookie are `httpOnly` and `SameSite=Strict`. The `Secure` flag is enabled when `NODE_ENV=production`; local HTTP development does not use it.
- **CSRF:** Mutating requests must include the signed token from the CSRF endpoint in both the cookie and request header.
- **Database access:** Application queries use parameter placeholders with `mysql2` prepared execution.
- **Validation:** `express-validator` checks registration, login, and profile fields on the server. Passwords require at least eight characters, an uppercase letter, a digit, and a special character. Phone registration requires a country-code-prefixed number.
- **Avatars:** Multer holds the upload in memory, the server checks file signatures and image format, rejects invalid/animated or oversized-pixel inputs, then Sharp rotates, square-crops, resizes to 512×512, and re-encodes the image. Metadata and the original uploaded bytes are not served. The server never uses the original filename.
- **HTTP protections:** Helmet enables HSTS, frame denial, and `nosniff`; JSON request size is capped; CORS uses the configured frontend origin.
- **Request middleware:** HPP and `xss-clean` are enabled as additional request protections; they do not replace server-side validation or safe output handling.
- **Abuse controls:** API-wide rate limiting is 100 requests per IP per 15 minutes. Registration and login have a separate five-request-per-IP window; failed login attempts also trigger progressively longer IP blocks.
- **Login errors:** Failed logins use a generic message, but registration reports duplicate email/phone errors and can reveal whether an account exists.

## Repository layout

```text
config/       Environment validation and MySQL pool/schema initialization
controllers/  Authentication, profile/avatar, and location handlers
middleware/   CSRF, authentication, rate limiting, upload parsing, errors
public/       Sign-in/sign-up pages, dashboard, styles, browser JavaScript
routes/       API route definitions
test/         Node test-runner tests for CSRF, config/JWT, and image processing
utils/        JWT and avatar image helpers
api_tests.http REST Client examples
database.sql  MySQL schema
server.js     Express setup and startup
```

## Current limitations before production use

This project does **not** currently include:

- Email verification, password reset, two-factor authentication, account deletion, email/phone/password change flows, avatar removal, or admin/role management.
- Redis or another shared rate-limit/lockout store. Current counters are in memory and do not coordinate across multiple server instances.
- A database migration system, enforced database TLS, or a least-privilege production database setup. Startup currently creates the database and performs schema initialization.
- Persistent/object storage for avatars. Local `uploads/` files can be lost on ephemeral hosting and are not shared across instances.
- An enabled Content Security Policy. Helmet's CSP is explicitly disabled for the current frontend; add and test a restrictive policy before production.
- Structured security audit logs, monitoring, a CI workflow, Docker configuration, or automated browser/integration tests.

Before deploying, use HTTPS, set `NODE_ENV=production`, use a secret manager and a strong environment-specific JWT secret, configure the exact `FRONTEND_URL`, and provide durable private avatar storage. Also review proxy/IP handling, CSP, database TLS/permissions and production error responses; replace in-memory limits with a shared store for multi-instance deployments. Do not use a MySQL root account for a production service.

The signup location dropdown calls CountriesNow directly from the browser. Replace it with a trusted/self-hosted source if you need to avoid third-party availability or data requests.

## License

No `LICENSE` file is currently included. Add the license you intend to use before publishing or redistributing this project.
