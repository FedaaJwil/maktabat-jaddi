import json
import os
import time
from typing import Any, Dict, List, Optional

import gspread
from google.oauth2.service_account import Credentials

SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
]

CACHE_TTL_SECONDS = 10

SCHEMAS: Dict[str, List[str]] = {
    "users": [
        "id", "name", "email", "password_hash", "role",
        "library_name", "points", "created_at"
    ],
    "books": [
        "id", "title", "author", "category", "edition", "isbn", "cover_url",
        "library_name", "owner_email", "is_series", "series_name",
        "available_parts", "status", "current_borrower_email", "due_date"
    ],
    "borrowings": [
        "id", "book_id", "book_title", "book_category", "library_name",
        "owner_email", "borrower_email", "borrower_name", "status",
        "days", "requested_at", "approved_at", "due_date", "returned_at"
    ],
    "reading_log": [
        "id", "user_email", "user_name", "book_id",
        "book_title", "category", "finished_at"
    ],
    "reviews": [
        "id", "book_id", "user_email", "user_name",
        "rating", "comment", "created_at"
    ],
    "wishlist": [
        "id", "title", "author", "category", "requested_by_email",
        "requested_by_name", "status", "fulfilled_by", "created_at"
    ],
}


class SheetsDB:
    def __init__(self) -> None:
        self._spreadsheet: Optional[gspread.Spreadsheet] = None
        self._cache: Dict[str, tuple[float, List[Dict[str, Any]]]] = {}

    def _connect(self) -> gspread.Spreadsheet:
        if self._spreadsheet is None:
            creds_raw = os.getenv("GOOGLE_CREDENTIALS_JSON")
            sheet_id = os.getenv("GOOGLE_SHEET_ID")
            if not creds_raw or not sheet_id:
                raise RuntimeError("Missing GOOGLE_CREDENTIALS_JSON or GOOGLE_SHEET_ID")

            creds_info = json.loads(creds_raw)
            creds = Credentials.from_service_account_info(creds_info, scopes=SCOPES)
            client = gspread.authorize(creds)
            self._spreadsheet = client.open_by_key(sheet_id)
        return self._spreadsheet

    def _get_worksheet(self, tab_name: str) -> gspread.Worksheet:
        ss = self._connect()
        try:
            ws = ss.worksheet(tab_name)
        except gspread.WorksheetNotFound:
            headers = SCHEMAS[tab_name]
            ws = ss.add_worksheet(title=tab_name, rows=1000, cols=len(headers))
            ws.append_row(headers)
        return ws

    def ensure_all_tabs(self) -> None:
        for tab_name, headers in SCHEMAS.items():
            ws = self._get_worksheet(tab_name)
            first_row = ws.row_values(1)
            if not first_row:
                ws.append_row(headers)

    def invalidate(self, tab_name: str) -> None:
        self._cache.pop(tab_name, None)

    def get_all(self, tab_name: str, force_refresh: bool = False) -> List[Dict[str, Any]]:
        now = time.time()
        if not force_refresh and tab_name in self._cache:
            ts, data = self._cache[tab_name]
            if now - ts < CACHE_TTL_SECONDS:
                return [dict(row) for row in data]

        ws = self._get_worksheet(tab_name)
        records = ws.get_all_records()
        self._cache[tab_name] = (now, records)
        return [dict(row) for row in records]

    def append(self, tab_name: str, row_dict: Dict[str, Any]) -> Dict[str, Any]:
        ws = self._get_worksheet(tab_name)
        headers = SCHEMAS[tab_name]
        values = [str(row_dict.get(col, "")) for col in headers]
        ws.append_row(values, value_input_option="USER_ENTERED")
        self.invalidate(tab_name)
        return row_dict

    def update_by_id(self, tab_name: str, record_id: str, updates: Dict[str, Any]) -> bool:
        ws = self._get_worksheet(tab_name)
        headers = SCHEMAS[tab_name]
        all_values = ws.get_all_values()
        if len(all_values) < 2:
            return False

        id_col_idx = headers.index("id")
        for row_idx in range(1, len(all_values)):
            row = all_values[row_idx]
            if len(row) > id_col_idx and str(row[id_col_idx]) == str(record_id):
                # تجهيز الصف المحدّث بالكامل لتقليل عدد طلبات API لطلب واحد فقط
                padded = row + [""] * (len(headers) - len(row))
                for key, val in updates.items():
                    if key in headers:
                        padded[headers.index(key)] = str(val)
                row_num = row_idx + 1
                end_col_letter = gspread.utils.rowcol_to_a1(1, len(headers)).rstrip("1")
                ws.update(f"A{row_num}:{end_col_letter}{row_num}", [padded])
                self.invalidate(tab_name)
                return True
        return False

    def delete_by_id(self, tab_name: str, record_id: str) -> bool:
        ws = self._get_worksheet(tab_name)
        headers = SCHEMAS[tab_name]
        all_values = ws.get_all_values()
        id_col_idx = headers.index("id")
        for row_idx in range(1, len(all_values)):
            row = all_values[row_idx]
            if len(row) > id_col_idx and str(row[id_col_idx]) == str(record_id):
                ws.delete_rows(row_idx + 1)
                self.invalidate(tab_name)
                return True
        return False


db = SheetsDB()