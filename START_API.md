# 🚀 How to Run the bCarz API

## Quick Answer: 3 Ways to Start

### ✅ **EASIEST WAY** (Recommended)
```bash
cd /Users/noyon.polygon/FP/bcarz
make dev-build
```
**That's it!** The entire system starts in one command.

---

### Alternative Way 1: Docker Compose
```bash
cd /Users/noyon.polygon/FP/bcarz
docker-compose -f docker-compose.yml up --build
```

---

### Alternative Way 2: Manual NPM
```bash
cd /Users/noyon.polygon/FP/bcarz/bcarz_api
npm install
npx prisma generate
npm run dev
```
*(Requires MySQL, Redis, Kafka running separately)*

---

## What Happens When You Start

```
┌─────────────────────────────────────────────────────┐
│ 1. Docker pull/build images                         │
│    └─ Downloading Node.js, MySQL, Redis, Kafka      │
│                                                     │
│ 2. Launch services (takes 2-3 minutes)              │
│    ✓ MySQL Database (port 3306)                    │
│    ✓ Redis Cache (port 6379)                       │
│    ✓ Zookeeper (port 2181)                         │
│    ✓ Kafka Broker (port 9092)                      │
│    ✓ API Service (port 3000) 🎉                    │
│    ✓ Customer Web (port 3001)                      │
│    ✓ Admin Web (port 3002)                         │
│    ✓ Mailcatcher (port 1080)                       │
│                                                     │
│ 3. Ready to use!                                    │
└─────────────────────────────────────────────────────┘
```

---

## Access Points

| Service | URL | Purpose |
|---------|-----|---------|
| **API** | http://localhost:3000 | Backend API |
| **API Docs** | http://localhost:3000/api/docs | Interactive Swagger UI |
| **Health Check** | http://localhost:3000/health | Verify API is running |
| **Customer Portal** | http://localhost:3001 | Customer Web App |
| **Admin Dashboard** | http://localhost:3002 | Admin Panel |
| **Email Testing** | http://localhost:1080 | MailCatcher UI |

---

## Verify It's Working

### Test 1: Check Services Running
```bash
docker ps
```
Should show 8-9 containers running.

### Test 2: Health Check
```bash
curl http://localhost:3000/health
```
Expected response:
```json
{
  "status": "ok",
  "timestamp": "2026-05-07T15:30:00Z"
}
```

### Test 3: View API Docs
Open browser: **http://localhost:3000/api/docs**

---

## Useful Commands During Development

```bash
# View logs
make dev-logs

# View specific service logs
docker-compose -f docker-compose.yml logs -f api

# Access database UI
make prisma-studio

# Run migrations
make db-migrate

# Reset database
make db-reset

# Stop all services
make dev-stop

# Stop and remove everything (including volumes)
make clean
```

---

## Common Issues & Solutions

### ❌ "Port 3000 already in use"
```bash
# Kill process using port 3000
lsof -i :3000 | grep LISTEN | awk '{print $2}' | xargs kill -9
```

### ❌ "Docker not found" or "docker-compose not found"
- Install Docker Desktop: https://www.docker.com/products/docker-desktop

### ❌ Services stuck on "Starting"
```bash
# Restart everything
docker-compose -f docker-compose.yml down -v
docker-compose -f docker-compose.yml up --build
```

### ❌ "Cannot connect to database"
```bash
# Check if MySQL is healthy
docker-compose -f docker-compose.yml ps

# View MySQL logs
docker-compose -f docker-compose.yml logs mysql-local
```

---

## Database Access

### Via Prisma Studio (Recommended)
```bash
make prisma-studio
```
Opens web UI at: http://localhost:5555

### Via MySQL CLI
```bash
# Connect to MySQL directly
mysql -h 127.0.0.1 -u bcarz_user -p bcarz_local_password -D bcarz_local

# Or using make command
make shell-mysql
```

### Via Redis CLI
```bash
make shell-redis
```

---

## File Structure for Reference

```
/Users/noyon.polygon/FP/bcarz/
├── docker-compose.yml    ← Main orchestration file
├── bcarz_api/                  ← NestJS Backend
│   ├── Dockerfile.local        ← Container definition
│   ├── src/main.ts             ← API entry point
│   ├── prisma/schema.prisma    ← Database schema
│   └── package.json            ← Dependencies
├── bcarz_customer_web/         ← Customer Portal
├── bcarz_admin_web/            ← Admin Dashboard
├── nginx/nginx.conf            ← Proxy configuration
└── Makefile                    ← Helpful commands
```

---

## Next Steps After Starting

1. ✅ Verify API is running: Open http://localhost:3000/api/docs
2. 📚 Read documentation in `API_ENDPOINTS.md`
3. 🗄️ Check database schema in Prisma Studio
4. 💻 Start implementing Phase 2 features
5. 📝 Create test data to verify endpoints

---

## Phase 2: Next Development Steps

After API is running, you can:

1. **Implement Auth Endpoints**
   - User registration
   - Login with JWT
   - Token refresh

2. **Implement Ride Features**
   - Create ride requests
   - Submit driver offers
   - Accept/reject offers

3. **Implement Driver Features**
   - Driver profile setup
   - Document upload
   - Availability scheduling

4. **Build Frontend**
   - Customer portal pages
   - Admin dashboard views
   - Mobile app screens

---

## Need Help?

```bash
# Show all available commands
make help

# View API documentation
http://localhost:3000/api/docs

# Check logs for errors
docker-compose -f docker-compose.yml logs -f

# Read documentation
cat README.md
cat API_ENDPOINTS.md
```

---

## Pro Tips 💡

- 🔄 **Hot Reload**: Code changes auto-reload in development
- 💾 **Database Volume**: Data persists even if containers stop
- 📊 **Monitoring**: Use `make dev-logs` to watch everything
- 🧪 **Testing**: Test endpoints in Swagger UI first
- 🐛 **Debugging**: Add logs in code, restart container, view with `make dev-logs`

---

**Ready?**

```bash
cd /Users/noyon.polygon/FP/bcarz && make dev-build
```

That's it! 🚀
