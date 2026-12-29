import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { ViewAsNoPersonal } from "@/components/layout/ViewAsNoPersonal";
import { getViewAs } from "@/lib/viewAs";
import { ModuleGuard } from "@/components/layout/ModuleGuard";
import { DevRequestsPage } from "@/features/dev-requests/DevRequestsPage";
import { AccessOverviewPage } from "@/features/access-overview/AccessOverviewPage";
import { AssetsPage } from "@/features/assets/AssetsPage";
import { AttendancePage } from "@/features/attendance/AttendancePage";
import { LoginPage } from "@/features/auth/LoginPage";
import { BenefitsPage } from "@/features/benefits/BenefitsPage";
import { ContractsPage } from "@/features/contracts/ContractsPage";
import { HomePage } from "@/features/dashboard/HomePage";
import { DocumentArchivePage } from "@/features/documents/DocumentArchivePage";
import { DocumentLinkPage } from "@/features/documents/DocumentLinkPage";
import { DocumentListPage } from "@/features/documents/DocumentListPage";
import { DocumentsPage } from "@/features/documents/DocumentsPage";
import { DocumentUploadPage } from "@/features/documents/DocumentUploadPage";
import { EmployeeDetailPage } from "@/features/personnel/EmployeeDetailPage";
import { PersonnelPage } from "@/features/personnel/PersonnelPage";
import { ForcePasswordChangeGate } from "@/features/profile/ForcePasswordChangeGate";
import { ProfilePage } from "@/features/profile/ProfilePage";
import { SystemLogsPage } from "@/features/system-logs/SystemLogsPage";
import { SystemStatusPage } from "@/features/system-status/SystemStatusPage";
import { ExamArchivePage } from "@/features/training/ExamArchivePage";
import { ExamBankPage } from "@/features/training/ExamBankPage";
import { ExamDetailPage } from "@/features/training/ExamDetailPage";
import { ExamResultsPage } from "@/features/training/ExamResultsPage";
import { ExamReviewPage } from "@/features/training/ExamReviewPage";
import { PracticeEvaluatePage } from "@/features/training/PracticeEvaluatePage";
import { PracticeSurveyPage } from "@/features/training/PracticeSurveyPage";
import { QuestionBankPage } from "@/features/training/QuestionBankPage";
import { SurveyDetailPage } from "@/features/training/SurveyDetailPage";
import { TakeExamPage } from "@/features/training/TakeExamPage";
import { TrainingPage } from "@/features/training/TrainingPage";

/** Route của 1 chức năng chính - chặn theo phân quyền (key khớp config/modules.ts) */
const guarded = (moduleKey: string, element: ReactNode) => <ModuleGuard moduleKey={moduleKey}>{element}</ModuleGuard>;

export default function App() {
  return (
    <ForcePasswordChangeGate>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Trang cá nhân - ai đăng nhập cũng xem được hồ sơ của mình, không phụ thuộc phân quyền chức năng */}
        <Route path="/me" element={getViewAs() ? <ViewAsNoPersonal /> : <ProfilePage />} />
        <Route path="/personnel" element={guarded("personnel", <PersonnelPage />)} />
        <Route path="/personnel/:id" element={guarded("personnel", <EmployeeDetailPage />)} />
        <Route path="/contracts" element={<ContractsPage />} />
        <Route path="/benefits" element={guarded("benefits", <BenefitsPage />)} />
        <Route path="/attendance" element={guarded("attendance", <AttendancePage />)} />
        <Route path="/assets" element={guarded("assets", <AssetsPage />)} />
        <Route path="/documents" element={guarded("documents", <DocumentsPage />)} />
        <Route path="/documents/archive" element={guarded("documents", <DocumentArchivePage />)} />
        <Route path="/documents/view/:documentId" element={guarded("documents", <DocumentLinkPage />)} />
        <Route path="/documents/:groupId" element={guarded("documents", <DocumentListPage />)} />
        <Route path="/documents/:groupId/upload" element={guarded("documents", <DocumentUploadPage />)} />
        <Route path="/training" element={guarded("training", <TrainingPage />)} />
        <Route path="/training/questions" element={guarded("training", <QuestionBankPage />)} />
        <Route path="/training/exams" element={guarded("training", <ExamBankPage />)} />
        <Route path="/training/exams/archive" element={guarded("training", <ExamArchivePage />)} />
        <Route path="/training/exams/:examId" element={guarded("training", <ExamDetailPage />)} />
        <Route path="/training/surveys/:surveyId" element={guarded("training", <SurveyDetailPage />)} />
        <Route path="/training/practice/new" element={guarded("training", <PracticeSurveyPage />)} />
        <Route path="/training/practice/:surveyId" element={guarded("training", <PracticeSurveyPage />)} />
        <Route path="/training/practice/:surveyId/evaluate" element={guarded("training", <PracticeEvaluatePage />)} />
        <Route path="/training/results" element={guarded("training", <ExamResultsPage />)} />
        <Route path="/training/my-exams/:examId" element={guarded("training", <TakeExamPage />)} />
        <Route path="/training/my-exams/:examId/review" element={guarded("training", <ExamReviewPage />)} />
        {/* Chỉ System Admin (trang tự kiểm tra + API trả 403) - không phải chức năng phân quyền được */}
        <Route path="/admin/access" element={<AccessOverviewPage />} />
        <Route path="/admin/logs" element={<SystemLogsPage />} />
        <Route path="/admin/status" element={<SystemStatusPage />} />
        <Route path="/dev-requests" element={guarded("dev-requests", <DevRequestsPage />)} />
        {/* Trang chờ "Quản trị hệ thống" đã bỏ - giữ link cũ */}
        <Route path="/admin/users" element={<Navigate to="/" replace />} />
        {/* Master Data đã gộp vào Hồ sơ nhân sự (nút "Phòng ban & chức danh", chỉ admin) - giữ link cũ */}
        <Route path="/master-data" element={<Navigate to="/personnel" replace />} />
      </Routes>
    </ForcePasswordChangeGate>
  );
}
