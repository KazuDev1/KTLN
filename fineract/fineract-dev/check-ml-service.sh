#!/bin/bash

# Script: Check Credit Scorecard ML Service Status
# Usage: ./check-ml-service.sh

echo "========================================"
echo "    CREDIT SCORECARD ML SERVICE STATUS"
echo "========================================"
echo ""

LOG_DIR="/home/movi/mobile-wallet/fineract/logs"
PID_FILE="$LOG_DIR/ml-service.pid"
LOG_FILE="$LOG_DIR/ml-service.log"

# Check if PID file exists
if [ ! -f "$PID_FILE" ]; then
    echo "❌ Service is NOT running (no PID file)"
    echo ""
    echo "To start: ./start-ml-service.sh"
    exit 1
fi

PID=$(cat "$PID_FILE")

# Check if process is running
if ps -p "$PID" > /dev/null 2>&1; then
    echo "✅ Service is RUNNING"
    echo "   - PID: $PID"
    echo "   - Port: 8000"
    echo ""
    
    # Check port
    if lsof -Pi :8000 -sTCP:LISTEN -t >/dev/null ; then
        echo "   - Port 8000: ✅ LISTENING"
    else
        echo "   - Port 8000: ❌ NOT LISTENING"
    fi
    
    echo ""
    echo "Access URLs:"
    echo "   - Local: http://localhost:8000"
    echo "   - Docker: http://118.69.41.95:8000"
    echo "   - API Docs: http://localhost:8000/api-docs/swagger-ui/"
    echo ""
    echo "Logs: tail -f $LOG_FILE"
    echo "Stop: ./stop-ml-service.sh"
else
    echo "❌ Service is NOT running (process $PID not found)"
    echo "   Cleaning up PID file..."
    rm -f "$PID_FILE"
    echo ""
    echo "To start: ./start-ml-service.sh"
    exit 1
fi

echo ""
echo "========================================"

