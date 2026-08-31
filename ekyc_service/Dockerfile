FROM python:3.11-slim-bookworm AS builder

WORKDIR /app

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DEFAULT_TIMEOUT=120 \
    PIP_RETRIES=20 \
    PYTHONUNBUFFERED=1

RUN python -m pip install --upgrade pip setuptools wheel
RUN pip install gunicorn poetry

# Install system dependencies
RUN apt-get update && apt-get install -y \
    cmake build-essential pkg-config \
    libglib2.0-0 libsm6 libxext6 libxrender1 libgl1 ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Pre-install PyTorch CPU stack directly via pip (super fast, avoids poetry single-worker lock hang)
RUN pip install --no-cache-dir \
    torch==2.2.2+cpu torchvision==0.17.2+cpu torchaudio==2.2.2+cpu \
    --index-url https://download.pytorch.org/whl/cpu

# Copy lockfiles first to leverage Docker layer cache
COPY pyproject.toml poetry.lock /app/

# Install remaining dependencies using Poetry with multi-threading enabled
RUN poetry config virtualenvs.create false \
    && poetry install --no-root --no-interaction --no-ansi

# Copy application source
COPY . /app

# Expose the port Gunicorn will listen on
EXPOSE 8000

# Command to run the Gunicorn WSGI server.
CMD ["gunicorn", "-c", "gunicorn_config.py", "wsgi:application"]
