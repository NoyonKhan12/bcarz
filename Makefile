.PHONY: help setup dev dev-build dev-stop prod prod-build prod-stop db-migrate db-seed logs clean

# Default environment
ENV ?= local

help:
	@echo "bCarz Project Commands"
	@echo ""
	@echo "Setup:"
	@echo "  make setup              Setup project (requires ENV=local|dev|prod)"
	@echo ""
	@echo "Development:"
	@echo "  make dev                Start local development environment"
	@echo "  make dev-build          Build containers for local environment"
	@echo "  make dev-stop           Stop local environment"
	@echo "  make dev-logs           View logs from local environment"
	@echo ""
	@echo "Database:"
	@echo "  make db-migrate         Run database migrations"
	@echo "  make db-seed            Seed database with initial data"
	@echo "  make db-reset           Reset database"
	@echo ""
	@echo "Production:"
	@echo "  make prod-build         Build production containers"
	@echo "  make prod-start         Start production environment"
	@echo "  make prod-stop          Stop production environment"
	@echo ""
	@echo "Utilities:"
	@echo "  make clean              Clean up Docker resources"
	@echo "  make lint               Run linters"
	@echo "  make test               Run tests"

setup:
	@if [ "$(ENV)" = "local" ] || [ "$(ENV)" = "dev" ] || [ "$(ENV)" = "prod" ]; then \
		chmod +x setup.sh && ./setup.sh $(ENV); \
	else \
		echo "Invalid environment. Use: make setup ENV=local|dev|prod"; \
	fi

dev:
	docker-compose -f docker-compose.yml up

dev-build:
	docker-compose -f docker-compose.yml up --build

dev-stop:
	docker-compose -f docker-compose.yml down

dev-logs:
	docker-compose -f docker-compose.yml logs -f

db-migrate:
	docker-compose -f docker-compose.yml exec api npx prisma migrate dev

db-seed:
	docker-compose -f docker-compose.yml exec api npx prisma db seed

db-reset:
	docker-compose -f docker-compose.yml exec api npx prisma migrate reset

prod-build:
	docker-compose -f docker-compose.prod.yml build

prod-start:
	docker-compose -f docker-compose.prod.yml up -d

prod-stop:
	docker-compose -f docker-compose.prod.yml down

prod-logs:
	docker-compose -f docker-compose.prod.yml logs -f api-prod

clean:
	docker-compose -f docker-compose.yml down -v
	docker-compose -f docker-compose.dev.yml down -v
	docker image prune -f
	docker volume prune -f

lint:
	docker-compose -f docker-compose.yml exec api npm run lint
	docker-compose -f docker-compose.yml exec customer-web npm run lint
	docker-compose -f docker-compose.yml exec admin-web npm run lint

test:
	docker-compose -f docker-compose.yml exec api npm test

.env.local:
	cp .env.local .env.local.example

shell-api:
	docker-compose -f docker-compose.yml exec api sh

shell-mysql:
	docker-compose -f docker-compose.yml exec mysql-local mysql -u bcarz_user -pbcarz_local_password bcarz_local

shell-redis:
	docker-compose -f docker-compose.yml exec redis-local redis-cli

prisma-studio:
	docker-compose -f docker-compose.yml exec api npx prisma studio
