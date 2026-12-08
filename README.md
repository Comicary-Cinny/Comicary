# 🎨 Comicary - Webtoon Reader with Authentication

A full-stack web application for uploading, browsing, and managing webtoon/comic titles with real user authentication.

## 🚀 Quick Start

### Prerequisites
- Node.js v14+ and npm

### Installation & Running

Copy `.env.example` to `.env` and set the required private values before starting the server.

```bash
# Install dependencies
npm install

# Start the server
npm start
```

The server will run on **http://localhost:3000** and serve the frontend at the root path.

### Access the App
- Open **http://localhost:3000** in your browser
- Click "Sign Up" to create an account
- Create an account with a username and a unique password of at least 12 characters
- Sign in and upload your comic titles

---

## 🔐 Authentication Features

### Sign Up / Sign In
- Username-based authentication with bcryptjs password hashing
- New passwords must be at least 12 characters
- JWT token-based sessions (7-day expiry)
- Rate-limited authentication endpoints
- Automatic login for returning users

---

## 📁 Project Structure

```
comicary/
├── server.js              # Express backend server
├── package.json           # Dependencies & scripts
├── .env                   # Configuration (JWT_SECRET, SMTP settings)
├── comicary.db           # SQLite database (auto-created)
└── public/
    ├── index.html        # Frontend UI
    ├── script.js         # Authentication & app logic
    └── style.css         # Styling
```

---

## 🗄️ Database Schema

### Users Table
- `id`: UUID primary key
- `email`: Unique email address
- `password`: Hashed password
- `name`: User display name
- `isVerified`: Account verification status
- `createdAt`: Account creation timestamp

### Verification Codes Table
- `id`: UUID
- `email`: User email
- `code`: 6-digit verification code
- `expiresAt`: Code expiry time (10 minutes)
- `attempts`: Failed attempt count

### Uploads Table
- `id`: UUID
- `title`: Comic title name
- `image`: Base64-encoded image data
- `uploadedBy`: User email
- `uploadedAt`: Upload timestamp

---

## 🔌 API Endpoints

### Authentication

**POST `/api/auth/signup`**
```json
{
  "username": "comic_fan",
  "password": "use-a-unique-password-with-12-plus-characters"
}
```

**POST `/api/auth/signin`**
```json
{
  "username": "comic_fan",
  "password": "use-a-unique-password-with-12-plus-characters"
}
```
Both return a JWT and user profile on success.

### Uploads

**GET `/api/uploads`**
- Get published titles (max 50) without a token
- `?status=pending` requires a token and returns only the account's submissions, or all pending submissions for admins
- Returns array of uploads with metadata

**POST `/api/uploads`**
- Requires: `Authorization: Bearer <token>` header
- Body: `{ title, image: "data:image/png;base64,..." }`

**GET `/api/uploads/:id/image`**
- Retrieve encoded image for a specific upload

### Community reports

**POST `/api/reports`**
- Requires: `Authorization: Bearer <token>` header
- Body: `{ targetType: "title" | "comment", targetId, reason, details? }`
- Reasons: `inappropriate`, `spam`, `copyright`, or `other`
- Reports are rate-limited and duplicate open reports by the same account are rejected

**GET `/api/reports`**
- Admin only; returns up to 100 open reports for the moderation queue

**PATCH `/api/reports/:id`**
- Admin only; body status must be `dismissed` or `actioned`

**DELETE `/api/comments/:id`**
- Admin only; removes a reported comment
- Admins can remove reported title listings through `DELETE /api/uploads/:id`

The Browse page filters published title metadata by author and genre. Pending submissions remain private and are reviewed in the admin publishing queue.

---

## ⚙️ Configuration (.env)

Copy `.env.example` to `.env` and set your own values. `DATABASE_URL` must be a MongoDB URI. Generate a strong JWT secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set a unique `ADMIN_USERNAME` and `ADMIN_PASSWORD`; the server creates this admin account on first startup and updates its password from the environment on subsequent starts. Never commit `.env` or put these values in frontend files. For Docker deployments, provide the same variables through the container runtime.
By default, cross-origin browser requests are disabled. Set `CORS_ORIGINS` to a comma-separated list of trusted origins only if your frontend is hosted on another origin.
If the server is behind a reverse proxy, set `TRUST_PROXY_HOPS` to the exact number of trusted proxy hops so IP-based rate limits use the real client IP; leave it blank otherwise.

```env
PORT=3000
NODE_ENV=development
DATABASE_URL=mongodb+srv://<database-user>:<database-password>@<cluster-host>/comicary
JWT_SECRET=<at-least-32-random-characters>
ADMIN_USERNAME=<your-admin-username>
ADMIN_PASSWORD=<unique-password-at-least-12-characters>
CORS_ORIGINS=
TRUST_PROXY_HOPS=
```

Frontend HTML, CSS, and JavaScript are downloaded by each browser and can be inspected with developer tools. Do not put credentials, private keys, or sensitive server logic in `public/`; keep those on the server and protect them with environment variables.
Keyboard/context-menu deterrents only discourage casual copying; they cannot prevent screenshots or inspection through browser menus, network tools, or JavaScript-disabled browsers.

---

## 🧪 Testing the App

### Default Test Flow
1. **Sign Up**: Choose a username and unique password (12+ characters)
2. **Sign In**: Log in to your account
3. **Upload**: Add comic titles with cover images
4. **Browse**: View published titles and your bookmarks

---

## 🛡️ Security Features

✅ **Password Hashing**: bcryptjs (10-salt rounds)
✅ **JWT Tokens**: 7-day expiry, signed with secret
✅ **CORS**: Disabled by default; configurable origin allowlist
✅ **Rate limits**: Authentication, comment, and report submissions are throttled
✅ **Authorization**: Pending submissions and images are restricted to their owner and admins
✅ **Moderation**: Signed-in users can report titles and comments; admins can review reports and remove content
✅ **Input validation**: Password strength, image data, and profile fields are checked
✅ **Response headers**: MIME sniffing and framing protections enabled

---

## 📧 Email Service Setup

### Development (Default - Ethereal)
No setup needed! Emails show up in console preview links.

### Production (Gmail SMTP)
1. Enable 2-Factor Authentication in Gmail
2. Generate App Password
3. Update `.env`:
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-app-password
NODE_ENV=production
```

---

## 🐛 Troubleshooting

**"Cannot connect to server"**
- Make sure `npm start` is running
- Check port 3000 is not blocked
- Verify API_URL in public/script.js

**"Email not received"**
- In dev mode, check console for Ethereal preview link
- In production, verify SMTP settings in .env

**"Verification code invalid"**
- Codes expire after 10 minutes
- Request a new code by signing in again

---

## 📝 Notes

- Images are stored as base64 in SQLite (fine for small projects, use S3/CDN for production)
- Session tokens expire after 7 days (configurable in server.js)
- Database stores all users and uploads permanently until .db file is deleted

---

## 📄 License

MIT - Free to use for personal and commercial projects
