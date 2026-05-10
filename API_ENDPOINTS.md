# bCarz API Endpoints - Phase 2 Implementation Guide

This document outlines all API endpoints to be implemented in Phase 2.

## Authentication Endpoints

### POST /auth/register
Register a new user account

**Request Body:**
```json
{
  "email": "user@example.com",
  "phone": "+1234567890",
  "firstName": "John",
  "lastName": "Doe",
  "password": "SecurePassword123",
  "role": "CUSTOMER" // or "DRIVER"
}
```

**Response:**
```json
{
  "id": "user_id",
  "email": "user@example.com",
  "phone": "+1234567890",
  "firstName": "John",
  "lastName": "Doe",
  "role": "CUSTOMER",
  "status": "ACTIVE",
  "createdAt": "2026-05-07T00:00:00Z"
}
```

### POST /auth/login
User login

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePassword123"
}
```

**Response:**
```json
{
  "access_token": "jwt_token_here",
  "refresh_token": "refresh_token_here",
  "user": {
    "id": "user_id",
    "email": "user@example.com",
    "role": "CUSTOMER"
  },
  "expiresIn": 604800
}
```

### POST /auth/refresh-token
Refresh access token

**Request Body:**
```json
{
  "refresh_token": "refresh_token_here"
}
```

### POST /auth/logout
Logout user (invalidate tokens)

---

## Customer Endpoints

### POST /customers/rides/request
Create a new ride request

**Request Body:**
```json
{
  "pickupLocation": "123 Main St",
  "pickupLatitude": 40.7128,
  "pickupLongitude": -74.0060,
  "dropoffLocation": "456 Park Ave",
  "dropoffLatitude": 40.7580,
  "dropoffLongitude": -73.9855,
  "vehicleType": "ECONOMY", // ECONOMY, COMFORT, PREMIUM
  "scheduledTime": "2026-05-07T10:00:00Z",
  "notes": "Optional notes for driver"
}
```

**Response:**
```json
{
  "id": "ride_request_id",
  "customerId": "customer_id",
  "status": "PENDING",
  "estimatedFare": 15.50,
  "estimatedDistance": 5.2,
  "estimatedTime": 18,
  "offers": [],
  "createdAt": "2026-05-07T00:00:00Z",
  "expiresAt": "2026-05-07T00:05:00Z"
}
```

### GET /customers/rides/active
Get active/ongoing rides

**Response:**
```json
[
  {
    "id": "ride_id",
    "status": "STARTED",
    "driver": { /* driver info */ },
    "vehicle": { /* vehicle info */ },
    "currentLocation": { /* location */ }
  }
]
```

### GET /customers/rides/history
Get ride history

**Query Parameters:**
- `limit`: Number of records (default: 20)
- `offset`: Pagination offset (default: 0)

### GET /customers/rides/:id
Get specific ride details

### POST /customers/rides/:id/rate
Rate completed ride

**Request Body:**
```json
{
  "score": 5,
  "comment": "Great driver, clean car"
}
```

### POST /customers/rides/:id/cancel
Cancel ride request

---

## Ride Offer Endpoints

### GET /ride-offers/:rideRequestId
Get all offers for a ride request

### POST /ride-offers/:offerId/accept
Accept a driver's offer

**Response:**
```json
{
  "rideId": "ride_id",
  "status": "ACCEPTED",
  "driver": { /* driver info */ }
}
```

### POST /ride-offers/:offerId/reject
Reject a driver's offer

---

## Driver Endpoints

### POST /drivers/profile
Complete driver profile setup

**Request Body:**
```json
{
  "licenseNumber": "DL123456",
  "licenseExpiry": "2028-05-07",
  "insuranceNumber": "INS654321",
  "insuranceExpiry": "2027-05-07",
  "bankAccount": {
    "accountNumber": "1234567890",
    "bankName": "Bank Name",
    "accountHolder": "John Doe"
  }
}
```

### POST /drivers/documents/upload
Upload driver documents (license, insurance, etc.)

**Request Body (multipart/form-data):**
- `documentType`: "LICENSE" | "INSURANCE" | "BACKGROUND_CHECK"
- `file`: File object

### POST /drivers/vehicle/register
Register vehicle

**Request Body:**
```json
{
  "registrationNumber": "ABC123",
  "make": "Toyota",
  "model": "Camry",
  "year": 2022,
  "color": "White",
  "licensePlate": "XYZ789",
  "vin": "VIN123456789",
  "seatCapacity": 4,
  "insuranceExpiry": "2027-05-07",
  "registrationExpiry": "2027-05-07"
}
```

### GET /drivers/available-rides
Get available ride requests

**Query Parameters:**
- `location`: Current driver location
- `radius`: Search radius in km

### GET /drivers/ride-requests/:requestId
View specific ride request details

### POST /drivers/offers
Submit fare proposal for a ride

**Request Body:**
```json
{
  "rideRequestId": "ride_request_id",
  "proposedFare": 18.50,
  "estimatedTime": 20
}
```

### GET /drivers/offers
Get pending offers (expire in 1 minute if not accepted)

### GET /drivers/active-ride
Get current active ride

### POST /drivers/rides/:rideId/start
Start the ride (Driver picks up customer)

**Request Body:**
```json
{
  "currentLatitude": 40.7128,
  "currentLongitude": -74.0060
}
```

### POST /drivers/rides/:rideId/end
End the ride (Driver drops off customer)

**Request Body:**
```json
{
  "dropoffLatitude": 40.7580,
  "dropoffLongitude": -73.9855
}
```

### GET /drivers/earnings
Get earnings summary

**Query Parameters:**
- `period`: "TODAY" | "WEEK" | "MONTH"

### GET /drivers/due-amount
Get pending payment due

### POST /drivers/payment/settle
Settle due payment

**Request Body:**
```json
{
  "amount": 150.00,
  "paymentMethod": "BANK_TRANSFER" | "UPI" | "CARD"
}
```

### GET /drivers/schedule
Get driver schedule

### POST /drivers/schedule
Set availability schedule

**Request Body:**
```json
{
  "date": "2026-05-07",
  "startTime": "09:00",
  "endTime": "18:00",
  "isAvailable": true
}
```

### GET /drivers/profile
Get driver profile

### PATCH /drivers/profile
Update driver profile

---

## Admin Endpoints

### GET /admin/users
Get all users with filters

**Query Parameters:**
- `role`: Filter by role
- `status`: Filter by status
- `search`: Search by email/phone

### GET /admin/users/:userId
Get specific user details

### PATCH /admin/users/:userId/status
Update user status

### POST /admin/drivers/verify
Verify driver documents

### GET /admin/drivers/pending-verification
Get drivers pending verification

### GET /admin/vehicles
Get all registered vehicles

### GET /admin/rides
Get all rides (with filters)

### GET /admin/analytics/dashboard
Get analytics dashboard data

**Response:**
```json
{
  "totalUsers": 1500,
  "totalDrivers": 300,
  "totalActiveRides": 45,
  "totalRevenue": 50000,
  "averageRating": 4.8,
  "totalTransactions": 12000
}
```

### GET /admin/transactions
Get all transactions

### POST /admin/settings
Update system settings

---

## Payment Endpoints

### POST /payments/process
Process ride payment

**Request Body:**
```json
{
  "rideId": "ride_id",
  "paymentMethod": "CARD" | "WALLET" | "UPI",
  "cardDetails": { /* if CARD */ }
}
```

### GET /payments/history
Get payment history

### GET /payments/:paymentId
Get payment details

### GET /payments/statement
Download payment statement

---

## Notification Endpoints

### GET /notifications
Get user notifications

### PATCH /notifications/:notificationId/read
Mark notification as read

### DELETE /notifications/:notificationId
Delete notification

---

## Common Error Responses

### 400 Bad Request
```json
{
  "statusCode": 400,
  "message": "Validation failed",
  "errors": [
    {
      "field": "email",
      "message": "Invalid email format"
    }
  ]
}
```

### 401 Unauthorized
```json
{
  "statusCode": 401,
  "message": "Unauthorized - Please login"
}
```

### 403 Forbidden
```json
{
  "statusCode": 403,
  "message": "Forbidden - Insufficient permissions"
}
```

### 404 Not Found
```json
{
  "statusCode": 404,
  "message": "Resource not found"
}
```

### 500 Internal Server Error
```json
{
  "statusCode": 500,
  "message": "Internal server error"
}
```

---

## Kafka Events (To Implement)

### ride-requests
- Event: New ride request created
- Payload: RideRequest object

### ride-offers
- Event: New driver offer submitted
- Payload: RideOffer object

### ride-started
- Event: Ride has started
- Payload: { rideId, driverId, timestamp }

### ride-completed
- Event: Ride has completed
- Payload: { rideId, driverId, customerId, fare, distance }

### payment-processed
- Event: Payment processed successfully
- Payload: Payment object

### driver-payment-settled
- Event: Driver payment settled
- Payload: { driverId, amount, reference }

---

## WebSocket Events (Real-time Updates)

### ride:location-update
Driver location update (emit every 5-10 seconds)

### ride:status-change
Ride status changed

### offer:new
New offer received

### offer:expired
Offer expired

### offer:accepted
Offer was accepted

### notification:new
New notification

---

## Testing Commands

```bash
# Test API health
curl http://localhost:3000/health

# List endpoints (with Swagger)
curl http://localhost:3000/api/docs
```

---

**Last Updated**: May 2026
**Status**: Phase 1 Complete - Ready for Phase 2 Implementation
