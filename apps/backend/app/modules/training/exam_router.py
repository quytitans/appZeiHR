import re

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.common import system_log
from app.common.access import require_module_manage
from app.common.deps import get_current_user
from app.db.session import get_db
from app.models.personnel import Employee, EmployeeStatus
from app.models.system_log import LogLevel
from app.models.training import EXAM_CODE_PREFIXES, Exam, ExamKind, ExamStatus, QuestionCategory
from app.models.user import User
from app.modules.training import exam_service as service
from app.modules.training.exam_schemas import (
    CandidateOut,
    ExamCandidatesIn,
    ExamDetailOut,
    ExamGenerateIn,
    ExamGenerateOut,
    ExamPage,
    ExamPointsIn,
    ExamSettingsIn,
    ExamSummaryOut,
)

# Ngân hàng đề thi: chỉ người quản lý Đào tạo nội bộ, kể cả đọc - đề có sẵn đáp án đúng
router = APIRouter(
    prefix="/training/exams",
    tags=["training"],
    dependencies=[Depends(require_module_manage("training"))],
)

CHANGED = HTTPException(
    status_code=status.HTTP_409_CONFLICT, detail="Dữ liệu vừa được người khác thay đổi, vui lòng thử lại"
)


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CHANGED from exc


def _get_exam(db: Session, exam_id: int, *options) -> Exam:
    exam = db.query(Exam).options(*options).filter(Exam.id == exam_id).first()
    if exam is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy đề thi")
    return exam


def _eligible(db: Session):
    """Tài khoản chọn được vào danh sách thi: đang mở, không phải nhân viên đã nghỉ việc."""
    return (
        db.query(User)
        .outerjoin(Employee, Employee.user_id == User.id)
        .filter(User.is_active.is_(True), or_(Employee.id.is_(None), Employee.status != EmployeeStatus.TERMINATED))
    )


def _sort_people(users: list[User]) -> list[CandidateOut]:
    return sorted((service.candidate_out(u) for u in users), key=lambda c: (c.full_name or c.username).casefold())


