#!/bin/bash

# bCarz Project Setup Script

set -e

echo "=========================================="
echo "bCarz Rent-a-Car Setup"
echo "=========================================="

# Detect environment
if [ -z "$1" ]; then
    echo "Usage: ./setup.sh [local|dev|prod]"
    exit 1
fi

ENV=$1

echo "Setting up environment: $ENV"

# Create necessary directories
echo "Creating directories..."
mkdir -p scripts
mkdir -p ./bcarz_api/src
mkdir -p ./bcarz_customer_web/public
mkdir -p ./bcarz_admin_web/public
mkdir -p ./bcarz_customer_app/{lib,test}
mkdir -p ./bcarz_driver_app/{lib,test}

# API Setup
echo "Setting up API..."
cd bcarz_api

if [ ! -f ".env" ]; then
    cp .env.example .env
    echo "Created .env file for API"
fi

# Install dependencies
if [ ! -d "node_modules" ]; then
    npm install
fi

# Generate Prisma Client
npx prisma generate

cd ..

# Customer Web Setup
echo "Setting up Customer Web..."
cd bcarz_customer_web

if [ ! -f ".env.local" ]; then
    echo "NEXT_PUBLIC_API_URL=http://localhost:3000" > .env.local
fi

if [ ! -d "node_modules" ]; then
    npm install
fi

cd ..

# Admin Web Setup
echo "Setting up Admin Web..."
cd bcarz_admin_web

if [ ! -f ".env.local" ]; then
    echo "NEXT_PUBLIC_API_URL=http://localhost:3000" > .env.local
fi

if [ ! -d "node_modules" ]; then
    npm install
fi

cd ..

echo "=========================================="
echo "Setup completed for $ENV environment"
echo ""
echo "To start the project, run:"
echo "  docker-compose -f docker-compose.$ENV.yml up"
echo "=========================================="
