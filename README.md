# bCarz - Rent-a-Car System

## Project Overview

bCarz is a comprehensive rent-a-car platform similar to Uber, designed to connect customers with drivers and vehicles. The system includes:

- **Customer Portal**: Book rides, track drivers, make payments
- **Driver Portal**: Accept ride offers, manage schedules, track earnings
- **Admin Dashboard**: Manage users, vehicles, transactions, and analytics
- **Mobile Apps**: Native Flutter apps for both customers and drivers

## System Architecture

### Technology Stack

- **Backend**: NestJS + Prisma + MySQL + Kafka + Redis
- **Web Platforms**: Next.js (Customer & Admin)
- **Mobile Apps**: Flutter (Customer & Driver)
- **Infrastructure**: Docker + Docker Compose + Nginx

### Project Structure

```
bcarz/
├── bcarz_api/                 # NestJS Backend API
├── bcarz_customer_web/        # Customer Next.js Portal
├── bcarz_admin_web/           # Admin Next.js Dashboard
├── bcarz_customer_app/        # Customer Flutter App
├── bcarz_driver_app/          # Driver Flutter App
├── docker-compose.*.yml       # Environment-specific compose files
├── nginx/                     # Nginx configuration
├── scripts/                   # Initialization scripts
└── .env.*                     # Environment variables
```

## Features (Phase 1)

### Customer Features
- User registration and authentication
- Ride booking with location selection
- Real-time estimated fare and travel time calculation
- View available driver offers (1-minute expiry)
- Accept/reject driver offers
- Ride tracking
- Rating and review system

### Driver Features
- Driver registration with document verification
- Availability scheduling
- View incoming ride requests
- Submit fare proposals
- Complete rides and collect payments
- Payment settlement tracking
- Inactivity status upon unpaid dues

### Admin Features
- User management
- Driver verification and approval
- Vehicle management
- Transaction monitoring
- Payment settlement oversight
- Analytics and reporting

## Environment Setup

### Prerequisites

- Docker & Docker Compose
- Node.js 18+
- MySQL 8.0+
- Git

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd bcarz
   ```

2. **Make setup script executable**
   ```bash
   chmod +x setup.sh
   ```

3. **Run setup for your environment**
   ```bash
   # For local development
   ./setup.sh local

   # For development environment
   ./setup.sh dev

   # For production environment
   ./setup.sh prod
   ```

## Running the Project

### Local Development

```bash
# Start all services
docker-compose -f docker-compose.yml up

# Rebuild containers
docker-compose -f docker-compose.yml up --build

# View logs
docker-compose -f docker-compose.yml logs -f

# Stop services
docker-compose -f docker-compose.yml down
```

### Development Environment

```bash
# Using development docker-compose
docker-compose -f docker-compose.dev.yml up -d

# Scale API service
docker-compose -f docker-compose.dev.yml up -d --scale api-dev=2
```

### Production Environment

```bash
# Build and deploy
docker-compose -f docker-compose.prod.yml up -d

# View logs
docker-compose -f docker-compose.prod.yml logs -f api-prod
```

## Service URLs

### Local Development
- API: `http://localhost:3000`
- Customer Web: `http://localhost:3001`
- Admin Web: `http://localhost:3002`
- API Docs: `http://localhost:3000/api/docs`
- Mailcatcher UI: `http://localhost:1080`

### Development Environment
- API: `http://localhost:3000`
- Customer Web: `http://localhost:3001`
- Admin Web: `http://localhost:3002`

### Production Environment
- API: `https://api.bcarz.com`
- Customer Web: `https://customer.bcarz.com`
- Admin Web: `https://admin.bcarz.com`
- Driver App: `https://driver.bcarz.com`

## API Documentation

The API documentation is available at `/api/docs` (Swagger/OpenAPI format).

### Main Endpoints (To be implemented)

```
Authentication
  POST   /auth/register
  POST   /auth/login
  POST   /auth/refresh-token

Rides
  POST   /rides/request
  GET    /rides/requests/:id
  GET    /rides/active
  GET    /rides/history

Drivers
  GET    /drivers/available
  POST   /drivers/offers
  GET    /drivers/offers/:id
  PATCH  /drivers/offers/:id/accept
  PATCH  /drivers/offers/:id/reject

Payments
  POST   /payments/process
  GET    /payments/history
  POST   /payments/settle
```

