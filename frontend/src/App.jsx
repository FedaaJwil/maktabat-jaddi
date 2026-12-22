import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertCircle,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Heart,
  Library,
  LogOut,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  User,
  X,
  XCircle,
} from "lucide-react";
import { api, getToken, setToken } from "./api";

const CATEGORIES = [
  "تاريخي",
  "ديني",
  "روايات",
  "سياسي",
  "قصص",
  "أدبي",
  "فكري",
  "علمي",
  "تطوير ذات",
  "علم النفس",
  "حديث",
  "تفسير",
  "فقه",
  "عقيدة",
  "سيرة",
  "تراجم وسير ذاتية",
  "أخرى",
];

const QUOTES = {
  auth: {
    text: "«ليكن غرضك من القراءة اكتساب قريحة مستقلة، وفكر واسع، وملكة تقوى على الابتكار، فكل كتاب يرمي إلى إحدى هذه الثلاث فاقرأه».",
    author: "مصطفى صادق الرافعي",
  },
  hero: {
    text: "«القراءة وحدها هي التي تُعطي الإنسان الواحد أكثر من حياة واحدة؛ لأنها تزيد هذه الحياة عمقًا، وإن كانت لا تطيلها بمقدار الحساب».",
    author: "عباس محمود العقاد",
  },
  reviews: {
    text: "«أنت لا تقرأ لتأخذ آراء المؤلف وتجعلها في رأسك كما تضع البضاعة في الصندوق، بل تقرأ لتفكر فيما يكتب، وتناقشه وتستفيد منه».",
    author: "علي الطنطاوي",
  },
  leaderboard: {
    text: "«إن أمةً أول كلمة نزلت في كتابها (اقرأ) لا يجوز أن تكون أمةً أميّة، ولا أن تكون القراءة فيها ترفًا فكريًا».",
    author: "د. محمد الغزالي",
  },
  footer: {
    text: "«إن الكتاب الذي لا يثير في نفسك فكرة، ولا يوقظ في عقلك تساؤلًا، هو كتاب لم يضف إليك شيئًا».",
    author: "مالك بن نبي",
  },
};

const isTruthy = (val) => val === true || String(val).toLowerCase() === "true";

function parseParts(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  // إذا كانت أرقام أجزاء فقط مثل "1, 2, 4" أو "1-2" نقسّمها لشارات
  if (/^[\d\s,،\-]+$/.test(text)) {
    return text
      .split(/[,،\s]+/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => ({ label: `الجزء ${p}`, short: `ج${p}` }));
  }
  // إذا كان وصفًا نصيًا مثل "5 مجلدات (موجود 2، 3، 4، 5)" نعرضه كشارة واحدة
  return [{ label: text, short: text }];
}

function getDaysLeft(dueDateStr) {
  if (!dueDateStr) return null;
  const due = new Date(`${dueDateStr}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due - today) / (1000 * 60 * 60 * 24));
}

function roleLabel(role) {
  if (role === "admin") return "مدير المنصة";
  if (role === "owner") return "صاحب مكتبة";
  return "عضو قارئ";
}

function statusBadge(status) {
  if (status === "available")
    return { text: "متاح للاستعارة", cls: "bg-[#1E4638] text-white" };
  if (status === "pending")
    return { text: "بانتظار الموافقة", cls: "bg-[#B67E43] text-white" };
  return { text: "مستعار حاليًا", cls: "bg-[#7C2D12] text-white" };
}

/* ==================== مكون شعار المكتبة ==================== */
function BrandLogo({ size = "md" }) {
  const [imgError, setImgError] = useState(false);
  const dims =
    size === "lg" ? "w-24 h-24" : size === "sm" ? "w-10 h-10" : "w-12 h-12";

  if (imgError) {
    return (
      <div
        className={`${dims} rounded-full bg-[#1E4638] border-2 border-[#B67E43] flex items-center justify-center text-[#FBF7F0] shadow-md shrink-0`}
      >
        <BookOpen className={size === "lg" ? "w-10 h-10" : "w-6 h-6"} />
      </div>
    );
  }

  return (
    <img
      src="/logo.png"
      alt="شعار مكتبة جدي - الفكرة لا تموت"
      onError={() => setImgError(true)}
      className={`${dims} rounded-full object-cover border-2 border-[#B67E43]/70 bg-[#FBF7F0] shadow-md shrink-0`}
    />
  );
}