@router.get("", response_model=ExamPage)
def list_exams(
    search: str | None = Query(None, max_length=200),
    category_id: int | None = None,
    kind: ExamKind | None = None,
    exam_status: ExamStatus | None = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Tìm theo mã hoặc tên. Mới nhất trước; các đề tạo cùng 1 lần giữ thứ tự Đề 01, 02..."""
    query = db.query(Exam)
    for word in (search or "").split():
        escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        match = Exam.name.like(f"%{escaped}%")
        for exam_kind, prefix in EXAM_CODE_PREFIXES.items():
            if code := re.fullmatch(rf"{prefix}(\d{{1,9}})", word, re.IGNORECASE):
                match = or_(match, and_(Exam.kind == exam_kind, Exam.id == int(code[1])))
        query = query.filter(match)
    if category_id is not None:
        query = query.filter(Exam.category_id == category_id)
    if kind is not None:
        query = query.filter(Exam.kind == kind)
    if exam_status is not None:
        query = query.filter(Exam.status == exam_status)
    total = query.count()
    exams = query.order_by(Exam.created_at.desc(), Exam.id).offset((page - 1) * page_size).limit(page_size).all()
    return ExamPage(items=service.summaries(db, exams), total=total)


@router.post("", response_model=ExamGenerateOut, status_code=status.HTTP_201_CREATED)
def generate_exams(
    payload: ExamGenerateIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    """Tạo 1 hoặc nhiều đề. Thiếu câu ở độ khó nào thì bù bằng độ khó khác cùng danh mục và báo trong notices."""
    category = db.get(QuestionCategory, payload.category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy danh mục")
    exams, notices = service.generate(
        db,
        name=payload.name,
        category_id=category.id,
        wanted=payload.wanted,
        exam_count=payload.exam_count,
        pass_percent=payload.pass_percent,
        duration_minutes=payload.duration_minutes,
        due_date=payload.due_date,
        user_id=current_user.id,
    )
    if not exams:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Danh mục “{category.name}” chưa có câu hỏi nào, không tạo được đề thi",
        )
    _commit(db)
    result = service.summaries(db, exams)
    if result[0].question_count < sum(payload.wanted.values()):
        # API vẫn trả 201 nhưng đề ít câu hơn yêu cầu -> tự ghi nhật ký
        system_log.record(
            LogLevel.WARNING,
            f"Đề thi “{payload.name}”: mỗi đề chỉ có {result[0].question_count}/{sum(payload.wanted.values())} câu vì "
            f"danh mục “{category.name}” không đủ câu hỏi.",
            hint="Thêm câu hỏi vào danh mục rồi tạo lại đề.",
            details={"exams": [e.code for e in result], "notices": notices},
        )
    return ExamGenerateOut(exams=result, notices=notices)


@router.get("/candidate-options", response_model=list[CandidateOut])
def list_candidate_options(db: Session = Depends(get_db)):
    """Mọi tài khoản chọn được, kèm thuộc tính để lọc (cơ sở / phòng ban, chức danh, Zei Level...)."""
    return _sort_people(_eligible(db).options(*service.with_profile()).all())


@router.get("/{exam_id}", response_model=ExamDetailOut)
def get_exam(exam_id: int, db: Session = Depends(get_db)):
    people = selectinload(Exam.candidates).selectinload(User.employee)
    exam = _get_exam(
        db,
        exam_id,
        selectinload(Exam.questions),
        people.selectinload(Employee.position),
        people.selectinload(Employee.department),
    )
    return ExamDetailOut(
        **service.summaries(db, [exam])[0].model_dump(),
        questions=exam.questions,
        candidates=_sort_people(exam.candidates),
    )


@router.put("/{exam_id}", response_model=ExamSummaryOut)
def update_exam(exam_id: int, payload: ExamSettingsIn, db: Session = Depends(get_db)):
    """Cấu hình đề. Đặt / giữ Công khai thì đề phải đủ mọi thứ, xem service.publish_errors."""
    exam = _get_exam(db, exam_id)
    if payload.target_question_count < len(exam.questions):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=f"Đề đang có {len(exam.questions)} câu, không đặt ít hơn được"
        )
    # Đề đã quá hạn vẫn đổi được tên, điểm đạt...; chỉ chặn khi công khai hoặc đặt lại hạn về quá khứ
    check_due = exam.status is not ExamStatus.PUBLISHED or payload.due_date != exam.due_date
    exam.target_question_count = payload.target_question_count
    exam.due_date = payload.due_date
    errors = service.publish_errors(exam, len(exam.candidates)) if payload.status is ExamStatus.PUBLISHED else []
    if payload.status is ExamStatus.PUBLISHED and check_due and exam.is_overdue:
        errors.append("Hạn làm bài đã qua")
    if errors:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=f"Chưa công khai được: {'; '.join(errors)}"
        )
    exam.name = payload.name
    exam.status = payload.status
    exam.pass_percent = payload.pass_percent
    exam.duration_minutes = payload.duration_minutes
    _commit(db)
    return service.summaries(db, [exam])[0]


@router.delete("/{exam_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_exam(exam_id: int, db: Session = Depends(get_db)):
    db.delete(_get_exam(db, exam_id))
    db.commit()


@router.post("/{exam_id}/clone", response_model=ExamSummaryOut, status_code=status.HTTP_201_CREATED)
def clone_exam(exam_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    copy = service.clone(db, _get_exam(db, exam_id), current_user.id)
    _commit(db)
    return service.summaries(db, [copy])[0]


@router.post("/{exam_id}/fill", response_model=ExamSummaryOut)
def fill_exam(exam_id: int, db: Session = Depends(get_db)):
    """Bổ sung câu hỏi cho đề đang thiếu, lấy ngẫu nhiên từ cùng danh mục."""
    exam = _get_exam(db, exam_id)
    if not service.fill_questions(db, exam):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Danh mục “{exam.category.name}” không còn câu nào chưa có trong đề. "
            "Thêm câu hỏi vào ngân hàng hoặc giảm số câu của đề.",
        )
    _commit(db)
    return service.summaries(db, [exam])[0]


@router.put("/{exam_id}/points", response_model=ExamSummaryOut)
def update_points(exam_id: int, payload: ExamPointsIn, db: Session = Depends(get_db)):
    """Đặt điểm cho các câu gửi lên (null = chưa cấu hình), câu không gửi giữ nguyên."""
    exam = _get_exam(db, exam_id)
    questions = {q.id: q for q in exam.questions}
    if any(p.id not in questions for p in payload.questions):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Có câu hỏi không thuộc đề thi này")
    for point in payload.questions:
        if point.points is None and exam.status is ExamStatus.PUBLISHED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Đề đang công khai, không được để trống điểm. Chuyển về Bản nháp trước nếu muốn bỏ điểm.",
            )
        questions[point.id].points = point.points
    _commit(db)
    return service.summaries(db, [exam])[0]


@router.put("/{exam_id}/candidates", response_model=ExamSummaryOut)
def update_candidates(exam_id: int, payload: ExamCandidatesIn, db: Session = Depends(get_db)):
    """Ghi đè danh sách người thi."""
    exam = _get_exam(db, exam_id)
    user_ids = set(payload.user_ids)
    users = _eligible(db).filter(User.id.in_(user_ids)).all() if user_ids else []
    if len(users) != len(user_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Có tài khoản đã bị khóa, nghỉ việc hoặc không tồn tại. Vui lòng mở lại danh sách rồi chọn lại.",
        )
    if not users and exam.status is ExamStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Đề đang công khai phải có người thi. Chuyển về Bản nháp trước nếu muốn bỏ hết.",
        )
    exam.candidates = users
    _commit(db)
    return service.summaries(db, [exam])[0]
