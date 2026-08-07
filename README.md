# FillrX ⚡

> **Automated Form Autofill Platform & Chrome Extension**  
> Streamline form workflows by mapping smart question-answer pairs and variable templates directly to any web form.

---

## 🌟 Overview

**FillrX** is an end-to-end form completion ecosystem consisting of:
- 🧩 **Manifest V3 Chrome Extension** — Detects web form fields (inputs, textareas, dropdowns, radios, checkboxes) and autofills them in real-time using intelligent attribute matching.
- ⚡ **Node.js & Express REST API** — Secure backend API backed by PostgreSQL, JWT authentication, rate limiting, and parameterised SQL migrations.
- 🖥️ **React + Vite Admin Dashboard** — Centralized admin interface for managing the global library of public question templates.

---

## ✨ Features

- **🧠 Smart Attribute Matching**: Matches form fields against saved questions by calculating word-overlap similarity across `<label>`, `placeholder`, `name`, and `aria-label` attributes.
- **🔄 Dynamic Variable Templating**: Use `{{placeholder}}` variables in answers (e.g., `"Hello, I am {{name}} working at {{company}}"`). Variables are dynamically resolved per user at autofill time.
- **🔒 Privacy & Isolation**:
  - **My Questions**: Private to each user.
  - **Public Templates**: Managed by admins. Users can copy templates into their account without affecting the originals.
- **⚡ Modern Framework Support**: Dispatches synthetic `input` and `change` DOM events after filling so modern frameworks like React, Vue, and Angular capture field values.
- **🛡️ Production Security**:
  - Bcrypt password hashing (12 rounds)
  - JWT authentication
  - HTTP security headers via `helmet`
  - Strict CORS allowlists and API rate limiting
  - Express input validation

---

## 🏗️ Architecture

```mermaid
graph TD
    A[Chrome Extension Manifest V3] -->|Sync & Auth API| B[Backend Express API]
    C[React Admin Dashboard] -->|Manage Public Templates| B
    B -->|Parameterized Queries| D[(PostgreSQL 16)]
```

---

## 🚀 Quick Start (Docker Compose)

The fastest way to get FillrX running locally with database, backend, and dashboard containers:

1. **Clone the repository & create `.env`:**
   ```bash
   git clone https://github.com/Rohit-girish-Belagali/FillrX.git
   cd FillrX
   cp .env.example .env
   ```

2. **Start the stack:**
   ```bash
   docker compose up -d --build
   ```
   - **Backend API:** `http://localhost:4000`
   - **Admin Dashboard:** `http://localhost:5173`

3. **Seed the initial Admin account:**
   ```bash
   docker compose exec backend node scripts/seed-admin.js
   ```

---

## 🛠️ Manual (Non-Docker) Setup

### Prerequisites
- **Node.js** 20+
- **PostgreSQL** 14+

### 1. Backend Setup
```bash
cd backend
cp .env.example .env
npm install
npm run migrate         # Applies database migrations
npm run seed:admin      # Seeds admin user
npm run dev             # Starts dev server on http://localhost:4000
```

### 2. Admin Dashboard Setup
```bash
cd admin-dashboard
cp .env.example .env
npm install
npm run dev             # Starts Vite dev server on http://localhost:5173
```

### 3. Load Chrome Extension
1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `extension/` directory.
4. Open any page with forms, click the **FillrX** toolbar icon, register/login, and click **Run Autofill**.

---

## 🧪 Testing

Run the integration test suite (requires a reachable PostgreSQL instance):

```bash
cd backend
npm test
```

---

## 📋 REST API Reference

All protected endpoints require an `Authorization: Bearer <token>` header.

| Method | Path | Description | Access |
|---|---|---|---|
| `POST` | `/api/auth/register` | Register a new user account | Public |
| `POST` | `/api/auth/login` | Authenticate and receive JWT | Public |
| `GET` | `/api/auth/me` | Fetch active user profile | User |
| `GET` | `/api/questions` | List user's private questions | User |
| `POST` | `/api/questions` | Create a private question | User |
| `PUT` | `/api/questions/:id` | Update a private question | User |
| `DELETE` | `/api/questions/:id` | Delete a private question | User |
| `GET` | `/api/public-questions` | List global template library | User / Admin |
| `POST` | `/api/public-questions` | Create global template | Admin |
| `PUT` | `/api/public-questions/:id` | Update global template | Admin |
| `DELETE` | `/api/public-questions/:id` | Delete global template | Admin |
| `POST` | `/api/public-questions/:id/copy` | Copy global template to private questions | User |
| `GET` | `/api/variables` | List user variables | User |
| `POST` | `/api/variables` | Create a variable | User |
| `PUT` | `/api/variables/:id` | Update a variable | User |
| `DELETE` | `/api/variables/:id` | Delete a variable | User |
| `GET` | `/api/sync` | Sync all questions and variables | User |
| `GET` | `/health` | Server & DB health check | Public |

---

## 📁 Repository Structure

```
FillrX/
├── backend/                 # Node.js + Express API & Postgres Migrations
│   ├── migrations/          # SQL Migration Scripts
│   ├── scripts/             # Admin seeding scripts
│   ├── src/                 # Controllers, Routes, DB Pool, Middleware
│   ├── tests/               # Integration tests
│   └── Dockerfile
├── admin-dashboard/         # React + Vite Admin UI
│   ├── src/                 # AuthContext, API client, Pages, Components
│   └── Dockerfile
├── extension/               # Chrome Extension (Manifest V3)
│   ├── manifest.json
│   └── src/                 # Popup, Background worker, Content scripts
├── docker-compose.yml
└── .env.example
```

---

## 📜 License

Distributed under the MIT License. See `LICENSE` for more information.