/* ==================== مكون Cloudflare Turnstile ==================== */
function TurnstileWidget({ onVerify, resetSignal }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onVerifyRef = useRef(onVerify);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [errorCode, setErrorCode] = useState("");
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  useEffect(() => {
    onVerifyRef.current = onVerify;
  }, [onVerify]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    let timer = null;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current !== null) return;

      containerRef.current.innerHTML = "";
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "light",
        language: "ar",
        callback: (token) => {
          setStatus("ready");
          setErrorCode("");
          onVerifyRef.current(token);
        },
        "expired-callback": () => {
          onVerifyRef.current("");
        },
        "error-callback": (code) => {
          console.error("Turnstile error code:", code);
          setStatus("error");
          setErrorCode(String(code || ""));
          onVerifyRef.current("");
        },
      });
      setStatus("ready");
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      timer = setInterval(() => {
        if (window.turnstile) {
          clearInterval(timer);
          timer = null;
          renderWidget();
        }
      }, 200);
    }

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current !== null && window.turnstile) {
      try {
        setStatus("ready");
        setErrorCode("");
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore
      }
    }
  }, [resetSignal]);

  const handleManualRetry = () => {
    if (widgetIdRef.current !== null && window.turnstile) {
      setStatus("ready");
      setErrorCode("");
      onVerifyRef.current("");
      window.turnstile.reset(widgetIdRef.current);
    }
  };

  if (!siteKey) {
    return (
      <div className="text-xs text-[#6E6254] bg-[#F3EAD8] border border-[#E5D9C5] rounded-xl px-3 py-2">
        ملاحظة التطوير: لم يتم ضبط <code>VITE_TURNSTILE_SITE_KEY</code> بعد في
        ملف البيئة.
      </div>
    );
  }

  return (
    <div className="my-2 flex flex-col items-center gap-1.5">
      {status === "loading" && (
        <p className="text-xs text-[#6E6254] flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          جارٍ تحميل مربع التحقق البشري...
        </p>
      )}
      <div ref={containerRef} className="flex justify-center min-h-[65px]" />
      {status === "error" && (
        <div className="flex items-center gap-2 text-xs text-[#991B1B]">
          <span>تعذّر التحقق {errorCode ? `(كود: ${errorCode})` : ""}</span>
          <button
            type="button"
            onClick={handleManualRetry}
            className="underline font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      )}
    </div>
  );
}

/* ==================== صفحة تسجيل الدخول والتسجيل ==================== */
function AuthPage({ onAuthSuccess, showToast }) {
  const [mode, setMode] = useState("login"); // login | register
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [libraryName, setLibraryName] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const siteKeyConfigured = Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      showToast("كلمة المرور يجب أن تكون 8 أحرف على الأقل.", "error");
      return;
    }
    if (siteKeyConfigured && !turnstileToken) {
      showToast("يرجى إتمام التحقق البشري (لست روبوتًا) أولًا.", "error");
      return;
    }

    setSubmitting(true);
    try {
      const data =
        mode === "login"
          ? await api.login({
              email: email.trim(),
              password,
              turnstile_token: turnstileToken,
            })
          : await api.register({
              name: name.trim(),
              email: email.trim(),
              password,
              library_name: libraryName.trim(),
              turnstile_token: turnstileToken,
            });

      setToken(data.access_token);
      onAuthSuccess(data.user);
      showToast(
        mode === "login"
          ? `أهلًا بعودتك، ${data.user.name}!`
          : `مرحبًا بك في مكتبة جدي، ${data.user.name}!`,
        "success",
      );
    } catch (err) {
      showToast(err.message, "error");
      setTurnstileToken("");
      setTurnstileReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F0] flex items-center justify-center p-4 md:p-8 relative overflow-hidden">
      <div className="absolute inset-0 opacity-30 pointer-events-none bg-[radial-gradient(#B67E43_1px,transparent_1px)] [background-size:24px_24px]" />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="relative z-10 w-full max-w-4xl bg-white rounded-3xl shadow-2xl border-2 border-[#E5D9C5] overflow-hidden grid md:grid-cols-5"
      >
        {/* الجانب التراثي والاقتباس */}
        <div className="md:col-span-2 bg-[#1E4638] text-[#FBF7F0] p-8 flex flex-col justify-between relative">
          <div className="absolute top-4 left-4 text-[#B67E43]/30">
            <BookMarked className="w-20 h-20" />
          </div>
          <div className="relative z-10 flex flex-col items-center text-center mt-2">
            <BrandLogo size="lg" />
            <h1 className="font-serif-ar text-3xl font-bold mt-4 text-[#FBF7F0]">
              مكتبة جدي
            </h1>
            <p className="text-[#E6C595] text-sm font-semibold mt-1 tracking-wide">
              الفكرة لا تموت
            </p>
            <div className="mt-4 px-3 py-1 rounded-full bg-white/10 border border-[#B67E43]/40 text-xs text-[#F5E6CC]">
              بطاقة عضوية العائلة والأصدقاء
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-6 border-t border-white/15">
            <p className="font-serif-ar text-lg leading-relaxed text-[#F5E6CC]">
              {QUOTES.auth.text}
            </p>
            <p className="text-xs text-[#D4A66A] mt-3 font-bold">
              — {QUOTES.auth.author}
            </p>
          </div>
        </div>

        {/* نموذج بطاقة العضوية */}
        <div className="md:col-span-3 p-6 md:p-10 bg-[#FFFDFA]">
          <div className="flex items-center justify-between border-b border-[#EFE6D8] pb-4 mb-6">
            <div>
              <h2 className="text-2xl font-extrabold text-[#1E4638]">
                {mode === "login" ? "تسجيل الدخول" : "إصدار بطاقة عضوية جديدة"}
              </h2>
              <p className="text-xs text-[#6E6254] mt-1">
                {mode === "login"
                  ? "أدخلي بريدك الإلكتروني لتصفح الرفوف والاستعارة"
                  : "أول عضو يسجل يصبح مدير المنصة تلقائيًا"}
              </p>
            </div>
            <div className="flex bg-[#F3EAD8] p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                }}
                className={`px-3 py-1.5 rounded-lg transition ${
                  mode === "login"
                    ? "bg-[#1E4638] text-white shadow"
                    : "text-[#6E6254]"
                }`}
              >
                دخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                }}
                className={`px-3 py-1.5 rounded-lg transition ${
                  mode === "register"
                    ? "bg-[#1E4638] text-white shadow"
                    : "text-[#6E6254]"
                }`}
              >
                حساب جديد
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-sm font-bold text-[#23201D] mb-1">
                  الاسم الكامل
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: فداء محمد"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC] bg-white focus:outline-none focus:ring-2 focus:ring-[#1E4638]"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-[#23201D] mb-1">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC] bg-white text-left focus:outline-none focus:ring-2 focus:ring-[#1E4638]"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-[#23201D] mb-1">
                كلمة المرور (8 أحرف على الأقل)
              </label>
              <input
                type="password"
                required
                minLength={8}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC] bg-white text-left focus:outline-none focus:ring-2 focus:ring-[#1E4638]"
              />
            </div>

            {mode === "register" && (
              <div>
                <label className="block text-sm font-bold text-[#23201D] mb-1">
                  اسم مكتبتك المنزلية{" "}
                  <span className="text-xs font-normal text-[#6E6254]">
                    (اختياري — املئيه إذا كنتِ ستضيفين كتبًا للعائلة)
                  </span>
                </label>
                <input
                  type="text"
                  value={libraryName}
                  onChange={(e) => setLibraryName(e.target.value)}
                  placeholder="مثال: مكتبة جدي / مكتبة خالي أحمد"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC] bg-white focus:outline-none focus:ring-2 focus:ring-[#1E4638]"
                />
              </div>
            )}

            <TurnstileWidget
              onVerify={setTurnstileToken}
              resetSignal={turnstileReset}
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#1E4638] hover:bg-[#16352A] disabled:opacity-60 text-white font-bold shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>
                    جارٍ الاتصال بالسيرفر (قد يستغرق لحظات عند أول تشغيل)...
                  </span>
                </>
              ) : (
                <span>
                  {mode === "login"
                    ? "فتح بوابة المكتبة"
                    : "إنشاء العضوية والدخول"}
                </span>
              )}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

