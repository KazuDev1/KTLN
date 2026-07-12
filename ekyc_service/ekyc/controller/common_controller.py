from blueprint import api_bp
from flask import jsonify

from container import Container
from ekyc.service.common_service import CommonService
from dependency_injector.wiring import Provide, inject


@api_bp.route("/health-check", methods=["GET"])
@inject
def health_check(common_service: CommonService = Provide[Container.common_service]):
    """Health check endpoint."""
    status = common_service.get_status()
    return jsonify(status)
