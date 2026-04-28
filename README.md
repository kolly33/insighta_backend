# Insighta Labs+ Backend API

A secure, production-ready demographic intelligence API with OAuth authentication, role-based access control, and multi-interface support (API, CLI, Web Portal).

## Stage 3: Secure Access & Multi-Interface Integration

This backend serves as the core of Insighta Labs+, an internal platform for Analysts and Engineers to query demographic profiles with secure authentication and role-based permissions.

## System Architecture

```
┌─────────────────────────┐
│   Web Portal (React)    │  ├─ OAuth Login
│                         │  ├─ Profile List
│                         │  └─ Dashboard
└──────────┬──────────────┘
           │
┌──────────┴─────────────────┐
│  CLI Tool (Node.js)        │  ├─ insighta login
│                            │  ├─ insighta profiles list
│                            │  └─ insighta profiles export
└──────────┬────────────────┘
           │
┌──────────┴──────────────────────┐
│   Insighta Labs+ Backend API     │  ├─ Auth (OAuth + JWT)
│   (Express.js + MongoDB)        │  ├─ Profiles (CRUD + Search + Export)
│                                 │  ├─ Rate Limiting & Logging
│                                 │  └─ Role-Based Access Control
└─────────────────────────────────┘
           │
┌──────────┴──────────────────────┐
│  External APIs                   │  ├─ GitHub OAuth
│  (Genderize, Agify, Nationalize) │  ├─ Profile Data Enrichment
└──────────────────────────────────┘
```

## Authentication & Authorization

### OAuth Flow with PKCE

**For CLI:**
1. User runs `insighta login`
2. CLI generates state + code_verifier + code_challenge (PKCE)
3. CLI opens GitHub OAuth page in browser
4. User authenticates and authorizes
5. GitHub redirects to `http://localhost:<port>/callback`
6. CLI captures callback, sends code + code_verifier to backend
7. Backend exchanges for tokens via GitHub
8. CLI stores tokens in `~/.insighta/credentials.json`

**For Web Portal:**
1. User clicks "Continue with GitHub"
2. Browser redirects to `GET /auth/github`
3. User authenticates with GitHub
4. GitHub redirects to `GET /auth/github/callback`
5. Backend creates/updates user and sets HTTP-only cookies
6. User session established

### Token Management

| Token | Expiry | Purpose |
|-------|--------|---------|
| Access Token | 3 minutes | Request authentication |
| Refresh Token | 5 minutes | Issue new access token |

**Token Refresh Flow:**
- Client calls `POST /auth/refresh` with refresh_token
- Old refresh token is invalidated immediately
- New access + refresh token pair issued
- Response includes both new tokens

### User Roles

| Role | Permissions |
|------|------------|
| **admin** | Full access: create profiles, delete profiles, query |
| **analyst** | Read-only: list profiles, search, view details, export |

Default role: `analyst`

## API Specifications

### Authentication Endpoints

**GET /auth/github**
- Redirects user to GitHub OAuth authorization
- Parameters: `state` (CLI), `code_challenge` (PKCE)
- Response: Redirect to GitHub

**GET /auth/github/callback**
- Handles OAuth callback from GitHub
- Parameters: `code`, `state`, `code_verifier`
- Response: Tokens (CLI) or HTTP-only cookies (Web)

**POST /auth/refresh**
- Issues new token pair
- Request: `{ "refresh_token": "string" }`
- Response: `{ "status": "success", "access_token": "...", "refresh_token": "..." }`

**POST /auth/logout**
- Invalidates refresh token server-side
- Clears HTTP-only cookies
- Response: `{ "status": "success", "message": "Logged out successfully" }`

### Profile Endpoints

**All endpoints require:**
- Authentication (Bearer token or HTTP-only cookie)
- API version header: `X-API-Version: 1`

**GET /api/profiles**
- List all profiles with filters
- Query Parameters:
  - `gender`: male, female
  - `country_id`: ISO 3166-1 alpha-2
  - `age_group`: child, teenager, adult, senior
  - `min_age`, `max_age`: numeric range
  - `min_gender_probability`, `min_country_probability`: confidence filters
  - `page`: pagination (default: 1)
  - `limit`: items per page (default: 10, max: 50)
  - `sort_by`: age, created_at, gender_probability
  - `order`: asc, desc
