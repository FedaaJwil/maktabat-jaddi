import os
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field

from auth import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
    verify_turnstile,
)
from mailer import send_reminder_email
from sheets_db import db

load_dotenv()

app = FastAPI(title="مكتبة جدي API — الفكرة لا تموت", version="1.0.0")

frontend_origin = os.getenv("FRONTEND_ORIGIN", "*")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin] if frontend_origin != "*" else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event() -> None:
    try:
        db.ensure_all_tabs()
    except Exception as exc:
        # يسمح للسيرفر بالإقلاع حتى لو لم تُضبط المتغيرات محليًا بعد
        print(f"Warning during sheet init: {exc}")


# ======================== Schemas ========================

class RegisterIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    library_name: Optional[str] = ""
    turnstile_token: str = ""


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    turnstile_token: str = ""


class BookIn(BaseModel):
    title: str = Field(..., min_length=1)
    author: str = Field(..., min_length=1)
    category: str = Field(..., min_length=1)
    edition: Optional[str] = ""
    isbn: Optional[str] = ""
    cover_url: Optional[str] = ""
    library_name: str = Field(..., min_length=1)
    owner_email: Optional[str] = ""
    is_series: bool = False
    series_name: Optional[str] = ""
    available_parts: Optional[str] = ""


class BorrowIn(BaseModel):
    book_id: str
    days: int = Field(default=14, ge=1, le=60)