## Database Schema

The system uses a comprehensive Prisma schema with the following main models:

- **User**: User accounts (Customer, Driver, Admin)
- **Customer**: Customer-specific data
- **Driver**: Driver-specific data with verification status
- **Vehicle**: Vehicle information associated with drivers
- **RideRequest**: Ride booking requests
- **RideOffer**: Driver fare proposals
- **Ride**: Completed ride data
- **Payment**: Payment transaction records
- **Rating**: Ride ratings and reviews
- **Wallet**: Customer and driver wallet balances
- **WalletTransaction**: Transaction history

## Environment Variables

### .env.local
Used for local development with all default values for testing.

### .env.dev
Used for development environment with proper service isolation.

### .env.prod
Used for production with environment variable references for secrets.

See `.env.example` files in each service for detailed configurations.

## Docker Compose Files

### docker-compose.yml
- Direct volumes for code changes
- Mail catcher for email testing
- All ports exposed for debugging
- Hot reload enabled

### docker-compose.dev.yml
- Health checks enabled
- Restart policies configured
- Network isolation
- Service dependencies defined

### docker-compose.prod.yml
- Multi-stage builds optimized
- Resource limits set
- Nginx reverse proxy included
- High availability setup

## Kafka Topics (To be created)

- `ride-requests`: New ride requests
- `ride-offers`: Driver fare proposals
- `ride-started`: Ride commenced
- `ride-completed`: Ride finished
- `payment-processed`: Payment transactions
- `driver-payment-settled`: Driver payments settled

## Next Steps (Phase 2)

1. **API Implementation**
   - Implement all endpoints with business logic
   - Add authentication and authorization
   - Implement Kafka event handling
   - Add Redis caching

2. **Frontend Implementation**
   - Customer portal pages
   - Admin dashboard features
   - Real-time updates with WebSockets

3. **Mobile App Development**
   - Customer app with maps integration
   - Driver app with ride management
   - Push notifications

4. **Additional Features**
   - Payment gateway integration (Stripe, PayPal)
   - Google Maps integration for distance calculation
   - SMS notifications
   - Email notifications
   - Analytics and reporting

## Troubleshooting

### Database Connection Issues
```bash
# Reset database
docker-compose -f docker-compose.yml exec mysql-local mysql -u root -p -e "DROP DATABASE bcarz_local; CREATE DATABASE bcarz_local;"

# Apply migrations
docker-compose -f docker-compose.yml exec api npx prisma migrate dev
```

### Port Already in Use
```bash
# Find process using port
lsof -i :3000

# Kill process
kill -9 <PID>
```

### Services Not Communicating
```bash
# Check network
docker network ls

# Inspect network
docker network inspect bcarz-local-network

# View service logs
docker-compose logs <service-name>
```

## Development Guidelines

### Code Structure
- Follow NestJS best practices
- Use DTOs for API requests/responses
- Implement proper error handling
- Use async/await consistently

### Git Workflow
1. Create feature branch from `main`
2. Make changes and commit with clear messages
3. Create pull request with description
4. After review, merge to `main`

### Testing
```bash
# Unit tests
npm test

# E2E tests
npm run test:e2e

# Coverage
npm run test:cov
```

## Performance Considerations

1. **Database**: Indexes created for frequent queries
2. **Caching**: Redis for session and real-time data
3. **API Rate Limiting**: Implemented in Nginx
4. **Static Assets**: Cached for 30 days in production
5. **Load Balancing**: Multiple replicas in production

## Security

- JWT authentication
- Password hashing with bcrypt
- CORS configuration per environment
- SQL injection prevention (Prisma)
- XSS protection
- HTTPS only in production
- SSL/TLS certificates

## Monitoring & Logging

- Structured logging in all services
- Log levels: debug (local), info (dev), warn (prod)
- Health check endpoints
- Docker health checks configured

## Support & Maintenance

- Regular security updates for dependencies
- Database backups in production
- Log rotation configured
- Automated health monitoring

## License

UNLICENSED - Internal Use Only

---

**Last Updated**: May 2026
**Version**: 1.0.0
