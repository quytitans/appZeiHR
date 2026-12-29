"""Import toàn bộ models để Alembic autogenerate nhận diện đầy đủ bảng."""

from app.db.base_class import Base  # noqa: F401
from app.models.access import module_access_departments, module_access_levels, module_access_positions, module_access_users  # noqa: F401
from app.models.attendance import (  # noqa: F401
    AttendanceRecord,
    LeaveApprovalStep,
    LeaveBalance,
    LeaveRequest,
)
from app.models.benefit import BenefitPlan, BenefitUsageLog, EmployeeBenefit  # noqa: F401
from app.models.contract import Contract, ContractAppendix  # noqa: F401
from app.models.dev_request import DevRequest, DevRequestImage  # noqa: F401
from app.models.document import (  # noqa: F401
    DocumentCategory,
    DocumentGroup,
    IssuedDocument,
    document_favorites,
    document_views,
)
from app.models.personnel import (  # noqa: F401
    Department,
    EmployeeCodeRegistry,
    Employee,
    EmployeeDocument,
    EmploymentHistory,
    Position,
)
from app.models.system_log import SystemLog  # noqa: F401
from app.models.training import (  # noqa: F401
    Exam,
    ExamAttempt,
    ExamQuestion,
    ExamSurvey,
    PracticeCategory,
    PracticeCriterion,
    PracticeEvaluation,
    PracticeEvaluationItem,
    Question,
    QuestionCategory,
    QuestionOption,
)
from app.models.user import User  # noqa: F401
