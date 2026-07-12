import multiprocessing

# Bind to all interfaces on port 8000
bind = "0.0.0.0:8000"

# Worker configuration - reduced for memory efficiency with AI models
workers = 2
threads = 4

# Preload app to share model memory (Copy-on-Write)
preload_app = True

# Use threaded workers for shared memory between requests
worker_class = "gthread"

# Restart workers periodically to prevent memory growth
max_requests = 1000
max_requests_jitter = 50

# Timeout for AI inference (OCR + face matching can be slow)
timeout = 120

# Logging
accesslog = "-"
errorlog = "-"
loglevel = "info"

# Graceful shutdown
graceful_timeout = 30

# Capture Python logging output
capture_output = True

# Process name for monitoring
proc_name = "py_ekyc_service_new"

# Hot reload for development
reload = True
