import logging
import os
import hmac
from logging.handlers import RotatingFileHandler

from flask import Flask, jsonify, request

from blueprint import api_bp
from container import Container
from flask_cors import CORS

LOG_FILE_PATH = 'logs'
LOG_FILE_NAME = 'app.log'

app = Flask(__name__)
CORS(app)


def setup_logging():
    os.makedirs(LOG_FILE_PATH, exist_ok=True)

    for handler in list(app.logger.handlers):
        app.logger.removeHandler(handler)

    formatter = logging.Formatter('%(asctime)s - %(name)s:%(lineno)d - %(levelname)s - %(message)s')

    file_handler = RotatingFileHandler(
        os.path.join(LOG_FILE_PATH, LOG_FILE_NAME),
        maxBytes=1024 * 1024 * 10,
        backupCount=10
    )
    file_handler.setLevel(logging.INFO)
    file_handler.setFormatter(formatter)

    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)
    console_handler.setLevel(logging.INFO)

    app.logger.addHandler(file_handler)
    app.logger.addHandler(console_handler)
    app.logger.setLevel(logging.INFO)

    root_logger = logging.getLogger()
    if not root_logger.handlers:
        root_logger.addHandler(file_handler)
        root_logger.addHandler(console_handler)
        root_logger.setLevel(logging.INFO)


def create_app():
    app_container = Container()

    args_env = os.environ.get('FLASK_ENV', 'dev')
    args_debug = os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'

    setup_logging()
    app.logger.info(f"Starting eKYC Service NEW with env={args_env}, debug={args_debug}")

    app.container = app_container

    app_container.config.app_args.from_dict({'env': args_env})

    app.config['DEBUG'] = args_debug
    app.config['SECRET_KEY'] = os.environ.get('FLASK_SECRET_KEY', 'a_very_secret_key_for_dev')
    app.config['MAX_CONTENT_LENGTH'] = int(os.environ.get('EKYC_MAX_CONTENT_LENGTH', str(21 * 1024 * 1024)))

    @api_bp.before_request
    def require_internal_api_key():
        if request.endpoint == 'api.health_check':
            return None
        expected = os.environ.get('EKYC_INTERNAL_API_KEY')
        supplied = request.headers.get('X-EKYC-API-Key', '')
        if not expected or not hmac.compare_digest(supplied, expected):
            return jsonify({'error': 'Unauthorized'}), 401
        return None

    app.register_blueprint(api_bp)
    app.logger.info("API Blueprint registered.")

    # Eagerly initialize ekyc_service to trigger model preloading in master process
    app.logger.info("Preloading EKYC resources (New CCCD models)...")
    app.container.ekyc_service()

    app.logger.info(f'eKYC Service NEW initialized successfully: env={args_env}, debug={args_debug}')

    return app


if __name__ == '__main__':
    initialized_app = create_app()
    initialized_app.run(host='0.0.0.0', port=8000, debug=True)

    logging.getLogger().info("Flask development server stopped.")
