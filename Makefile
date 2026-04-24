.PHONY: setup up down restart logs ps shell-backend shell-db backup restore add-agent

# ── First time setup ──────────────────────────────────
setup:
	chmod +x setup.sh && ./setup.sh

# ── Service management ────────────────────────────────
up:
	docker compose up -d

down:
	docker compose down

restart:
	docker compose restart

restart-nginx:
	docker compose exec nginx nginx -s reload

restart-backend:
	docker compose restart backend

# ── Logs ──────────────────────────────────────────────
logs:
	docker compose logs -f --tail=100

logs-nginx:
	docker compose logs -f nginx --tail=50

logs-backend:
	docker compose logs -f backend --tail=100

# ── Status ────────────────────────────────────────────
ps:
	docker compose ps

# ── Shell access ──────────────────────────────────────
shell-backend:
	docker compose exec backend sh

shell-db:
	docker compose exec postgres psql -U $${POSTGRES_USER} -d $${POSTGRES_DB}

# ── Database backup ───────────────────────────────────
backup:
	@mkdir -p backups
	docker compose exec -T postgres pg_dump -U $${POSTGRES_USER} $${POSTGRES_DB} \
	  | gzip > backups/backup_$$(date +%Y%m%d_%H%M%S).sql.gz
	@echo "✅ Backup saved to backups/"

restore:
	@echo "Usage: make restore FILE=backups/backup_xxx.sql.gz"
	@test -n "$(FILE)" || (echo "❌ FILE is required" && exit 1)
	gunzip -c $(FILE) | docker compose exec -T postgres psql -U $${POSTGRES_USER} $${POSTGRES_DB}

# ── Add agent (agent คนแรก) ──────────────────────────
# Usage: make add-agent NAME="ปิยะ" EMAIL="piya@co.com" PASS="secret123"
add-agent:
	@test -n "$(NAME)"  || (echo "❌ NAME is required"  && exit 1)
	@test -n "$(EMAIL)" || (echo "❌ EMAIL is required" && exit 1)
	@test -n "$(PASS)"  || (echo "❌ PASS is required"  && exit 1)
	@HASH=$$(echo -n "$(PASS)" | sha256sum | awk '{print $$1}'); \
	docker compose exec postgres psql -U $${POSTGRES_USER} -d $${POSTGRES_DB} -c \
	  "INSERT INTO agents (name, email, password_hash) VALUES ('$(NAME)', '$(EMAIL)', '$$HASH') ON CONFLICT (email) DO NOTHING;"
	@echo "✅ Agent $(EMAIL) created"

# ── Deploy update ─────────────────────────────────────
deploy:
	git pull
	docker compose build --no-cache backend frontend
	docker compose up -d --no-deps backend frontend
	docker compose exec nginx nginx -s reload
	@echo "✅ Deploy complete"
