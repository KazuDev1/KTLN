.PHONY: build up down logs shell clean

# Build and start services
build:
	docker-compose build

up:
	docker-compose up

up-d:
	docker-compose up -d

down:
	docker-compose down

# Development commands
dev:
	docker-compose up --build

logs:
	docker-compose logs -f

logs-web:
	docker-compose logs -f py-ekyc-service-new

# Shell access
shell:
	docker-compose exec py-ekyc-service-new bash

# Poetry commands in container
poetry-install:
	docker-compose exec py-ekyc-service-new poetry install

poetry-add:
	docker-compose exec py-ekyc-service-new poetry add $(package)

poetry-add-dev:
	docker-compose exec py-ekyc-service-new poetry add --group dev $(package)

poetry-update:
	docker-compose exec py-ekyc-service-new poetry update

poetry-show:
	docker-compose exec py-ekyc-service-new poetry show

# Testing
test:
	docker-compose exec py-ekyc-service-new poetry run pytest

test-coverage:
	docker-compose exec py-ekyc-service-new poetry run pytest --cov=.

# Code quality
lint:
	docker-compose exec py-ekyc-service-new poetry run flake8 .

format:
	docker-compose exec py-ekyc-service-new poetry run black .

# Training commands
train-corner-front:
	python tools/training/train_corner_front.py

train-corner-back:
	python tools/training/train_corner_back.py

train-content-front:
	python tools/training/train_content_front.py

train-content-back:
	python tools/training/train_content_back.py

# ONNX conversion
convert-onnx:
	python tools/convert_onnx.py --model $(model) --weights $(weights)

# Cleanup
clean:
	docker-compose down -v
	docker system prune -f

clean-all:
	docker-compose down -v --rmi all
	docker system prune -a -f

# Help
help:
	@echo "Available commands:"
	@echo "  build              - Build Docker images"
	@echo "  up                 - Start services"
	@echo "  up-d               - Start services in background"
	@echo "  down               - Stop services"
	@echo "  dev                - Start development environment"
	@echo "  logs               - Show all logs"
	@echo "  shell              - Access container shell"
	@echo "  poetry-install     - Install dependencies"
	@echo "  test               - Run tests"
	@echo "  lint               - Run linting"
	@echo "  train-corner-front - Train corner detection (front)"
	@echo "  train-corner-back  - Train corner detection (back)"
	@echo "  train-content-front- Train content detection (front)"
	@echo "  train-content-back - Train content detection (back)"
	@echo "  convert-onnx       - Convert model to ONNX"
	@echo "  clean              - Clean up containers and volumes"