- Response:
```json
{
  "status": "success",
  "page": 1,
  "limit": 10,
  "total": 2026,
  "total_pages": 203,
  "links": {
    "self": "/api/profiles?page=1&limit=10",
    "next": "/api/profiles?page=2&limit=10",
    "prev": null
  },
  "data": [ ... ]
}
```

**GET /api/profiles/search?q=<query>**
- Natural language search
- Example queries:
  - `young males from nigeria` → filters: gender=male, age 16-24, country=NG
  - `females above 30` → filters: gender=female, min_age=30
  - `adult males from kenya` → filters: gender=male, age_group=adult, country=KE
- Response: Same as GET /api/profiles

**GET /api/profiles/:id**
- Get single profile by ID
- Response:
```json
{
  "status": "success",
  "data": {
    "id": "uuid",
    "name": "harriet tubman",
    "gender": "female",
    "gender_probability": 0.97,
    "age": 28,
    "age_group": "adult",
    "country_id": "US",
    "country_name": "United States",
    "country_probability": 0.89,
    "created_at": "2026-01-15T10:30:00.000Z"
  }
}
```

**POST /api/profiles** ⚙️ *Admin only*
- Create new profile
- Request:
```json
{
  "name": "Harriet Tubman"
}
```
- Behavior:
  1. Calls external APIs (genderize.io, agify.io, nationalize.io)
  2. Transforms data into structured format
  3. Stores in database with UUID v7
  4. Returns saved profile
- Response: Profile object (see GET /:id)

**DELETE /api/profiles/:id** ⚙️ *Admin only*
- Delete profile
- Response: 204 No Content

**GET /api/profiles/export?format=csv**
- Export profiles as CSV
- Supports all GET /api/profiles filters
- Supports sorting
- Response:
  - `Content-Type: text/csv`
  - `Content-Disposition: attachment; filename="profiles_<date>.csv"`
- CSV Columns: id, name, gender, gender_probability, age, age_group, country_id, country_name, country_probability, created_at

### Error Responses

All errors follow this format:
```json
{
  "status": "error",
  "message": "Error description"
}
```

Status Codes:
- `400 Bad Request`: Invalid parameters or missing API version header
- `401 Unauthorized`: Missing or invalid token
- `403 Forbidden`: User inactive or insufficient permissions
- `404 Not Found`: Resource not found
- `429 Too Many Requests`: Rate limit exceeded
- `500 Internal Server Error`: Server error

## Rate Limiting

