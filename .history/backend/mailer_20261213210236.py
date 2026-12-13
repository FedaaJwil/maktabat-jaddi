import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText


def send_reminder_email(
    to_email: str,
    user_name: str,
    book_title: str,
    due_date: str,
    days_left: int,
) -> None:
    gmail_user = os.getenv("GMAIL_ADDRESS")
    gmail_pass = os.getenv("GMAIL_APP_PASSWORD")
    if not gmail_user or not gmail_pass:
        raise RuntimeError("Missing GMAIL_ADDRESS or GMAIL_APP_PASSWORD")

    is_overdue = days_left < 0
    if is_overdue:
        subject = f"تنبيه تأخر إرجاع كتاب: {book_title} — مكتبة جدي"
        status_line = (
            f"نذكّرك بلطف أن موعد إرجاع كتاب <b>«{book_title}»</b> قد فات منذ "
            f"<b>{abs(days_left)} يوم</b> (كان الموعد: {due_date}). يرجى إرجاعه قريبًا لتفادي خصم النقاط."
        )
    elif days_left == 0:
        subject = f"اليوم موعد إرجاع كتاب: {book_title} — مكتبة جدي"
        status_line = (
            f"اليوم ({due_date}) هو الموعد المحدد لإرجاع كتاب <b>«{book_title}»</b>. "
            "نتمنى أن تكون قد استمتعت بقراءته!"
        )
    else:
        subject = f"تذكير بموعد إرجاع كتاب: {book_title} — مكتبة جدي"
        status_line = (
            f"يتبقى <b>{days_left} يوم</b> فقط على موعد إرجاع كتاب <b>«{book_title}»</b> "
            f"(الموعد: {due_date}). إرجاع الكتاب في موعده يمنحك +10 نقاط في لوحة الشرف!"
        )

    html_body = f"""
    <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background:#FBF7F0; padding:24px; color:#23201D;">
      <div style="max-width:520px; margin:auto; background:#FFFFFF; border:1px solid #E5D9C5; border-radius:12px; padding:24px;">
        <h2 style="color:#1E4638; margin-top:0;">مكتبة جدي — الفكرة لا تموت</h2>
        <p>مرحبًا <b>{user_name}</b>،</p>
        <p style="line-height:1.8;">{status_line}</p>
        <hr style="border:none; border-top:1px solid #EFE6D8; margin:20px 0;" />
        <p style="font-size:13px; color:#6E6254; font-style:italic;">
          «القراءة وحدها هي التي تُعطي الإنسان الواحد أكثر من حياة واحدة» — عباس محمود العقاد
        </p>
      </div>
    </div>
    """

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"مكتبة جدي <{gmail_user}>"
    msg["To"] = to_email
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
        server.login(gmail_user, gmail_pass)
        server.sendmail(gmail_user, [to_email], msg.as_string())