/* ==================== نافذة تفاصيل الكتاب والمراجعات ==================== */
function BookDetailModal({
  book,
  allBooks,
  currentUser,
  onClose,
  onSelectBook,
  onBorrowSuccess,
  onEditBook,
  onDeleteBook,
  showToast,
}) {
  const [days, setDays] = useState(14);
  const [borrowing, setBorrowing] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const canEdit =
    currentUser.role === "admin" ||
    (book.owner_email &&
      String(book.owner_email).toLowerCase() ===
        String(currentUser.email).toLowerCase());
  const canDelete = currentUser.role === "admin";

  const parts = parseParts(book.available_parts);
  const badge = statusBadge(book.status);

  const relatedBooks = useMemo(() => {
    return allBooks
      .filter(
        (b) =>
          String(b.id) !== String(book.id) &&
          ((book.category && b.category === book.category) ||
            (book.author && b.author === book.author)),
      )
      .slice(0, 3);
  }, [allBooks, book]);

  useEffect(() => {
    let active = true;
    setLoadingReviews(true);
    api
      .getReviews(book.id)
      .then((res) => {
        if (active) setReviews(res || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingReviews(false);
      });
    return () => {
      active = false;
    };
  }, [book.id]);

  const handleBorrow = async () => {
    setBorrowing(true);
    try {
      const res = await api.requestBorrow(book.id, days);
      showToast(
        res.status === "pending"
          ? "تم إرسال طلب الاستعارة وبانتظار موافقة صاحب المكتبة."
          : `تمت الاستعارة بنجاح! موعد الإرجاع: ${res.due_date}`,
        "success",
      );
      onBorrowSuccess();
      onClose();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBorrowing(false);
    }
  };

  const handleAddReview = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setSubmittingReview(true);
    try {
      const created = await api.addReview(book.id, rating, comment.trim());
      setReviews((prev) => [created, ...prev]);
      setComment("");
      setRating(5);
      showToast("تمت إضافة مراجعتك على هامش الكتاب!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSubmittingReview(false);
    }
  };

  const avgRating =
    reviews.length > 0
      ? (
          reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) /
          reviews.length
        ).toFixed(1)
      : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 20 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl bg-[#FBF7F0] rounded-3xl border-2 border-[#E5D9C5] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* الهيدر */}
        <div className="bg-[#1E4638] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-5 h-5 text-[#E6C595] shrink-0" />
            <h3 className="font-bold text-lg truncate">{book.title}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canEdit && (
              <button
                onClick={() => onEditBook(book)}
                title="تعديل بيانات الكتاب"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            )}
            {canDelete && (
              <button
                onClick={() => onDeleteBook(book)}
                title="حذف الكتاب"
                className="p-2 rounded-xl bg-red-500/20 hover:bg-red-500/40 text-red-100 transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* المحتوى القابل للتمرير */}
        <div className="p-6 overflow-y-auto space-y-6">
          <div className="grid md:grid-cols-3 gap-6">
            {/* الغلاف */}
            <div className="md:col-span-1">
              <div className="aspect-[2/3] rounded-2xl overflow-hidden border-2 border-[#E5D9C5] bg-[#1E4638] shadow-lg relative">
                {book.cover_url ? (
                  <img
                    src={book.cover_url}
                    alt={book.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-[#FBF7F0]">
                    <BookMarked className="w-12 h-12 text-[#B67E43] mb-3" />
                    <p className="font-serif-ar text-lg font-bold">
                      {book.title}
                    </p>
                    <p className="text-xs text-[#E6C595] mt-2">{book.author}</p>
                  </div>
                )}
                <span
                  className={`absolute top-3 right-3 text-xs font-bold px-3 py-1 rounded-full shadow ${badge.cls}`}
                >
                  {badge.text}
                </span>
              </div>
            </div>

            {/* التفاصيل والاستعارة */}
            <div className="md:col-span-2 space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E5D9C5]/70 text-[#1E4638]">
                    {book.category}
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#B67E43]/15 text-[#8A5A2B] flex items-center gap-1">
                    <Library className="w-3.5 h-3.5" />
                    {book.library_name}
                  </span>
                  {avgRating && (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      {avgRating} ({reviews.length})
                    </span>
                  )}
                </div>
                <h2 className="font-serif-ar text-3xl font-bold text-[#23201D]">
                  {book.title}
                </h2>
                <p className="text-[#6E6254] font-semibold mt-1">
                  المؤلف: {book.author}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm bg-white p-4 rounded-2xl border border-[#EFE6D8]">
                <div>
                  <span className="text-[#6E6254] text-xs block">
                    النسخة / الطبعة
                  </span>
                  <span className="font-bold">
                    {book.edition || "غير محددة"}
                  </span>
                </div>
                <div>
                  <span className="text-[#6E6254] text-xs block">رقم ISBN</span>
                  <span className="font-bold font-mono text-xs" dir="ltr">
                    {book.isbn || "—"}
                  </span>
                </div>
                {book.due_date && (
                  <div className="col-span-2 pt-2 border-t border-[#EFE6D8]">
                    <span className="text-[#6E6254] text-xs block">
                      موعد الإرجاع المتوقع
                    </span>
                    <span className="font-bold text-[#7C2D12]">
                      {book.due_date}
                    </span>
                  </div>
                )}
              </div>

              {isTruthy(book.is_series) && (
                <div className="bg-white p-4 rounded-2xl border border-[#EFE6D8]">
                  <p className="text-xs font-bold text-[#1E4638] mb-2">
                    سلسلة: {book.series_name || book.title} — الأجزاء المتوفرة:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {parts.length > 0 ? (
                      parts.map((part, idx) => (
                        <span
                          key={idx}
                          className="px-3 py-1 rounded-lg bg-[#1E4638]/10 border border-[#1E4638]/30 text-[#1E4638] text-xs font-bold"
                        >
                          الجزء {part.label}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#6E6254]">غير محددة</span>
                    )}
                  </div>
                </div>
              )}

              {/* صندوق الاستعارة */}
              {book.status === "available" ? (
                <div className="bg-[#1E4638]/5 border border-[#1E4638]/20 rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-[#1E4638] mb-1">
                      مدة الاستعارة المطلوبة
                    </label>
                    <select
                      value={days}
                      onChange={(e) => setDays(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-[#DFD2BC] bg-white text-sm font-bold"
                    >
                      <option value={7}>أسبوع واحد (7 أيام)</option>
                      <option value={14}>أسبوعان (14 يومًا)</option>
                      <option value={21}>ثلاثة أسابيع (21 يومًا)</option>
                      <option value={30}>شهر كامل (30 يومًا)</option>
                    </select>
                  </div>
                  <button
                    onClick={handleBorrow}
                    disabled={borrowing}
                    className="sm:mt-5 px-6 py-2.5 rounded-xl bg-[#1E4638] hover:bg-[#16352A] disabled:opacity-60 text-white font-bold shadow transition cursor-pointer"
                  >
                    {borrowing ? "جارٍ الطلب..." : "طلب استعارة الكتاب"}
                  </button>
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900 flex items-center gap-2">
                  <Clock className="w-5 h-5 shrink-0" />
                  <span>
                    {book.status === "pending"
                      ? "يوجد طلب استعارة قيد المراجعة لهذا الكتاب حاليًا."
                      : `الكتاب مستعار حاليًا ${
                          book.due_date
                            ? `ومن المتوقع عودته في ${book.due_date}`
                            : ""
                        }.`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* اقتراحات من نفس المجال */}
          {relatedBooks.length > 0 && (
            <div className="pt-4 border-t border-[#E5D9C5]">
              <h4 className="font-bold text-[#1E4638] mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#B67E43]" />
                قد يعجبك أيضًا من نفس المجال
              </h4>
              <div className="grid sm:grid-cols-3 gap-3">
                {relatedBooks.map((rb) => (
                  <button
                    key={rb.id}
                    onClick={() => onSelectBook(rb)}
                    className="text-right p-3 rounded-2xl bg-white border border-[#EFE6D8] hover:border-[#B67E43] transition cursor-pointer"
                  >
                    <p className="font-bold text-sm text-[#23201D] line-clamp-1">
                      {rb.title}
                    </p>
                    <p className="text-xs text-[#6E6254] mt-1 line-clamp-1">
                      {rb.author}
                    </p>
                    <span className="inline-block mt-2 text-[11px] font-bold text-[#1E4638]">
                      {rb.library_name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* المراجعات القصيرة وهامش القارئ */}
          <div className="pt-4 border-t border-[#E5D9C5] space-y-4">
            <div className="bg-[#F3EAD8]/70 rounded-2xl p-4 border-r-4 border-[#B67E43]">
              <p className="font-serif-ar text-base text-[#23201D]">
                {QUOTES.reviews.text}
              </p>
              <span className="text-xs font-bold text-[#8A5A2B]">
                — {QUOTES.reviews.author}
              </span>
            </div>

            <form
              onSubmit={handleAddReview}
              className="bg-white p-4 rounded-2xl border border-[#EFE6D8] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#1E4638]">
                  أضيفي تقييمك وسطر رأي على هامش الكتاب
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRating(star)}
                      className="cursor-pointer p-0.5"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= rating
                            ? "fill-amber-400 text-amber-500"
                            : "text-gray-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={300}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="أجمل فكرة خرجتِ بها أو رأيك المختصر في الكتاب..."
                  className="flex-1 px-4 py-2 rounded-xl border border-[#DFD2BC] text-sm focus:outline-none focus:ring-2 focus:ring-[#1E4638]"
                />
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-4 py-2 rounded-xl bg-[#B67E43] hover:bg-[#9C6832] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  نشر
                </button>
              </div>
            </form>

            {loadingReviews ? (
              <p className="text-xs text-[#6E6254] text-center py-2">
                جارٍ تحميل المراجعات...
              </p>
            ) : reviews.length === 0 ? (
              <p className="text-xs text-[#6E6254] text-center py-2">
                لا توجد مراجعات بعد، كوني أول من يكتب على هامش هذا الكتاب!
              </p>
            ) : (
              <div className="space-y-2.5">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-white p-3.5 rounded-2xl border border-[#EFE6D8]"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-sm text-[#1E4638]">
                        {rev.user_name}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: Number(rev.rating) || 0 }).map(
                          (_, i) => (
                            <Star
                              key={i}
                              className="w-3.5 h-3.5 fill-amber-400 text-amber-500"
                            />
                          ),
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-[#3F3A34]">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ==================== نموذج إضافة / تعديل كتاب ==================== */
function BookFormSection({ currentUser, editingBook, onDone, showToast }) {
  const [title, setTitle] = useState(editingBook?.title || "");
  const [author, setAuthor] = useState(editingBook?.author || "");
  const [category, setCategory] = useState(editingBook?.category || "تاريخي");
  const [edition, setEdition] = useState(editingBook?.edition || "");
  const [isbn, setIsbn] = useState(editingBook?.isbn || "");
  const [coverUrl, setCoverUrl] = useState(editingBook?.cover_url || "");
  const [libraryName, setLibraryName] = useState(
    editingBook?.library_name || currentUser.library_name || "مكتبة جدي",
  );
  const [isSeries, setIsSeries] = useState(isTruthy(editingBook?.is_series));
  const [seriesName, setSeriesName] = useState(editingBook?.series_name || "");
  const [availableParts, setAvailableParts] = useState(
    String(editingBook?.available_parts || ""),
  );
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleLookupIsbn = async () => {
    if (!isbn.trim()) {
      showToast("أدخلي رقم ISBN أولًا لجلب الغلاف والبيانات.", "error");
      return;
    }
    setLookingUp(true);
    try {
      const data = await api.lookupIsbn(isbn.trim());
      if (data.title && !title) setTitle(data.title);
      if (data.author && !author) setAuthor(data.author);
      if (data.cover_url) setCoverUrl(data.cover_url);
      showToast("تم جلب بيانات وغلاف الكتاب تلقائيًا!", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      title: title.trim(),
      author: author.trim(),
      category,
      edition: edition.trim(),
      isbn: isbn.trim(),
      cover_url: coverUrl.trim(),
      library_name: libraryName.trim(),
      owner_email: editingBook?.owner_email || currentUser.email,
      is_series: isSeries,
      series_name: isSeries ? seriesName.trim() : "",
      available_parts: isSeries ? availableParts.trim() : "",
    };

    try {
      if (editingBook) {
        await api.updateBook(editingBook.id, payload);
        showToast("تم تحديث بيانات الكتاب بنجاح.", "success");
      } else {
        await api.addBook(payload);
        showToast(
          "تمت إضافة الكتاب إلى الرفوف وحفظه في Google Sheet!",
          "success",
        );
      }
      onDone();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-3xl mx-auto bg-white rounded-3xl border border-[#E5D9C5] shadow-md p-6 md:p-8"
    >
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#EFE6D8]">
        <div>
          <h2 className="text-2xl font-extrabold text-[#1E4638]">
            {editingBook
              ? "تعديل بيانات الكتاب"
              : "إضافة كتاب جديد إلى المكتبة"}
          </h2>
          <p className="text-xs text-[#6E6254] mt-1">
            يمكنكِ إدخال رقم ISBN لجلب صورة الغلاف والعنوان تلقائيًا من Google
            Books و Open Library
          </p>
        </div>
        {editingBook && (
          <button
            onClick={onDone}
            className="text-xs font-bold text-[#6E6254] hover:text-[#23201D] cursor-pointer"
          >
            إلغاء التعديل
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* جلب بالـ ISBN */}
        <div className="bg-[#FBF7F0] p-4 rounded-2xl border border-[#E5D9C5]">
          <label className="block text-xs font-bold text-[#1E4638] mb-1.5">
            رقم الكتاب الدولي (ISBN) — اختياري لجلب الغلاف تلقائيًا
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              dir="ltr"
              value={isbn}
              onChange={(e) => setIsbn(e.target.value)}
              placeholder="مثال: 9789770916735"
              className="flex-1 px-4 py-2.5 rounded-xl border border-[#DFD2BC] bg-white text-left font-mono text-sm"
            />
            <button
              type="button"
              onClick={handleLookupIsbn}
              disabled={lookingUp}
              className="px-4 py-2.5 rounded-xl bg-[#B67E43] hover:bg-[#9C6832] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {lookingUp ? "جارٍ البحث..." : "جلب الغلاف تلقائيًا"}
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-bold mb-1">اسم الكتاب *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC]"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">المؤلف</label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="اختياري إذا كان غير محدد"
              className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC]"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">التصنيف *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC] bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">
              النسخة / الطبعة
            </label>
            <input
              type="text"
              value={edition}
              onChange={(e) => setEdition(e.target.value)}
              placeholder="مثال: الطبعة الثالثة - دار الشروق"
              className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC]"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">
              تابع لمكتبة *
            </label>
            <input
              type="text"
              required
              value={libraryName}
              onChange={(e) => setLibraryName(e.target.value)}
              placeholder="مثال: مكتبة جدي"
              className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC]"
            />
          </div>
          <div>
            <label className="block text-sm font-bold mb-1">
              رابط صورة الغلاف (اختياري)
            </label>
            <input
              type="url"
              dir="ltr"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2BC] text-left text-sm"
            />
          </div>
        </div>

        {/* خيار السلسلة */}
        <div className="bg-[#FBF7F0] p-4 rounded-2xl border border-[#E5D9C5] space-y-3">
          <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-[#1E4638]">
            <input
              type="checkbox"
              checked={isSeries}
              onChange={(e) => setIsSeries(e.target.checked)}
              className="w-4 h-4 accent-[#1E4638]"
            />
            هذا الكتاب جزء من سلسلة
          </label>
          {isSeries && (
            <div className="grid sm:grid-cols-2 gap-3 pt-1">
              <input
                type="text"
                value={seriesName}
                onChange={(e) => setSeriesName(e.target.value)}
                placeholder="اسم السلسلة (مثال: البداية والنهاية)"
                className="px-4 py-2 rounded-xl border border-[#DFD2BC] bg-white text-sm"
              />
              <input
                type="text"
                value={availableParts}
                onChange={(e) => setAvailableParts(e.target.value)}
                placeholder="الأجزاء المتوفرة مفصولة بفاصلة (مثال: 1, 2, 4)"
                className="px-4 py-2 rounded-xl border border-[#DFD2BC] bg-white text-sm"
              />
            </div>
          )}
        </div>

        {coverUrl && (
          <div className="flex items-center gap-4 bg-[#FFFDFA] p-3 rounded-2xl border border-[#EFE6D8]">
            <img
              src={coverUrl}
              alt="معاينة الغلاف"
              className="w-16 h-24 object-cover rounded-lg border border-[#E5D9C5]"
            />
            <span className="text-xs text-[#6E6254]">معاينة غلاف الكتاب</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-[#1E4638] hover:bg-[#16352A] disabled:opacity-60 text-white font-bold shadow-md transition cursor-pointer"
        >
          {saving
            ? "جارٍ الحفظ في قاعدة البيانات..."
            : editingBook
              ? "حفظ التعديلات"
              : "إضافة الكتاب للمكتبة"}
        </button>
      </form>
    </motion.div>
  );
}

/* ==================== التطبيق الرئيسي ==================== */
export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState("shelf"); // shelf | borrowings | leaderboard | wishlist | add
  const [books, setBooks] = useState([]);
  const [borrowings, setBorrowings] = useState([]);
  const [leaderboardData, setLeaderboardData] = useState({
    month: "",
    challenge: "قراءة ٣ كتب تاريخ",
    leaderboard: [],
  });
  const [wishlist, setWishlist] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  // فلاتر البحث
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("الكل");
  const [libraryFilter, setLibraryFilter] = useState("الكل");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(24);

  useEffect(() => {
    setVisibleCount(24);
  }, [search, categoryFilter, libraryFilter, availableOnly]);

  // نوافذ وحالات
  const [selectedBook, setSelectedBook] = useState(null);
  const [editingBook, setEditingBook] = useState(null);
  const [toast, setToast] = useState(null);

  // فورم الأمنيات
  const [wishTitle, setWishTitle] = useState("");
  const [wishAuthor, setWishAuthor] = useState("");
  const [wishCategory, setWishCategory] = useState("قصص");

  const showToast = (message, type = "success") => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((curr) => (curr && curr.message === message ? null : curr));
    }, 4500);
  };

  // فحص الجلسة المحفوظة عند فتح الموقع
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    api
      .me()
      .then((u) => setUser(u))
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const fetchWithRetry = async (fn, retries = 2, delayMs = 3500) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        const isNetworkErr =
          err?.message === "Failed to fetch" || err?.name === "TypeError";
        if (!isNetworkErr || attempt === retries) throw err;
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  };

  const refreshAll = async () => {
    if (!getToken()) return;
    setLoadingData(true);
    try {
      // 1. تحميل الكتب أولًا مع إعادة محاولة تلقائية لو السيرفر يستيقظ
      const bks = await fetchWithRetry(() => api.getBooks());
      setBooks(bks || []);

      // 2. تحميل باقي التابات بشكل مستقل حتى لا يُخفي فشل أي تاب الكتب
      const [brwsRes, lbRes, wlRes, meRes] = await Promise.allSettled([
        fetchWithRetry(() => api.getBorrowings(), 1),
        fetchWithRetry(() => api.getLeaderboard(), 1),
        fetchWithRetry(() => api.getWishlist(), 1),
        fetchWithRetry(() => api.me(), 1),
      ]);

      if (brwsRes.status === "fulfilled") setBorrowings(brwsRes.value || []);
      if (lbRes.status === "fulfilled" && lbRes.value)
        setLeaderboardData(lbRes.value);
      if (wlRes.status === "fulfilled") setWishlist(wlRes.value || []);
      if (meRes.status === "fulfilled" && meRes.value) setUser(meRes.value);
    } catch (err) {
      showToast(
        "السيرفر قيد التشغيل الآن — انتظري ثوانٍ واضغطي زر التحديث بالأعلى.",
        "error",
      );
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (user) {
      refreshAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setBooks([]);
    setBorrowings([]);
    setActiveTab("shelf");
  };

  const librariesList = useMemo(() => {
    const set = new Set(books.map((b) => b.library_name).filter(Boolean));
    return ["الكل", ...Array.from(set)];
  }, [books]);

  const filteredBooks = useMemo(() => {
    return books.filter((b) => {
      if (availableOnly && b.status !== "available") return false;
      if (categoryFilter !== "الكل" && b.category !== categoryFilter)
        return false;
      if (libraryFilter !== "الكل" && b.library_name !== libraryFilter)
        return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay =
          `${b.title} ${b.author} ${b.series_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [books, search, categoryFilter, libraryFilter, availableOnly]);

  const visibleBooks = useMemo(
    () => filteredBooks.slice(0, visibleCount),
    [filteredBooks, visibleCount],
  );

  const pendingForMeCount = useMemo(() => {
    if (!user) return 0;
    return borrowings.filter(
      (b) =>
        b.status === "pending" &&
        (user.role === "admin" ||
          String(b.owner_email).toLowerCase() ===
            String(user.email).toLowerCase()),
    ).length;
  }, [borrowings, user]);

  const handleDeleteBook = async (book) => {
    if (!window.confirm(`هل أنتِ متأكدة من حذف كتاب «${book.title}»؟`)) return;
    try {
      await api.deleteBook(book.id);
      setSelectedBook(null);
      showToast("تم حذف الكتاب بنجاح.", "success");
      refreshAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleDecision = async (id, approve) => {
    try {
      const res = await api.decideBorrow(id, approve);
      showToast(res.message, "success");
      refreshAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleReturn = async (id) => {
    try {
      const res = await api.returnBook(id);
      const ptsText =
        res.points_delta > 0
          ? `(+${res.points_delta} نقاط للالتزام بالموعد!)`
          : `(${res.points_delta} نقاط بسبب التأخير)`;
      showToast(`${res.message} ${ptsText}`, res.is_late ? "error" : "success");
      refreshAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleAddWishlist = async (e) => {
    e.preventDefault();
    if (!wishTitle.trim()) return;
    try {
      await api.addWishlist({
        title: wishTitle.trim(),
        author: wishAuthor.trim(),
        category: wishCategory,
      });
      setWishTitle("");
      setWishAuthor("");
      showToast("تمت إضافة الكتاب إلى قائمة أمنيات العائلة!", "success");
      refreshAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const handleFulfillWishlist = async (id) => {
    try {
      const res = await api.fulfillWishlist(id);
      showToast(res.message, "success");
      refreshAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#FBF7F0] flex flex-col items-center justify-center gap-4 text-[#1E4638]">
        <BrandLogo size="lg" />
        <p className="font-bold flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" />
          جارٍ فتح أبواب مكتبة جدي...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthPage onAuthSuccess={(u) => setUser(u)} showToast={showToast} />
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              className={`fixed bottom-5 left-5 right-5 sm:right-auto sm:min-w-[320px] z-50 px-5 py-3.5 rounded-2xl shadow-xl font-bold text-sm flex items-center gap-2 text-white ${
                toast.type === "error" ? "bg-[#991B1B]" : "bg-[#1E4638]"
              }`}
            >
              {toast.type === "error" ? (
                <AlertCircle className="w-5 h-5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 shrink-0" />
              )}
              <span>{toast.message}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }

  const canAddBooks = user.role === "admin" || user.role === "owner";

  return (
    <div className="min-h-screen bg-[#FBF7F0] text-[#23201D] flex flex-col">
      {/* الشريط العلوي */}
      <header className="sticky top-0 z-30 bg-[#1E4638] text-[#FBF7F0] shadow-lg border-b-2 border-[#B67E43]/60">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <button
            onClick={() => {
              setEditingBook(null);
              setActiveTab("shelf");
            }}
            className="flex items-center gap-3 cursor-pointer"
          >
            <BrandLogo size="md" />
            <div className="text-right">
              <h1 className="font-serif-ar text-2xl font-bold leading-none">
                مكتبة جدي
              </h1>
              <span className="text-[11px] text-[#E6C595] font-semibold">
                الفكرة لا تموت
              </span>
            </div>
          </button>

          {/* التنقل بين الصفحات */}
          <nav className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
            <button
              onClick={() => setActiveTab("shelf")}
              className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === "shelf"
                  ? "bg-[#B67E43] text-white shadow"
                  : "hover:bg-white/10 text-[#F5E6CC]"
              }`}
            >
              <BookOpen className="w-4 h-4" />
              الرفوف
            </button>

            <button
              onClick={() => setActiveTab("borrowings")}
              className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 relative cursor-pointer ${
                activeTab === "borrowings"
                  ? "bg-[#B67E43] text-white shadow"
                  : "hover:bg-white/10 text-[#F5E6CC]"
              }`}
            >
              <Clock className="w-4 h-4" />
              الاستعارات
              {pendingForMeCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-red-500 text-white">
                  {pendingForMeCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("leaderboard")}
              className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === "leaderboard"
                  ? "bg-[#B67E43] text-white shadow"
                  : "hover:bg-white/10 text-[#F5E6CC]"
              }`}
            >
              <Trophy className="w-4 h-4" />
              نادي القراء
            </button>

            <button
              onClick={() => setActiveTab("wishlist")}
              className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === "wishlist"
                  ? "bg-[#B67E43] text-white shadow"
                  : "hover:bg-white/10 text-[#F5E6CC]"
              }`}
            >
              <Heart className="w-4 h-4" />
              الأمنيات
            </button>

            {canAddBooks && (
              <button
                onClick={() => {
                  setEditingBook(null);
                  setActiveTab("add");
                }}
                className={`px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
                  activeTab === "add"
                    ? "bg-[#B67E43] text-white shadow"
                    : "hover:bg-white/10 text-[#F5E6CC]"
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                إضافة كتاب
              </button>
            )}
          </nav>

          {/* بيانات العضو */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-bold flex items-center gap-1">
                {user.role === "admin" ? (
                  <Shield className="w-3.5 h-3.5 text-[#E6C595]" />
                ) : (
                  <User className="w-3.5 h-3.5 text-[#E6C595]" />
                )}
                {user.name}
              </span>
              <span className="text-[11px] text-[#E6C595]">
                {roleLabel(user.role)} • {user.points} نقطة
              </span>
            </div>
            <button
              onClick={refreshAll}
              title="تحديث البيانات"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingData ? "animate-spin" : ""}`}
              />
            </button>
            <button
              onClick={handleLogout}
              title="تسجيل الخروج"
              className="p-2 rounded-xl bg-white/10 hover:bg-red-500/40 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* المحتوى الرئيسي */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8">
        <AnimatePresence mode="wait">
          {/* ==================== 1. صفحة الرفوف ==================== */}
          {activeTab === "shelf" && (
            <motion.div
              key="shelf"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-8"
            >
              {/* اقتباس العقاد */}
              <section className="bg-gradient-to-l from-[#1E4638] to-[#285A48] text-[#FBF7F0] rounded-3xl p-6 md:p-10 shadow-xl relative overflow-hidden">
                <div className="max-w-3xl relative z-10">
                  <p className="font-serif-ar text-xl md:text-2xl leading-relaxed">
                    {QUOTES.hero.text}
                  </p>
                  <p className="text-sm font-bold text-[#E6C595] mt-3">
                    — {QUOTES.hero.author}
                  </p>
                </div>
                <BookMarked className="w-40 h-40 text-white/5 absolute -left-6 -bottom-6" />
              </section>

              {/* شريط البحث والفلاتر */}
              <section className="bg-white rounded-3xl p-4 md:p-5 border border-[#E5D9C5] shadow-sm space-y-4">
                <div className="grid md:grid-cols-12 gap-3">
                  <div className="md:col-span-5 relative">
                    <Search className="w-4 h-4 text-[#6E6254] absolute right-3.5 top-3.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="ابحثي باسم الكتاب، المؤلف، أو السلسلة..."
                      className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-[#DFD2BC] focus:outline-none focus:ring-2 focus:ring-[#1E4638] text-sm"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#DFD2BC] bg-white text-sm font-semibold"
                    >
                      <option value="الكل">كل التصنيفات</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <select
                      value={libraryFilter}
                      onChange={(e) => setLibraryFilter(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-[#DFD2BC] bg-white text-sm font-semibold"
                    >
                      {librariesList.map((lib) => (
                        <option key={lib} value={lib}>
                          {lib === "الكل" ? "كل المكتبات" : lib}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2 flex items-center justify-center">
                    <label className="flex items-center gap-2 text-sm font-bold text-[#1E4638] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={availableOnly}
                        onChange={(e) => setAvailableOnly(e.target.checked)}
                        className="w-4 h-4 accent-[#1E4638]"
                      />
                      المتاح فقط
                    </label>
                  </div>
                </div>
              </section>

              {/* شبكة الكتب */}
              {filteredBooks.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-3xl border border-[#E5D9C5] space-y-3 px-4">
                  <BookOpen className="w-12 h-12 mx-auto text-[#B67E43]" />
                  <p className="font-bold text-lg text-[#1E4638]">
                    {loadingData
                      ? "جارٍ تحميل الكتب من المكتبة..."
                      : books.length === 0
                        ? "الرفوف لا تزال فارغة!"
                        : "لا توجد كتب مطابقة لبحثك حاليًا."}
                  </p>
                  <p className="font-serif-ar text-sm text-[#6E6254] max-w-md mx-auto">
                    {QUOTES.footer.text} — {QUOTES.footer.author}
                  </p>
                  {canAddBooks && books.length === 0 && (
                    <button
                      onClick={() => setActiveTab("add")}
                      className="mt-2 px-5 py-2.5 rounded-xl bg-[#1E4638] text-white font-bold text-sm cursor-pointer"
                    >
                      أضيفي أول كتاب الآن
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-center justify-between text-xs font-bold text-[#6E6254] px-1">
                    <span>
                      عرض {visibleBooks.length} من أصل {filteredBooks.length}{" "}
                      كتاب
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {visibleBooks.map((book) => {
                      const badge = statusBadge(book.status);
                      const parts = parseParts(book.available_parts);
                      return (
                        <motion.div
                          key={book.id}
                          whileHover={{ y: -8, scale: 1.01 }}
                          transition={{
                            type: "spring",
                            stiffness: 260,
                            damping: 20,
                          }}
                          onClick={() => setSelectedBook(book)}
                          className="bg-white rounded-3xl border border-[#E5D9C5] shadow-sm hover:shadow-xl overflow-hidden cursor-pointer flex flex-col"
                        >
                          <div className="h-56 bg-[#1E4638] relative overflow-hidden">
                            {book.cover_url ? (
                              <img
                                src={book.cover_url}
                                alt={book.title}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full p-5 flex flex-col items-center justify-center text-center text-[#FBF7F0]">
                                <BookMarked className="w-10 h-10 text-[#B67E43] mb-2" />
                                <h3 className="font-serif-ar text-lg font-bold line-clamp-2">
                                  {book.title}
                                </h3>
                              </div>
                            )}
                            <span
                              className={`absolute top-3 right-3 text-[11px] font-bold px-2.5 py-1 rounded-full shadow ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                            <span className="absolute bottom-3 left-3 text-[11px] font-bold px-2.5 py-1 rounded-full bg-black/60 text-white backdrop-blur-sm">
                              {book.category || "غير مصنف"}
                            </span>
                          </div>

                          <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                            <div>
                              <h3 className="font-bold text-base text-[#23201D] line-clamp-2">
                                {book.title}
                              </h3>
                              <p className="text-xs text-[#6E6254] mt-0.5 line-clamp-1">
                                {book.author || "غير محدد"}
                              </p>
                            </div>

                            {isTruthy(book.is_series) && parts.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {parts.slice(0, 5).map((p, i) => (
                                  <span
                                    key={i}
                                    className="text-[10px] px-2 py-0.5 rounded bg-[#F3EAD8] text-[#1E4638] font-bold"
                                  >
                                    {p.short}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="pt-2 border-t border-[#EFE6D8] flex items-center justify-between text-xs text-[#8A5A2B] font-bold">
                              <span className="flex items-center gap-1 truncate">
                                <Library className="w-3.5 h-3.5 shrink-0" />
                                {book.library_name}
                              </span>
                              <span className="text-[#1E4638] shrink-0">
                                التفاصيل ←
                              </span>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>

                  {visibleCount < filteredBooks.length && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + 24)}
                        className="px-6 py-3 rounded-2xl bg-white hover:bg-[#1E4638] text-[#1E4638] hover:text-white border-2 border-[#1E4638] font-bold text-sm shadow-sm transition cursor-pointer"
                      >
                        عرض المزيد ({filteredBooks.length - visibleCount} كتاب
                        متبقٍ)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}
          {/* ==================== 2. الاستعارات والموافقات ==================== */}
          {activeTab === "borrowings" && (
            <motion.div
              key="borrowings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-6"
            >
              <div>
                <h2 className="text-2xl font-extrabold text-[#1E4638]">
                  الاستعارات وطلبات الموافقة
                </h2>
                <p className="text-sm text-[#6E6254] mt-1">
                  إرجاع الكتاب في موعده يمنحك +10 نقاط، والتأخير يخصم 10 نقاط.
                  التذكير بالإيميل يُرسل تلقائيًا قبل الموعد بيومين.
                </p>
              </div>

              {borrowings.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-[#E5D9C5] text-[#6E6254]">
                  لا توجد طلبات استعارة مسجلة لكِ حاليًا.
                </div>
              ) : (
                <div className="space-y-3">
                  {borrowings.map((b) => {
                    const isOwnerOrAdmin =
                      user.role === "admin" ||
                      String(b.owner_email).toLowerCase() ===
                        String(user.email).toLowerCase();
                    const daysLeft = getDaysLeft(b.due_date);

                    return (
                      <div
                        key={b.id}
                        className="bg-white rounded-2xl p-5 border border-[#E5D9C5] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-lg text-[#23201D]">
                              {b.book_title}
                            </h3>
                            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#F3EAD8] text-[#8A5A2B] font-bold">
                              {b.library_name}
                            </span>
                            {b.status === "pending" && (
                              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                                بانتظار موافقة صاحب المكتبة
                              </span>
                            )}
                            {b.status === "approved" && (
                              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                استعارة نشطة
                              </span>
                            )}
                            {b.status === "returned" && (
                              <span className="text-xs px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 font-bold">
                                تم الإرجاع
                              </span>
                            )}
                            {b.status === "rejected" && (
                              <span className="text-xs px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                                مرفوض
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#6E6254]">
                            المستعير: <b>{b.borrower_name}</b> • المدة المطلوبة:{" "}
                            <b>{b.days} يوم</b>
                            {b.due_date && (
                              <>
                                {" "}
                                • موعد الإرجاع: <b>{b.due_date}</b>
                              </>
                            )}
                          </p>
                          {b.status === "approved" && daysLeft !== null && (
                            <p
                              className={`text-xs font-bold ${
                                daysLeft < 0
                                  ? "text-red-700"
                                  : daysLeft <= 2
                                    ? "text-amber-700"
                                    : "text-[#1E4638]"
                              }`}
                            >
                              {daysLeft < 0
                                ? `متأخر منذ ${Math.abs(daysLeft)} يوم!`
                                : daysLeft === 0
                                  ? "اليوم هو موعد الإرجاع"
                                  : `متبقي ${daysLeft} يوم على الإرجاع`}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {b.status === "pending" && isOwnerOrAdmin && (
                            <>
                              <button
                                onClick={() => handleDecision(b.id, true)}
                                className="px-4 py-2 rounded-xl bg-[#1E4638] hover:bg-[#16352A] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                موافقة
                              </button>
                              <button
                                onClick={() => handleDecision(b.id, false)}
                                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle className="w-4 h-4" />
                                رفض
                              </button>
                            </>
                          )}
                          {b.status === "approved" && (
                            <button
                              onClick={() => handleReturn(b.id)}
                              className="px-4 py-2 rounded-xl bg-[#B67E43] hover:bg-[#9C6832] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                              تسجيل إرجاع الكتاب
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {/* ==================== 3. نادي القراء وتحدي الشهر ==================== */}
          {activeTab === "leaderboard" && (
            <motion.div
              key="leaderboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-6"
            >
              <div className="bg-[#1E4638] text-[#FBF7F0] rounded-3xl p-6 md:p-8 shadow-lg">
                <p className="font-serif-ar text-xl md:text-2xl leading-relaxed">
                  {QUOTES.leaderboard.text}
                </p>
                <p className="text-sm text-[#E6C595] font-bold mt-2">
                  — {QUOTES.leaderboard.author}
                </p>

                <div className="mt-6 bg-white/10 border border-[#B67E43]/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Award className="w-9 h-9 text-[#E6C595] shrink-0" />
                    <div>
                      <p className="text-xs text-[#E6C595] font-bold">
                        تحدي شهر {leaderboardData.month}
                      </p>
                      <h3 className="font-bold text-lg">
                        {leaderboardData.challenge || "قراءة ٣ كتب تاريخ"} —
                        واحصلي على شارة «مؤرخ الشهر 🏅»
                      </h3>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-3">
                {leaderboardData.leaderboard.map((member, index) => {
                  const pct = Math.min(
                    100,
                    Math.round(
                      ((member.history_books_this_month || 0) /
                        (member.challenge_target || 3)) *
                        100,
                    ),
                  );
                  return (
                    <div
                      key={member.id}
                      className="bg-white rounded-2xl p-5 border border-[#E5D9C5] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center font-extrabold text-lg ${
                            index === 0
                              ? "bg-amber-400 text-[#23201D]"
                              : index === 1
                                ? "bg-gray-200 text-[#23201D]"
                                : index === 2
                                  ? "bg-[#CD7F32] text-white"
                                  : "bg-[#F3EAD8] text-[#1E4638]"
                          }`}
                        >
                          #{index + 1}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-base">
                              {member.name}
                            </h3>
                            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#1E4638]/10 text-[#1E4638] font-bold">
                              {member.badge}
                            </span>
                          </div>
                          <p className="text-xs text-[#6E6254] mt-1">
                            كتب هذا الشهر: <b>{member.books_this_month}</b> •
                            تحدي التاريخ:{" "}
                            <b>
                              {member.history_books_this_month}/
                              {member.challenge_target}
                            </b>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="w-32">
                          <div className="h-2 bg-[#EFE6D8] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#B67E43] rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-[#6E6254]">
                            تقدم تحدي الشهر {pct}%
                          </span>
                        </div>
                        <div className="text-left min-w-[72px]">
                          <span className="block text-xl font-extrabold text-[#1E4638]">
                            {member.points}
                          </span>
                          <span className="text-[11px] text-[#6E6254]">
                            نقطة
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ==================== 4. قائمة الأمنيات ==================== */}
          {activeTab === "wishlist" && (
            <motion.div
              key="wishlist"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-6"
            >
              <div className="bg-white rounded-3xl p-6 border border-[#E5D9C5] shadow-sm">
                <h2 className="text-2xl font-extrabold text-[#1E4638] mb-1">
                  قائمة أمنيات العائلة
                </h2>
                <p className="text-sm text-[#6E6254] mb-4">
                  ابحثي عن كتاب غير موجود في الرفوف؟ اطلبيه هنا ليرى أفراد
                  العائلة من يستطيع توفيره.
                </p>
                <form
                  onSubmit={handleAddWishlist}
                  className="grid sm:grid-cols-12 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={wishTitle}
                    onChange={(e) => setWishTitle(e.target.value)}
                    placeholder="اسم الكتاب المطلوب *"
                    className="sm:col-span-4 px-4 py-2.5 rounded-xl border border-[#DFD2BC] text-sm"
                  />
                  <input
                    type="text"
                    value={wishAuthor}
                    onChange={(e) => setWishAuthor(e.target.value)}
                    placeholder="المؤلف (اختياري)"
                    className="sm:col-span-3 px-4 py-2.5 rounded-xl border border-[#DFD2BC] text-sm"
                  />
                  <select
                    value={wishCategory}
                    onChange={(e) => setWishCategory(e.target.value)}
                    className="sm:col-span-3 px-3 py-2.5 rounded-xl border border-[#DFD2BC] bg-white text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="sm:col-span-2 py-2.5 rounded-xl bg-[#1E4638] hover:bg-[#16352A] text-white font-bold text-sm cursor-pointer"
                  >
                    إضافة طلب
                  </button>
                </form>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {wishlist.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white rounded-2xl p-5 border border-[#E5D9C5] flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#F3EAD8] text-[#1E4638] font-bold">
                          {item.category}
                        </span>
                        {item.status === "fulfilled" && (
                          <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            تم التعهد بتوفيره ✓
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-base">{item.title}</h3>
                      {item.author && (
                        <p className="text-xs text-[#6E6254] mt-0.5">
                          {item.author}
                        </p>
                      )}
                      <p className="text-xs text-[#6E6254] mt-2">
                        بطلب من: <b>{item.requested_by_name}</b>
                      </p>
                    </div>

                    {item.status === "fulfilled" ? (
                      <p className="text-xs font-bold text-[#1E4638] bg-[#1E4638]/5 p-2.5 rounded-xl">
                        سيوفره: {item.fulfilled_by}
                      </p>
                    ) : (
                      <button
                        onClick={() => handleFulfillWishlist(item.id)}
                        className="w-full py-2 rounded-xl bg-[#B67E43] hover:bg-[#9C6832] text-white font-bold text-xs cursor-pointer"
                      >
                        أستطيع توفير هذا الكتاب
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {/* ==================== 5. إضافة أو تعديل كتاب ==================== */}
          {activeTab === "add" && canAddBooks && (
            <BookFormSection
              key={editingBook ? `edit-${editingBook.id}` : "add-new"}
              currentUser={user}
              editingBook={editingBook}
              showToast={showToast}
              onDone={() => {
                setEditingBook(null);
                setActiveTab("shelf");
                refreshAll();
              }}
            />
          )}
        </AnimatePresence>
      </main>

      {/* الفوتر */}
      <footer className="bg-[#23201D] text-[#E5D9C5] py-8 mt-12 border-t-2 border-[#B67E43]/40">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-right">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <div>
              <p className="font-serif-ar font-bold text-lg text-white">
                مكتبة جدي — الفكرة لا تموت
              </p>
              <p className="text-xs text-[#B6A997]">
                منصة عائلية لتنظيم وتبادل الكتب وتشجيع القراءة
              </p>
            </div>
          </div>
          <p className="font-serif-ar text-sm text-[#E6C595] max-w-xl">
            {QUOTES.footer.text}{" "}
            <span className="font-sans text-xs text-[#B6A997]">
              — {QUOTES.footer.author}
            </span>
          </p>
        </div>
      </footer>

      {/* نافذة تفاصيل الكتاب */}
      <AnimatePresence>
        {selectedBook && (
          <BookDetailModal
            book={selectedBook}
            allBooks={books}
            currentUser={user}
            onClose={() => setSelectedBook(null)}
            onSelectBook={(b) => setSelectedBook(b)}
            onBorrowSuccess={refreshAll}
            onEditBook={(b) => {
              setSelectedBook(null);
              setEditingBook(b);
              setActiveTab("add");
            }}
            onDeleteBook={handleDeleteBook}
            showToast={showToast}
          />
        )}
      </AnimatePresence>

      {/* إشعارات التوست */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            className={`fixed bottom-5 left-5 right-5 sm:right-auto sm:min-w-[320px] z-50 px-5 py-3.5 rounded-2xl shadow-xl font-bold text-sm flex items-center gap-2 text-white ${
              toast.type === "error" ? "bg-[#991B1B]" : "bg-[#1E4638]"
            }`}
          >
            {toast.type === "error" ? (
              <AlertCircle className="w-5 h-5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
