# Quy Tắc Phát Triển - Fineract Credit Scorecard

## Mục lục
- [Tổng Quan Cấu Trúc Project](#tổng-quan-cấu-trúc-project)
- [Quy Tắc Phát Triển API](#quy-tắc-phát-triển-api)
- [Quy Tắc Phát Triển Model](#quy-tắc-phát-triển-model)
- [Naming Conventions](#naming-conventions)
- [Testing](#testing)

---

## Tổng Quan Cấu Trúc Project

```
fineract-s-dev/
├── api/                    # Django REST API endpoints
│   ├── models.py           # Django ORM models
│   ├── serializers.py      # DRF serializers
│   ├── views.py            # ViewSets và API logic
│   └── urls.py             # URL routing
├── ml/                     # Machine Learning module
│   ├── classifiers.py      # Classifier implementations
│   ├── registry.py         # Model registry
│   └── retrain_*.py        # Retraining scripts
├── stats/                  # Statistical scoring module
├── zoo/                    # Trained models storage
│   └── models/
│       └── german/         # German dataset models
├── scorecard-plugin/       # Java plugin for Fineract
├── server/                 # Django server config
└── app/                    # Django app templates & static
```

---

## Quy Tắc Phát Triển API

### 1. Tạo Model Mới

**File:** `api/models.py`

```python
from django.db import models
from datetime import date

class NewModel(models.Model):
    '''
    Mô tả ngắn gọn về model.
    
    Attributes
    ----------
        field_name: Mô tả field
    '''
    # Fields với type hints
    name: str = models.CharField(max_length=128)
    description: str = models.TextField(blank=True, null=True)
    created_at: date = models.DateTimeField(auto_now_add=True, blank=True)
    created_by: str = models.CharField(max_length=128)
    
    # Foreign keys
    related_model = models.ForeignKey(
        'RelatedModel',
        on_delete=models.CASCADE,  # hoặc SET_NULL, DO_NOTHING
        blank=True, 
        null=True
    )
    
    def __str__(self):
        return f"NewModel: {self.name}"
    
    class Meta:
        ordering = ['created_at']
```

**Sau khi tạo model:**
```bash
python manage.py makemigrations
python manage.py migrate
```

---

### 2. Tạo Serializer

**File:** `api/serializers.py`

```python
from rest_framework import serializers
from api.models import NewModel

class NewModelSerializer(serializers.ModelSerializer):
    class Meta:
        model = NewModel
        fields = '__all__'  # hoặc list cụ thể ['id', 'name', ...]
        
    # Custom validation (nếu cần)
    def validate_field_name(self, value):
        if not value:
            raise serializers.ValidationError("Field is required")
        return value
```

---

### 3. Tạo ViewSet

**File:** `api/views.py`

```python
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema, OpenApiParameter

from api.models import NewModel
from api.serializers import NewModelSerializer

class NewModelViewSet(viewsets.ModelViewSet):
    '''
    API endpoint cho NewModel.
    
    Provides:
    - GET /api/v1/newmodels/ - List all
    - POST /api/v1/newmodels/ - Create new
    - GET /api/v1/newmodels/{id}/ - Retrieve one
    - PUT /api/v1/newmodels/{id}/ - Update
    - DELETE /api/v1/newmodels/{id}/ - Delete
    '''
    serializer_class = NewModelSerializer
    queryset = NewModel.objects.all()
    
    # Custom action example
    @extend_schema(
        description='Custom action description',
        parameters=[
            OpenApiParameter(
                name='param_name',
                description='Parameter description',
                required=True
            )
        ]
    )
    @action(detail=False, methods=['post'])
    def custom_action(self, request, format=None):
        # Logic here
        return Response({"status": "success"})
```

---

### 4. Đăng Ký URL

**File:** `api/urls.py`

```python
from rest_framework import routers
from api.views import NewModelViewSet

router = routers.DefaultRouter(trailing_slash=False)
router.register(r"newmodels", NewModelViewSet, basename="newmodels")
```

---

### 5. API Documentation

- Swagger UI: `http://localhost:8000/api-docs/swagger-ui`
- ReDoc: `http://localhost:8000/api-docs/redoc`
- OpenAPI Schema: `http://localhost:8000/api-docs/`

---

## Quy Tắc Phát Triển Model (ML)

### 1. Tạo Classifier Mới

**File:** `ml/classifiers.py`

```python
class NewClassifier(Classifier):
    '''
    Mô tả classifier và use case.
    '''
    def __init__(
        self,
        model_path='zoo/models/german/new_classifier.joblib',
        categorical=None,
        label_encoders_path='zoo/models/german/label_encoders.joblib'
    ):
        if categorical is None:
            try:
                categorical = joblib.load('zoo/models/german/categorical.joblib')
            except (ValueError, TypeError) as e:
                log.warning(f"Could not load categorical: {str(e)}")
                categorical = []
        super(NewClassifier, self).__init__(
            model_path, 
            categorical,
            label_encoders_path
        )
    
    # Override methods nếu cần
    def preprocessing(self, data):
        # Custom preprocessing logic
        return super().preprocessing(data)
    
    def postprocessing(self, prediction):
        # Custom postprocessing logic
        return super().postprocessing(prediction)
```

---

### 2. Đăng Ký Model vào Registry

**File:** `ml/registry.py`

```python
from ml.classifiers import NewClassifier

# Trong MLRegistry class hoặc initialization
registry.add_classifier(
    algorithm_id=algorithm.id,
    classifier=NewClassifier()
)
```

---

### 3. Lưu Trained Model

**Đường dẫn:** `zoo/models/<dataset_name>/`

**Files cần lưu:**
```
zoo/models/<dataset_name>/
├── new_classifier.joblib          # Trained model
├── label_encoders.joblib          # Label encoders
├── categorical.joblib             # Categorical columns list
├── columns.joblib                 # Training columns order
└── numeric_stats.joblib           # Mean/std for normalization
```

---

### 4. Versioning Model

- Version format: `X.Y.Z` (e.g., `0.0.1`, `0.0.2`)
- Khi tạo version mới, suffix files: `*_v0.0.2.joblib`
- Đăng ký vào database với version tương ứng

---

## Naming Conventions

### Python
| Loại | Convention | Ví dụ |
|------|------------|-------|
| Class | PascalCase | `RandomForestClassifier` |
| Function/Method | snake_case | `compute_prediction` |
| Variable | snake_case | `input_data` |
| Constant | UPPER_SNAKE | `MAX_ITERATIONS` |
| File | snake_case | `classifiers.py` |

### Database
| Loại | Convention | Ví dụ |
|------|------------|-------|
| Table | PascalCase (Django Model) | `PredictionRequest` |
| Column | snake_case | `created_at` |

### API Endpoints
| Loại | Convention | Ví dụ |
|------|------------|-------|
| Resource | lowercase, plural | `/api/v1/algorithms` |
| Action | lowercase | `/api/v1/algorithms/predict` |

---

## Testing

### Unit Tests
**File:** `api/tests.py` hoặc `ml/tests.py`

```python
from django.test import TestCase
from rest_framework.test import APITestCase

class NewModelTestCase(TestCase):
    def setUp(self):
        # Setup test data
        pass
    
    def test_create_model(self):
        # Test logic
        self.assertEqual(expected, actual)

class NewAPITestCase(APITestCase):
    def test_list_endpoint(self):
        response = self.client.get('/api/v1/newmodels/')
        self.assertEqual(response.status_code, 200)
```

### Chạy Tests
```bash
python manage.py test api
python manage.py test ml
```

---

## Checklist Phát Triển

### Thêm API mới:
- [ ] Tạo Model trong `api/models.py`
- [ ] Run migrations
- [ ] Tạo Serializer trong `api/serializers.py`
- [ ] Tạo ViewSet trong `api/views.py`
- [ ] Đăng ký URL trong `api/urls.py`
- [ ] Thêm OpenAPI documentation
- [ ] Viết unit tests
- [ ] Test với Swagger UI

### Thêm ML Model mới:
- [ ] Tạo Classifier class trong `ml/classifiers.py`
- [ ] Train và lưu model vào `zoo/models/`
- [ ] Lưu label_encoders, categorical, columns, numeric_stats
- [ ] Đăng ký vào Algorithm table
- [ ] Đăng ký vào registry
- [ ] Viết tests
- [ ] Test predict endpoint

---

## License

Apache License 2.0 - Xem file [LICENSE](./LICENSE) để biết thêm chi tiết.
