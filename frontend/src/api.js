const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export function getToken() {
  return localStorage.getItem("mj_token");
}

export function setToken(token) {
  if (token) localStorage.setItem("mj_token", token);
  else localStorage.removeItem("mj_token");
}

async function request(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "حدث خطأ في الاتصال بالخادم.");
  }
  return data;
}

export const api = {
  register: (body) =>
    request("/auth/register", { method: "POST", body: JSON.stringify(body) }),
  login: (body) =>
    request("/auth/login", { method: "POST", body: JSON.stringify(body) }),
  me: () => request("/auth/me"),

  getBooks: (params = "") => request(`/books${params ? `?${params}` : ""}`),
  addBook: (body) =>
    request("/books", { method: "POST", body: JSON.stringify(body) }),
  updateBook: (id, body) =>
    request(`/books/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteBook: (id) => request(`/books/${id}`, { method: "DELETE" }),
  lookupIsbn: (isbn) => request(`/isbn/${encodeURIComponent(isbn)}`),

  getBorrowings: () => request("/borrowings"),
  requestBorrow: (book_id, days) =>
    request("/borrowings", {
      method: "POST",
      body: JSON.stringify({ book_id, days }),
    }),
  decideBorrow: (id, approve) =>
    request(`/borrowings/${id}/decision?approve=${approve}`, {
      method: "POST",
    }),
  returnBook: (id) => request(`/borrowings/${id}/return`, { method: "POST" }),

  getLeaderboard: () => request("/leaderboard"),
  getReviews: (bookId) => request(`/books/${bookId}/reviews`),
  addReview: (bookId, rating, comment) =>
    request(`/books/${bookId}/reviews`, {
      method: "POST",
      body: JSON.stringify({ rating, comment }),
    }),

  getWishlist: () => request("/wishlist"),
  addWishlist: (body) =>
    request("/wishlist", { method: "POST", body: JSON.stringify(body) }),
  fulfillWishlist: (id) =>
    request(`/wishlist/${id}/fulfill`, { method: "PATCH" }),
};
