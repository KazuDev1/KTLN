#!/bin/bash
#
# Script to run Django application with Docker
# Usage: ./docker-run.sh [start|stop|restart|logs|build]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if .env file exists
if [ ! -f .env ]; then
    echo -e "${YELLOW}Warning: .env file not found.${NC}"
    echo "Creating .env from config/env.example..."
    if [ -f config/env.example ]; then
        cp config/env.example .env
        echo -e "${GREEN}.env file created. Please edit it with your configuration.${NC}"
    else
        echo -e "${RED}Error: config/env.example not found.${NC}"
        exit 1
    fi
fi

# Function to start services
start_services() {
    echo -e "${GREEN}Starting Docker services...${NC}"
    docker-compose up -d
    echo -e "${GREEN}Services started!${NC}"
    echo "Application should be available at: http://localhost:${APP_PORT:-8000}"
    echo "To view logs: ./docker-run.sh logs"
}

# Function to stop services
stop_services() {
    echo -e "${YELLOW}Stopping Docker services...${NC}"
    docker-compose down
    echo -e "${GREEN}Services stopped!${NC}"
}

# Function to restart services
restart_services() {
    echo -e "${YELLOW}Restarting Docker services...${NC}"
    docker-compose restart
    echo -e "${GREEN}Services restarted!${NC}"
}

# Function to show logs
show_logs() {
    docker-compose logs -f
}

# Function to build images
build_images() {
    echo -e "${GREEN}Building Docker images...${NC}"
    docker-compose build --no-cache
    echo -e "${GREEN}Build complete!${NC}"
}

# Function to show status
show_status() {
    echo -e "${GREEN}Docker services status:${NC}"
    docker-compose ps
}

# Main command handler
case "${1:-start}" in
    start)
        start_services
        ;;
    stop)
        stop_services
        ;;
    restart)
        restart_services
        ;;
    logs)
        show_logs
        ;;
    build)
        build_images
        ;;
    status)
        show_status
        ;;
    *)
        echo "Usage: $0 [start|stop|restart|logs|build|status]"
        echo ""
        echo "Commands:"
        echo "  start   - Start Docker services (default)"
        echo "  stop    - Stop Docker services"
        echo "  restart - Restart Docker services"
        echo "  logs    - Show and follow logs"
        echo "  build   - Build Docker images"
        echo "  status  - Show services status"
        exit 1
        ;;
esac