| Endpoint | Limit | Window |
|----------|-------|--------|
| /auth/* | 10 requests | 1 minute |
| /api/* | 60 requests per user | 1 minute |

Returns: `429 Too Many Requests` with error response

## Request Logging

All requests logged with:
- HTTP Method
- Endpoint
- Status Code
- Response Time
- Request Size

## Environment Variables

Create `.env` file:
```env
PORT=3000
MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/insighta
NODE_ENV=production

# GitHub OAuth
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GITHUB_REDIRECT_URI=http://localhost:3000/auth/github/callback

# JWT
JWT_ACCESS_SECRET=your_secret_key_access
JWT_REFRESH_SECRET=your_secret_key_refresh

# CORS
FRONTEND_URL=http://localhost:5173
```

## Database Schema

### Users Collection
```javascript
{
  id: UUID v7,                           // Primary key
  github_id: String,                     // Unique
  username: String,                      // GitHub username
  email: String,                         // Optional (GitHub may be private)
  avatar_url: String,                    // GitHub avatar
  role: 'admin' | 'analyst',             // RBAC role
  is_active: Boolean,                    // Access control
  last_login_at: Date,
  created_at: Date
}
```

### Profiles Collection
```javascript
{
  id: UUID v7,                      // Primary key
  name: String,                     // Lowercase, unique
  gender: String,                   // male, female
  gender_probability: Number,       // 0-1 confidence
  age: Number,                      // Predicted age
  age_group: String,                // child, teenager, adult, senior
  country_id: String,               // ISO-2 code
  country_name: String,             // Full country name
  country_probability: Number,      // 0-1 confidence
  created_at: Date
}
```

### Refresh Tokens Collection
```javascript
{
  _id: ObjectId,
  token: String,                    // JWT refresh token
  user_id: UUID v7,                 // User reference
  expires_at: Date                  // Expiration timestamp
}
```

## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB Atlas or local MongoDB
- GitHub OAuth app credentials

### Installation

1. Clone the repository:
```bash
git clone <backend-repo-url>
cd backend
```

2. Install dependencies:
```bash
npm install
```

3. Create `.env` file with variables (see above)

4. Seed initial data (optional):
```bash
node seed.js
```

5. Start the server:
```bash
npm run dev
```

Server runs on `http://localhost:3000`

## API Testing

### With cURL (CLI/Server)

**Login (get tokens):**
```bash
curl -X GET "http://localhost:3000/auth/github/callback?code=<CODE>&state=cli_state&code_verifier=<VERIFIER>"
```

**List profiles:**
```bash
curl -H "Authorization: Bearer <ACCESS_TOKEN>" \
     -H "X-API-Version: 1" \
     "http://localhost:3000/api/profiles?page=1&limit=10"
```

**Search profiles:**
```bash
curl -H "Authorization: Bearer <ACCESS_TOKEN>" \
     -H "X-API-Version: 1" \
     "http://localhost:3000/api/profiles/search?q=young+males+from+nigeria"
```

**Export CSV:**
```bash
curl -H "Authorization: Bearer <ACCESS_TOKEN>" \
     -H "X-API-Version: 1" \
     "http://localhost:3000/api/profiles/export?format=csv&gender=male" \
     -o profiles.csv
```

## Project Structure

```
backend/
├── src/
│   ├── app.js                      # Express app setup
│   ├── config/
│   │   └── db.js                   # MongoDB connection
│   ├── controllers/
│   │   ├── auth.controller.js      # OAuth + JWT logic
│   │   └── profile.controller.js   # Profile CRUD + search
│   ├── middleware/
│   │   ├── auth.middleware.js      # JWT + RBAC
│   │   └── rate_limit.middleware.js # Rate limiting
│   ├── models/
│   │   ├── user.model.js           # User schema
│   │   ├── profile.model.js        # Profile schema
│   │   └── refresh_token.model.js  # Refresh token schema
│   ├── routes/
│   │   ├── auth.routes.js          # Auth endpoints
│   │   └── profile.routes.js       # Profile endpoints
│   ├── services/
│   │   └── profile.service.js      # Business logic
│   └── utils/
│       ├── jwt.js                  # Token generation/verification
│       └── countries.js            # Country code mappings
├── server.js                       # Server entry point
├── package.json
├── .env                           # Environment variables (git-ignored)
└── README.md                      # This file
```

## Related Repositories

- **CLI Tool**: [hng-stage3-cli](https://github.com/your-org/hng-stage3-cli)
- **Web Portal**: [hng-stage3-web](https://github.com/your-org/hng-stage3-web)

## Development Notes

### Natural Language Parser

The NL parser supports:
- **Gender**: "male", "female", "men", "women", "boys", "girls"
- **Age descriptors**: "young" (16-24), "middle-aged" (35-55), "elderly" (60+)
- **Age ranges**: "aged 25 to 40", "between 20 and 30"
- **Age bounds**: "above 30", "over 30", "under 40", "below 40"
- **Countries**: "from Nigeria", "from south africa"

Example: "young males from Nigeria" → `{ gender: 'male', min_age: 16, max_age: 24, country_id: 'NG' }`

### Token Validation

- Access tokens valid for 3 minutes
- Refresh tokens valid for 5 minutes
- Invalid/expired tokens return `401 Unauthorized`
- Inactive users return `403 Forbidden`

### Indexing

Database indexes on frequently queried fields:
- `gender`, `age_group`, `country_id`, `age`
- `created_at`, `gender_probability`, `country_probability`

Prevents slow queries and ensures sub-100ms response times.

## Deployment

### Vercel

1. Connect GitHub repository
2. Set environment variables in Vercel dashboard
3. Deploy on push to main branch

### Self-Hosted

1. Set environment variables on server
2. Run: `npm install && npm run dev`
3. Use process manager (PM2, systemd) for persistence
4. Set up reverse proxy (Nginx, Caddy)
5. Enable HTTPS with SSL certificates

## License

ISC