class ReviewIn(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field(..., min_length=2, max_length=300)


class WishlistIn(BaseModel):
    title: str = Field(..., min_length=1)
    author: Optional[str] = ""
    category: Optional[str] = "أخرى"


# ======================== Helpers ========================

def _public_user(u: dict) -> dict:
    return {
        "id": u["id"],
        "name": u["name"],
        "email": u["email"],
        "role": u.get("role", "member"),
        "library_name": u.get("library_name", ""),
        "points": int(u.get("points") or 0),
    }


def _find_book(book_id: str) -> dict:
    for b in db.get_all("books"):
        if str(b["id"]) == str(book_id):
            return b
    raise HTTPException(status_code=404, detail="الكتاب غير موجود.")


def _find_user_by_email(email: str) -> Optional[dict]:
    target = str(email).strip().lower()
    if not target:
        return None
    for u in db.get_all("users"):
        if str(u["email"]).strip().lower() == target:
            return u
    return None


def _can_manage_book(user: dict, book: dict) -> bool:
    if user.get("role") == "admin":
        return True
    owner_email = str(book.get("owner_email", "")).strip().lower()
    return owner_email != "" and owner_email == str(user["email"]).strip().lower()


# ======================== Health ========================

@app.get("/")
def health_check():
    return {"status": "ok", "service": "مكتبة جدي API"}


# ======================== Auth ========================

@app.post("/auth/register", status_code=201)
async def register(payload: RegisterIn, request: Request):
    await verify_turnstile(payload.turnstile_token, request.client.host if request.client else None)

    users = db.get_all("users", force_refresh=True)
    email_lower = payload.email.lower()
    if any(str(u["email"]).lower() == email_lower for u in users):
        raise HTTPException(status_code=400, detail="هذا البريد الإلكتروني مسجل بالفعل.")

    # أول مستخدم يسجّل يصبح admin تلقائيًا، والباقي owner لو لديه مكتبة أو member
    if len(users) == 0:
        role = "admin"
    elif payload.library_name and payload.library_name.strip():
        role = "owner"
    else:
        role = "member"

    new_user = {
        "id": str(uuid.uuid4())[:8],
        "name": payload.name.strip(),
        "email": email_lower,
        "password_hash": hash_password(payload.password),
        "role": role,
        "library_name": (payload.library_name or "").strip(),
        "points": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    db.append("users", new_user)
    token = create_access_token(new_user)
    return {"access_token": token, "token_type": "bearer", "user": _public_user(new_user)}


@app.post("/auth/login")
async def login(payload: LoginIn, request: Request):
    await verify_turnstile(payload.turnstile_token, request.client.host if request.client else None)

    user = _find_user_by_email(payload.email)
    if not user or not verify_password(payload.password, str(user.get("password_hash", ""))):
        raise HTTPException(status_code=401, detail="البريد الإلكتروني أو كلمة المرور غير صحيحة.")

    token = create_access_token(user)
    return {"access_token": token, "token_type": "bearer", "user": _public_user(user)}


@app.get("/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return _public_user(current_user)


# ======================== ISBN Lookup ========================

@app.get("/isbn/{isbn}")
async def lookup_isbn(isbn: str):
    clean_isbn = isbn.replace("-", "").strip()
    async with httpx.AsyncClient(timeout=8.0) as client:
        # 1. Google Books
        gb = await client.get(f"https://www.googleapis.com/books/v1/volumes?q=isbn:{clean_isbn}")
        if gb.status_code == 200:
            items = gb.json().get("items") or []
            if items:
                info = items[0].get("volumeInfo", {})
                links = info.get("imageLinks", {})
                cover = (links.get("thumbnail") or links.get("smallThumbnail") or "").replace("http://", "https://")
                return {
                    "title": info.get("title", ""),
                    "author": ", ".join(info.get("authors", [])),
                    "cover_url": cover or f"https://covers.openlibrary.org/b/isbn/{clean_isbn}-L.jpg",
                    "source": "google_books",
                }

        # 2. Open Library Fallback
        ol = await client.get(f"https://openlibrary.org/isbn/{clean_isbn}.json")
        if ol.status_code == 200:
            data = ol.json()
            return {
                "title": data.get("title", ""),
                "author": "",
                "cover_url": f"https://covers.openlibrary.org/b/isbn/{clean_isbn}-L.jpg",
                "source": "open_library",
            }

    raise HTTPException(status_code=404, detail="لم يتم العثور على بيانات لهذا الرقم (ISBN).")


# ======================== Books ========================

@app.get("/books")
def list_books(
    search: Optional[str] = None,
    category: Optional[str] = None,
    library: Optional[str] = None,
    available_only: bool = False,
):
    books = db.get_all("books")
    results = []
    for b in books:
        if available_only and b.get("status") != "available":
            continue
        if category and b.get("category") != category:
            continue
        if library and b.get("library_name") != library:
            continue
        if search:
            q = search.strip().lower()
            haystack = f"{b.get('title', '')} {b.get('author', '')} {b.get('series_name', '')}".lower()
            if q not in haystack:
                continue
        results.append(b)
    return results


@app.post("/books", status_code=201)
def add_book(payload: BookIn, current_user: dict = Depends(get_current_user)):
    if current_user.get("role") not in ("admin", "owner"):
        raise HTTPException(status_code=403, detail="إضافة الكتب متاحة للمدير وأصحاب المكتبات فقط.")

    owner_email = (payload.owner_email or current_user["email"]).strip().lower()
    cover = payload.cover_url or (
        f"https://covers.openlibrary.org/b/isbn/{payload.isbn.replace('-', '').strip()}-L.jpg"
        if payload.isbn
        else ""
    )

    book = {
        "id": str(uuid.uuid4())[:8],
        "title": payload.title.strip(),
        "author": payload.author.strip(),
        "category": payload.category.strip(),
        "edition": (payload.edition or "").strip(),
        "isbn": (payload.isbn or "").strip(),
        "cover_url": cover,
        "library_name": payload.library_name.strip(),
        "owner_email": owner_email,
        "is_series": "true" if payload.is_series else "false",
        "series_name": (payload.series_name or "").strip(),
        "available_parts": (payload.available_parts or "").strip(),
        "status": "available",
        "current_borrower_email": "",
        "due_date": "",
    }
    db.append("books", book)
    return book


@app.put("/books/{book_id}")
def update_book(book_id: str, payload: BookIn, current_user: dict = Depends(get_current_user)):
    book = _find_book(book_id)
    if not _can_manage_book(current_user, book):
        raise HTTPException(status_code=403, detail="ليس لديك صلاحية تعديل هذا الكتاب.")

    updates = {
        "title": payload.title.strip(),
        "author": payload.author.strip(),
        "category": payload.category.strip(),
        "edition": (payload.edition or "").strip(),
        "isbn": (payload.isbn or "").strip(),
        "cover_url": (payload.cover_url or book.get("cover_url", "")).strip(),
        "library_name": payload.library_name.strip(),
        "is_series": "true" if payload.is_series else "false",
        "series_name": (payload.series_name or "").strip(),
        "available_parts": (payload.available_parts or "").strip(),
    }
    db.update_by_id("books", book_id, updates)
    return {**book, **updates}


@app.delete("/books/{book_id}")
def delete_book(book_id: str, current_user: dict = Depends(get_current_user)):
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="حذف الكتب متاح لمدير المنصة فقط.")
    if not db.delete_by_id("books", book_id):
        raise HTTPException(status_code=404, detail="الكتاب غير موجود.")
    return {"message": "تم حذف الكتاب بنجاح."}


# ======================== Borrowings & Approvals ========================

@app.get("/borrowings")
def list_borrowings(current_user: dict = Depends(get_current_user)):
    all_b = db.get_all("borrowings")
    if current_user.get("role") == "admin":
        return all_b
    me = str(current_user["email"]).lower()
    return [
        b for b in all_b
        if str(b.get("borrower_email", "")).lower() == me
        or str(b.get("owner_email", "")).lower() == me
    ]


@app.post("/borrowings", status_code=201)
def request_borrow(payload: BorrowIn, current_user: dict = Depends(get_current_user)):
    book = _find_book(payload.book_id)
    if book.get("status") != "available":
        raise HTTPException(status_code=400, detail="الكتاب غير متاح حاليًا للاستعارة.")

    owner_email = str(book.get("owner_email", "")).strip().lower()
    borrower_email = str(current_user["email"]).strip().lower()
    owner_is_registered = _find_user_by_email(owner_email) is not None

    needs_approval = owner_is_registered and (owner_email != borrower_email)
    today = date.today()
    now_iso = datetime.now(timezone.utc).isoformat()

    if needs_approval:
        borrow_status = "pending"
        book_status = "pending"
        approved_at = ""
        due_str = ""
    else:
        borrow_status = "approved"
        book_status = "borrowed"
        approved_at = now_iso
        due_str = (today + timedelta(days=payload.days)).isoformat()

    record = {
        "id": str(uuid.uuid4())[:8],
        "book_id": book["id"],
        "book_title": book["title"],
        "book_category": book["category"],
        "library_name": book["library_name"],
        "owner_email": owner_email,
        "borrower_email": borrower_email,
        "borrower_name": current_user["name"],
        "status": borrow_status,
        "days": payload.days,
        "requested_at": now_iso,
        "approved_at": approved_at,
        "due_date": due_str,
        "returned_at": "",
    }
    db.append("borrowings", record)
    db.update_by_id(
        "books",
        book["id"],
        {
            "status": book_status,
            "current_borrower_email": borrower_email if book_status == "borrowed" else "",
            "due_date": due_str,
        },
    )
    return record


@app.post("/borrowings/{borrowing_id}/decision")
def decide_borrowing(
    borrowing_id: str,
    approve: bool,
    current_user: dict = Depends(get_current_user),
):
    borrowings = db.get_all("borrowings", force_refresh=True)
    target = next((b for b in borrowings if str(b["id"]) == str(borrowing_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="طلب الاستعارة غير موجود.")
    if target.get("status") != "pending":
        raise HTTPException(status_code=400, detail="تم البت في هذا الطلب مسبقًا.")

    is_admin = current_user.get("role") == "admin"
    is_owner = str(target.get("owner_email", "")).lower() == str(current_user["email"]).lower()
    if not (is_admin or is_owner):
        raise HTTPException(status_code=403, detail="فقط صاحب المكتبة أو المدير يمكنه الموافقة أو الرفض.")

    if approve:
        days = int(target.get("days") or 14)
        due_str = (date.today() + timedelta(days=days)).isoformat()
        db.update_by_id(
            "borrowings",
            borrowing_id,
            {
                "status": "approved",
                "approved_at": datetime.now(timezone.utc).isoformat(),
                "due_date": due_str,
            },
        )
        db.update_by_id(
            "books",
            target["book_id"],
            {
                "status": "borrowed",
                "current_borrower_email": target["borrower_email"],
                "due_date": due_str,
            },
        )
        return {"message": "تمت الموافقة على الاستعارة.", "due_date": due_str}
    else:
        db.update_by_id("borrowings", borrowing_id, {"status": "rejected"})
        db.update_by_id(
            "books",
            target["book_id"],
            {"status": "available", "current_borrower_email": "", "due_date": ""},
        )
        return {"message": "تم رفض الطلب وإعادة الكتاب متاحًا."}


@app.post("/borrowings/{borrowing_id}/return")
def return_book(borrowing_id: str, current_user: dict = Depends(get_current_user)):
    borrowings = db.get_all("borrowings", force_refresh=True)
    target = next((b for b in borrowings if str(b["id"]) == str(borrowing_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="سجل الاستعارة غير موجود.")
    if target.get("status") != "approved":
        raise HTTPException(status_code=400, detail="هذا الكتاب ليس في حالة استعارة نشطة.")

    me = str(current_user["email"]).lower()
    allowed = (
        current_user.get("role") == "admin"
        or str(target.get("borrower_email", "")).lower() == me
        or str(target.get("owner_email", "")).lower() == me
    )
    if not allowed:
        raise HTTPException(status_code=403, detail="ليس لديك صلاحية تسجيل إرجاع هذا الكتاب.")

    today = date.today()
    due = date.fromisoformat(target["due_date"]) if target.get("due_date") else today
    is_late = today > due
    points_delta = -10 if is_late else 10

    db.update_by_id(
        "borrowings",
        borrowing_id,
        {"status": "returned", "returned_at": datetime.now(timezone.utc).isoformat()},
    )
    db.update_by_id(
        "books",
        target["book_id"],
        {"status": "available", "current_borrower_email": "", "due_date": ""},
    )

    # تحديث نقاط المستعير
    borrower = _find_user_by_email(target["borrower_email"])
    new_points = 0
    if borrower:
        new_points = int(borrower.get("points") or 0) + points_delta
        db.update_by_id("users", borrower["id"], {"points": new_points})

    # تسجيل الكتاب في سجل القراءة بتصنيفه لحساب لوحة الشرف وتحدي الشهر
    db.append(
        "reading_log",
        {
            "id": str(uuid.uuid4())[:8],
            "user_email": target["borrower_email"],
            "user_name": target["borrower_name"],
            "book_id": target["book_id"],
            "book_title": target["book_title"],
            "category": target["book_category"],
            "finished_at": today.isoformat(),
        },
    )

    return {
        "message": "تم إرجاع الكتاب بنجاح.",
        "is_late": is_late,
        "points_delta": points_delta,
        "new_points": new_points,
    }


# ======================== Leaderboard & Challenge ========================

@app.get("/leaderboard")
def get_leaderboard():
    current_month = date.today().strftime("%Y-%m")
    users = db.get_all("users")
    logs = db.get_all("reading_log")

    monthly_stats = {}
    for log in logs:
        finished = str(log.get("finished_at", ""))
        if not finished.startswith(current_month):
            continue
        email = str(log.get("user_email", "")).lower()
        stat = monthly_stats.setdefault(email, {"books_this_month": 0, "history_books": 0})
        stat["books_this_month"] += 1
        cat = str(log.get("category", "")).strip()
        if cat in ("تاريخي", "تاريخ"):
            stat["history_books"] += 1

    board = []
    for u in users:
        email = str(u.get("email", "")).strip().lower()
        # تجاهل أي صف عناوين مكرر أو صف فارغ
        if not email or email == "email" or str(u.get("points", "")).strip().lower() == "points":
            continue
        try:
            pts = int(u.get("points") or 0)
        except (ValueError, TypeError):
            pts = 0

        st = monthly_stats.get(email, {"books_this_month": 0, "history_books": 0})
        challenge_completed = st["history_books"] >= 3
        board.append(
            {
                "id": u["id"],
                "name": u["name"],
                "points": pts,
                "books_this_month": st["books_this_month"],
                "history_books_this_month": st["history_books"],
                "challenge_target": 3,
                "challenge_completed": challenge_completed,
                "badge": "مؤرخ الشهر 🏅" if challenge_completed else ("نديم الكتب" if st["books_this_month"] >= 5 else "قارئ نشط"),
            }
        )

    board.sort(key=lambda x: (x["books_this_month"], x["points"]), reverse=True)
    return {"month": current_month, "challenge": "قراءة ٣ كتب تاريخ", "leaderboard": board}


# ======================== Reviews & Wishlist ========================

@app.get("/books/{book_id}/reviews")
def get_reviews(book_id: str):
    return [r for r in db.get_all("reviews") if str(r.get("book_id")) == str(book_id)]


@app.post("/books/{book_id}/reviews", status_code=201)
def add_review(book_id: str, payload: ReviewIn, current_user: dict = Depends(get_current_user)):
    _find_book(book_id)
    review = {
        "id": str(uuid.uuid4())[:8],
        "book_id": book_id,
        "user_email": current_user["email"],
        "user_name": current_user["name"],
        "rating": payload.rating,
        "comment": payload.comment.strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    db.append("reviews", review)
    return review


@app.get("/wishlist")
def get_wishlist():
    return db.get_all("wishlist")


@app.post("/wishlist", status_code=201)
def add_wishlist(payload: WishlistIn, current_user: dict = Depends(get_current_user)):
    item = {
        "id": str(uuid.uuid4())[:8],
        "title": payload.title.strip(),
        "author": (payload.author or "").strip(),
        "category": (payload.category or "أخرى").strip(),
        "requested_by_email": current_user["email"],
        "requested_by_name": current_user["name"],
        "status": "open",
        "fulfilled_by": "",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    db.append("wishlist", item)
    return item


@app.patch("/wishlist/{item_id}/fulfill")
def fulfill_wishlist(item_id: str, current_user: dict = Depends(get_current_user)):
    updated = db.update_by_id(
        "wishlist",
        item_id,
        {"status": "fulfilled", "fulfilled_by": current_user["name"]},
    )
    if not updated:
        raise HTTPException(status_code=404, detail="العنصر غير موجود في قائمة الأمنيات.")
    return {"message": "تم تسجيل استعدادك لتوفير الكتاب، جزاك الله خيرًا!"}


# ======================== Daily Email Cron ========================

@app.post("/cron/send-reminders")
def run_daily_reminders(x_cron_secret: Optional[str] = Header(default=None)):
    expected = os.getenv("CRON_SECRET")
    if not expected or x_cron_secret != expected:
        raise HTTPException(status_code=403, detail="Unauthorized cron trigger.")

    borrowings = db.get_all("borrowings", force_refresh=True)
    today = date.today()
    sent: List[dict] = []
    errors: List[dict] = []

    for b in borrowings:
        if b.get("status") != "approved" or not b.get("due_date"):
            continue
        due = date.fromisoformat(b["due_date"])
        days_left = (due - today).days
        # يرسل التذكير إذا كان الموعد خلال يومين أو متأخرًا
        if days_left <= 2:
            try:
                send_reminder_email(
                    to_email=b["borrower_email"],
                    user_name=b["borrower_name"],
                    book_title=b["book_title"],
                    due_date=b["due_date"],
                    days_left=days_left,
                )
                sent.append({"email": b["borrower_email"], "book": b["book_title"], "days_left": days_left})
            except Exception as exc:
                errors.append({"email": b["borrower_email"], "error": str(exc)})

    return {"checked_date": today.isoformat(), "sent_count": len(sent), "sent": sent, "errors": errors}