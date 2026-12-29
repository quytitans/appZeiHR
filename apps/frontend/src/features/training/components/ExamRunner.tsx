import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useCallback, useEffect, useRef, useState } from "react";

import { MY_EXAMS_KEY, MY_RESULTS_KEY, myExamKey, saveMyAnswers, submitMyExam } from "@/api/exams";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { EXAM_LIMITS, type Answers, type Essays, type MyExamDetail } from "@/types/exam";
import { optionLetter } from "@/types/training";

const RETRY_MS = 3000;
/** Câu tự luận: ngừng gõ bấy lâu mới gửi, không gửi từng phím */
const TYPING_MS = 800;
const WARN_SECONDS = 300;
const DANGER_SECONDS = 60;

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${m}:${s}` : `${m}:${s}`;
}

/** Gửi câu trả lời lên máy chủ ngay khi chọn, lần lượt từng lượt. Rớt mạng thì giữ lại và tự thử lại. */
function useAnswerSaver(examId: number, attemptNo: number | null, onEnded: () => void) {
  const [offline, setOffline] = useState(false);
  const pending = useRef<Answers>({});
  const pendingEssays = useRef<Essays>({});
  /** Số lần rời màn hình chưa gửi được */
  const leaves = useRef(0);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const ended = useRef(onEnded);
  ended.current = onEnded;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current || (!Object.keys(pending.current).length && !Object.keys(pendingEssays.current).length && !leaves.current)) return;
    const batch = pending.current;
    const essayBatch = pendingEssays.current;
    const leaveBatch = leaves.current;
    pending.current = {};
    pendingEssays.current = {};
    leaves.current = 0;
    saving.current = true;
    let retry = false;
    try {
      const { finished } = await saveMyAnswers(examId, {
        answers: batch,
        essays: essayBatch,
        attempt_no: attemptNo,
        leaves: leaveBatch,
      });
      setOffline(false);
      if (finished) ended.current();
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status && status < 500) {
        // Đề bị xóa, hết phiên... gửi lại cũng vô ích -> hỏi lại máy chủ tình trạng bài
        ended.current();
      } else {
        retry = true;
        pending.current = { ...batch, ...pending.current };
        pendingEssays.current = { ...essayBatch, ...pendingEssays.current };
        leaves.current += leaveBatch;
        setOffline(true);
      }
    }
    saving.current = false;
    if (retry) timer.current = setTimeout(flush, RETRY_MS);
    else void flush();
  }, [examId, attemptNo]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const save = useCallback(
    (questionId: number, chosen: number[]) => {
      pending.current = { ...pending.current, [questionId]: chosen };
      void flush();
    },
    [flush],
  );
  const saveEssay = useCallback(
    (questionId: number, text: string) => {
      pendingEssays.current = { ...pendingEssays.current, [questionId]: text };
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, TYPING_MS);
    },
    [flush],
  );
  const addLeave = useCallback(() => {
    leaves.current += 1;
    void flush();
  }, [flush]);
  return { save, saveEssay, addLeave, leaves, offline };
}

/** Đếm số lần rời màn hình làm bài: chuyển tab / ứng dụng, sang cửa sổ khác, thoát ra trang khác của app.
 *  Chỉ để người quản lý tham khảo, không ảnh hưởng kết quả. finished = bài đã nộp nên rời trang là bình thường. */
function useLeaveCounter(onLeave: () => void, finished: { current: boolean }) {
  useEffect(() => {
    // Chuyển tab phát cả 2 sự kiện blur và visibilitychange: chỉ tính 1 lần cho tới khi quay lại
    let away = false;
    const openedAt = Date.now();
    const leave = () => {
      if (away) return;
      away = true;
      onLeave();
    };
    const back = () => {
      away = false;
    };
    const onVisibility = () => (document.hidden ? leave() : back());
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", onVisibility);
      // Dưới 1 giây: React chạy thử effect 2 lần ở bản dev, không phải người thi thoát ra
      if (!finished.current && Date.now() - openedAt > 1000) leave();
    };
  }, [onLeave, finished]);
}

/** Màn làm bài, chiếm cả màn hình, ưu tiên điện thoại: đồng hồ trên cùng, nút chuyển câu trong tầm ngón cái. */
export function ExamRunner({ exam, deadline }: { exam: MyExamDetail; deadline: number }) {
  const queryClient = useQueryClient();
  const { questions } = exam;
  const [answers, setAnswers] = useState<Answers>(exam.answers);
  // Mở lại bài đang làm dở thì tới câu chưa trả lời đầu tiên
  const [essays, setEssays] = useState<Essays>(exam.essays);
  const isDone = (q: MyExamDetail["questions"][number]) =>
    q.type === "essay" ? !!essays[q.id]?.trim() : !!answers[q.id]?.length;
  const [index, setIndex] = useState(() => Math.max(0, questions.findIndex((q) => !isDone(q))));
  const [confirm, setConfirm] = useState<"submit" | "stop" | null>(null);
  const [now, setNow] = useState(Date.now);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLOListElement>(null);

  const reload = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: myExamKey(exam.id) }),
    [queryClient, exam.id],
  );
  const { save, saveEssay, addLeave, leaves, offline } = useAnswerSaver(exam.id, exam.attempt_no, reload);
  const finished = useRef(false);
  useLeaveCounter(addLeave, finished);

  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const timeUp = secondsLeft === 0;

  const submit = useMutation({
    mutationFn: (stop: boolean) => submitMyExam(exam.id, { answers, essays, stop, attempt_no: exam.attempt_no, leaves: leaves.current }),
    onSuccess: (detail) => {
      finished.current = true;
      queryClient.setQueryData(myExamKey(exam.id), detail);
      queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
      queryClient.invalidateQueries({ queryKey: MY_RESULTS_KEY });
    },
    onError: (err) => {
      setConfirm(null);
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status && status < 500) reload(); // vd đề vừa bị xóa: để máy chủ báo tình trạng
      if (!timeUp) toast.error(getErrorDetail(err) ?? "Chưa nộp được bài. Kiểm tra mạng rồi bấm lại.");
    },
  });

  useEffect(() => {
    // Đọc giờ thật mỗi nhịp, không đếm lùi: khóa màn hình rồi mở lại vẫn đúng
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, []);

  // Hết giờ: tự nộp, lỗi mạng thì thử lại tới khi được
  const { mutate, isPending, isSuccess, failureCount, submittedAt } = submit;
  useEffect(() => {
    if (!timeUp || isPending || isSuccess) return;
    const id = setTimeout(() => mutate(false), submittedAt && failureCount ? RETRY_MS : 0);
    return () => clearTimeout(id);
  }, [timeUp, isPending, isSuccess, failureCount, submittedAt, mutate]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    const strip = stripRef.current;
    const item = strip?.children[index] as HTMLElement | undefined;
    if (strip && item) strip.scrollTo({ left: item.offsetLeft - (strip.clientWidth - item.clientWidth) / 2, behavior: "smooth" });
  }, [index]);

  const question = questions[index];
  const chosen = answers[question.id] ?? [];
  const isMultiple = question.type === "multiple";
  const isEssay = question.type === "essay";
  const answered = questions.filter(isDone).length;
  const missing = questions.length - answered;
  const isLast = index === questions.length - 1;

  function choose(option: number) {
    const next = !isMultiple
      ? [option]
      : chosen.includes(option)
        ? chosen.filter((i) => i !== option)
        : [...chosen, option].sort((a, b) => a - b);
    setAnswers({ ...answers, [question.id]: next });
    save(question.id, next);
  }

  if (timeUp) {
    return (
      <div role="alert" className="fixed inset-0 flex flex-col items-center justify-center bg-brand-50 px-6 text-center">
        <Icon name="spinner" className="h-10 w-10 animate-spin text-brand-700" />
        <h1 className="mt-5 text-xl font-bold text-slate-900">Hết giờ làm bài</h1>
        <p className="mt-1 text-sm text-slate-600">
          {failureCount ? "Mạng yếu, đang thử nộp lại. Đừng đóng trang này." : "Đang nộp bài và chấm điểm..."}
        </p>
      </div>
    );
  }

  const timerClass =
    secondsLeft <= DANGER_SECONDS
      ? "bg-red-600 text-white"
      : secondsLeft <= WARN_SECONDS
        ? "bg-amber-100 text-amber-800"
        : "bg-brand-50 text-brand-700";

  return (
    <div className="fixed inset-0 flex flex-col bg-brand-50">
      <header className="shrink-0 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2 sm:gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-slate-900">{exam.name}</h1>
            <p className="truncate text-xs tabular-nums text-slate-500" aria-live="polite">
              Đã trả lời {answered}/{questions.length}
            </p>
          </div>
          <span
            role="timer"
            aria-label="Thời gian còn lại"
            className={`inline-flex min-h-[2.5rem] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-base font-bold tabular-nums ${timerClass}`}
          >
            <Icon name="attendance" className="h-4 w-4" />
            {clock(secondsLeft)}
          </span>
          <button
            type="button"
            onClick={() => setConfirm("stop")}
            className="min-h-[2.5rem] shrink-0 rounded-lg border border-red-200 px-2.5 text-sm font-medium text-red-600 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            Dừng thi
          </button>
        </div>
        {/* Bấm số để nhảy tới câu bất kỳ; câu đã trả lời tô đặc */}
        <nav aria-label="Danh sách câu hỏi" className="mx-auto max-w-3xl">
          <ol ref={stripRef} className="no-scrollbar relative flex gap-1.5 overflow-x-auto px-4 pb-2.5 pt-0.5">
            {questions.map((q, i) => {
              const done = isDone(q);
              return (
                <li key={q.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-current={i === index ? "step" : undefined}
                    aria-label={`Câu ${i + 1}, ${done ? "đã trả lời" : "chưa trả lời"}`}
                    className={`h-10 w-10 rounded-lg text-sm font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                      done ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-600"
                    } ${i === index ? "outline outline-2 -outline-offset-4 " + (done ? "outline-white" : "outline-brand-700") : ""}`}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        {offline && (
          <p role="status" className="bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-800">
            Mất kết nối, câu trả lời chưa lưu được. Đang tự thử lại, đừng đóng trang.
          </p>
        )}
      </header>

      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <fieldset key={question.id} className="mx-auto max-w-3xl animate-[fadeIn_150ms_ease-out] px-4 py-5 sm:py-8">
          <legend className="contents">
            <span className="block text-sm font-medium text-brand-700">
              Câu {index + 1}/{questions.length}
              <span className="font-normal text-slate-500">
                {" · "}
                {isEssay ? "Tự luận, gõ câu trả lời" : isMultiple ? "Chọn nhiều đáp án" : "Chọn 1 đáp án"}
              </span>
            </span>
            <span className="mt-2 block whitespace-pre-line text-lg font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]">
              {question.content}
            </span>
          </legend>
          {isEssay && (
            <div className="mt-5">
              <textarea
                value={essays[question.id] ?? ""}
                onChange={(e) => {
                  setEssays({ ...essays, [question.id]: e.target.value });
                  saveEssay(question.id, e.target.value);
                }}
                rows={9}
                maxLength={EXAM_LIMITS.essay}
                placeholder="Nhập câu trả lời của bạn"
                aria-label={`Câu trả lời câu ${index + 1}`}
                className="w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-3 text-base leading-relaxed text-slate-900 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500/50"
              />
              <p className="mt-1 text-right text-xs tabular-nums text-slate-500">
                {(essays[question.id] ?? "").length}/{EXAM_LIMITS.essay} ký tự
              </p>
            </div>
          )}
          <div className="mt-5 space-y-2.5 empty:hidden">
            {question.options.map((option, i) => {
              const picked = chosen.includes(i);
              return (
                <label
                  key={i}
                  className={`flex min-h-[3.25rem] cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-base transition-colors focus-within:ring-2 focus-within:ring-brand-500/50 ${
                    picked ? "border-brand-700 bg-white text-brand-800" : "border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <input
                    type={isMultiple ? "checkbox" : "radio"}
                    name={`question-${question.id}`}
                    checked={picked}
                    onChange={() => choose(i)}
                    className="h-5 w-5 shrink-0 accent-brand-700 focus:outline-none"
                  />
                  <span className="w-5 shrink-0 text-center font-bold text-brand-700">{optionLetter(i)}</span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>

      <footer className="shrink-0 border-t border-slate-200 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto grid max-w-3xl grid-cols-2 gap-2 px-4 sm:flex sm:justify-between">
          {missing === 0 && (
            <Button
              onClick={() => setConfirm("submit")}
              className="col-span-2 min-h-[3rem] animate-[popIn_160ms_ease-out] !text-base sm:order-2 sm:min-w-[14rem]"
            >
              <Icon name="check" className="h-5 w-5" />
              Nộp bài
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => setIndex(index - 1)}
            disabled={index === 0}
            className="min-h-[3rem] sm:order-1 sm:min-w-[9rem]"
          >
            <Icon name="chevron-left" className="h-4 w-4" />
            Quay lại
          </Button>
          {isLast && missing > 0 ? (
            <Button
              variant="secondary"
              onClick={() => setIndex(questions.findIndex((q) => !isDone(q)))}
              className="min-h-[3rem] !px-2 sm:order-3 sm:min-w-[9rem]"
            >
              Còn {missing} câu chưa làm
            </Button>
          ) : (
            <Button
              variant={missing === 0 ? "secondary" : "primary"}
              onClick={() => setIndex(index + 1)}
              disabled={isLast}
              className="min-h-[3rem] sm:order-3 sm:min-w-[9rem]"
            >
              Tiếp theo
              <Icon name="chevron-right" className="h-4 w-4" />
            </Button>
          )}
        </div>
      </footer>

      {confirm === "submit" && (
        <ConfirmDialog
          icon="exam"
          title="Nộp bài thi?"
          message={`Bạn đã trả lời đủ ${questions.length} câu, còn ${clock(secondsLeft)}. Nộp rồi thì không sửa được nữa.`}
          confirmLabel="Nộp bài"
          cancelLabel="Xem lại"
          loading={submit.isPending}
          onConfirm={() => submit.mutate(false)}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm === "stop" && (
        <ConfirmDialog
          tone="danger"
          icon="alert"
          title="Dừng thi, nộp giấy trắng?"
          message={
            exam.allow_retake
              ? "Lần thi này kết thúc ngay với kết quả 0%, kể cả các câu bạn đã trả lời."
              : "Bài thi kết thúc ngay với kết quả 0%, không đạt, kể cả các câu bạn đã trả lời. Bạn không thi lại được đề này."
          }
          confirmLabel="Dừng thi"
          cancelLabel="Làm tiếp"
          loading={submit.isPending}
          onConfirm={() => submit.mutate(true)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
