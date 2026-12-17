function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatVnd(amount) {
  const num = Number(amount || 0);
  return num.toLocaleString("vi-VN") + "đ";
}

function formatDateVi(iso) {
  try {
    const d = iso ? new Date(iso) : new Date();
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(d);
  } catch {
    return String(iso || "");
  }
}

function wrapEmailLayout({ title, preheader, badgeText, badgeBg, badgeColor, bodyHtml, env }) {
  const siteUrl = (env.SITE_URL || "https://dangky.nhahanngu.io.vn").replace(/\/$/, "");
  const websiteUrl = env.WEBSITE_URL || "https://www.nhahanngu.io.vn";
  const hotline = env.HOTLINE || "0924 910 210";
  const logoUrl = `${siteUrl}/assets/logo-nhahanngu-color.png`;

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F1E7;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C1917;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6F1E7;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E7DBC8;box-shadow:0 8px 28px rgba(102,21,21,0.08);">
          <tr>
            <td style="height:6px;background:linear-gradient(90deg,#8F1616 0%,#C8963E 50%,#8F1616 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td align="center" style="padding:26px 28px 18px 28px;background-color:#FCF9F3;border-bottom:1px solid #EFE4D2;">
              <img src="${logoUrl}" alt="Nhà Hán Ngữ" width="180" style="display:block;max-width:180px;height:auto;margin:0 auto 12px auto;border:0;">
              <span style="display:inline-block;padding:6px 14px;border-radius:999px;background-color:${badgeBg};color:${badgeColor};font-size:12px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">
                ${escapeHtml(badgeText)}
              </span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 30px 24px 30px;font-size:15px;line-height:1.68;color:#292524;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:20px 30px 26px 30px;background-color:#FCF9F3;border-top:1px solid #EFE4D2;text-align:center;font-size:13px;line-height:1.6;color:#57534E;">
              <p style="margin:0 0 6px 0;font-weight:700;color:#8F1616;font-size:14px;">NHÀ HÁN NGỮ — KẾT NỐI TRI THỨC • MỞ LỐI TƯƠNG LAI</p>
              <p style="margin:0 0 6px 0;">
                Website: <a href="${escapeHtml(websiteUrl)}" style="color:#8F1616;text-decoration:none;font-weight:600;">www.nhahanngu.io.vn</a>
                &nbsp;|&nbsp;
                Hotline / Zalo hỗ trợ: <strong style="color:#1C1917;">${escapeHtml(hotline)}</strong>
              </p>
              <p style="margin:8px 0 0 0;font-size:12px;color:#78716C;">
                Đây là email xác nhận tự động từ hệ thống đăng ký lớp học. Vui lòng không trả lời trực tiếp thư này.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildReceivedEmail(order, env) {
  const siteUrl = (env.SITE_URL || "https://dangky.nhahanngu.io.vn").replace(/\/$/, "");
  const courseName = env.COURSE_NAME || "Lớp học HSK 1 – Tiếng Trung từ con số 0";
  const courseStart = env.COURSE_START || "Tháng 01/2027";
  const teacher = env.COURSE_TEACHER || "Cô Đào Thị Tố Quyên";
  const sessions = env.COURSE_SESSIONS || "20 buổi";
  const feeText = formatVnd(order.fee_amount || env.COURSE_FEE || 100000);

  const subject = `[Nhà Hán Ngữ] Tiếp nhận đăng ký HSK 1 – Mã đơn ${order.order_code}`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Chào <strong>${escapeHtml(order.full_name)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      Nhà Hán Ngữ đã tiếp nhận hồ sơ đăng ký <strong>${escapeHtml(courseName)}</strong> cùng ảnh biên lai chuyển khoản của bạn. Hiện đơn đang ở trạng thái <strong style="color:#B45309;">Chờ đối soát giao dịch</strong>.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FAF6EF;border:1px solid #E7DBC8;border-radius:12px;margin:0 0 18px 0;">
      <tr>
        <td style="padding:16px 18px;font-size:14px;line-height:1.7;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td style="color:#78716C;padding:3px 0;width:44%;">Mã đơn đăng ký:</td><td style="font-weight:700;color:#8F1616;padding:3px 0;">${escapeHtml(order.order_code)}</td></tr>
            <tr><td style="color:#78716C;padding:3px 0;">Khóa học:</td><td style="font-weight:600;color:#1C1917;padding:3px 0;">${escapeHtml(courseName)}</td></tr>
            <tr><td style="color:#78716C;padding:3px 0;">Giảng viên:</td><td style="color:#1C1917;padding:3px 0;">${escapeHtml(teacher)}</td></tr>
            <tr><td style="color:#78716C;padding:3px 0;">Lộ trình &amp; Khai giảng:</td><td style="color:#1C1917;padding:3px 0;">${escapeHtml(sessions)} • Google Meet trực tiếp • Dự kiến ${escapeHtml(courseStart)}</td></tr>
            <tr><td style="color:#78716C;padding:3px 0;">Học phí đã chuyển:</td><td style="font-weight:700;color:#1C1917;padding:3px 0;">${escapeHtml(feeText)}</td></tr>
            <tr><td style="color:#78716C;padding:3px 0;">Nội dung chuyển khoản:</td><td style="font-family:Consolas,monospace;font-weight:600;color:#1C1917;padding:3px 0;">${escapeHtml(order.transfer_content)}</td></tr>
            <tr><td style="color:#78716C;padding:3px 0;">Thời gian ghi nhận:</td><td style="color:#1C1917;padding:3px 0;">${escapeHtml(formatDateVi(order.created_at))}</td></tr>
          </table>
        </td>
      </tr>
    </table>
    <div style="background-color:#FFFBEB;border-left:4px solid #C8963E;padding:12px 16px;border-radius:0 10px 10px 0;margin:0 0 20px 0;font-size:14px;color:#44403C;">
      <strong>Lưu ý quan trọng:</strong> Sau khi bộ phận phụ trách kiểm tra và bấm <strong>Duyệt giao dịch</strong>, bạn sẽ nhận thêm một email xác nhận hoàn tất có kèm <strong>liên kết tham gia nhóm Zalo lớp HSK 1</strong>.
    </div>
    <p style="margin:0;text-align:center;">
      <a href="${siteUrl}/tra-cuu" style="display:inline-block;padding:12px 24px;background-color:#8F1616;color:#FFFFFF;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">
        Tra cứu trạng thái đơn
      </a>
    </p>
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: subject,
      preheader: `Đã tiếp nhận đơn ${order.order_code} – Đang chờ đối soát giao dịch 100.000đ.`,
      badgeText: "Đã tiếp nhận • Chờ duyệt",
      badgeBg: "#FEF3C7",
      badgeColor: "#92400E",
      bodyHtml,
      env
    })
  };
}

export function buildApprovedEmail(order, env) {
  const courseName = env.COURSE_NAME || "Lớp học HSK 1 – Tiếng Trung từ con số 0";
  const courseStart = env.COURSE_START || "Tháng 01/2027";
  const teacher = env.COURSE_TEACHER || "Cô Đào Thị Tố Quyên";
  const sessions = env.COURSE_SESSIONS || "20 buổi";
  const zaloUrl = env.ZALO_GROUP_URL || "https://zalo.me/g/3gxyvcfsmwpwyv8c21vb";
  const feeText = formatVnd(order.fee_amount || env.COURSE_FEE || 100000);

  const subject = `[Nhà Hán Ngữ] Xác nhận duyệt đơn & Mời vào nhóm Zalo lớp HSK 1 – ${order.order_code}`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Chúc mừng <strong>${escapeHtml(order.full_name)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      Giao dịch học phí <strong>${escapeHtml(feeText)}</strong> cho đơn đăng ký <strong>${escapeHtml(order.order_code)}</strong> đã được <strong>Nhà Hán Ngữ xác nhận thành công</strong>. Bạn đã chính thức giữ suất tham gia <strong>${escapeHtml(courseName)}</strong> cùng <strong>${escapeHtml(teacher)}</strong> (lộ trình ${escapeHtml(sessions)} trực tuyến tương tác trực tiếp qua Google Meet, khai giảng dự kiến ${escapeHtml(courseStart)}).
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;margin:0 0 20px 0;">
      <tr>
        <td style="padding:20px;text-align:center;">
          <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#166534;text-transform:uppercase;letter-spacing:0.4px;">
            Bước tiếp theo: Tham gia nhóm Zalo lớp học
          </p>
          <p style="margin:0 0 16px 0;font-size:14px;color:#374151;">
            Lịch học chi tiết, tài liệu chuẩn bị và liên kết phòng học trực tuyến sẽ được thông báo trực tiếp trong nhóm lớp.
          </p>
          <a href="${escapeHtml(zaloUrl)}" style="display:inline-block;padding:13px 28px;background-color:#8F1616;color:#FFFFFF;text-decoration:none;border-radius:10px;font-weight:700;font-size:15px;">
            Tham gia nhóm Zalo lớp HSK 1
          </a>
          <p style="margin:14px 0 0 0;font-size:12px;color:#4B5563;word-break:break-all;">
            Hoặc mở liên kết: <a href="${escapeHtml(zaloUrl)}" style="color:#8F1616;font-weight:600;">${escapeHtml(zaloUrl)}</a>
          </p>
        </td>
      </tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FAF6EF;border:1px solid #E7DBC8;border-radius:12px;margin:0 0 16px 0;">
      <tr>
        <td style="padding:14px 18px;font-size:14px;line-height:1.7;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td style="color:#78716C;padding:2px 0;width:44%;">Mã đơn xác nhận:</td><td style="font-weight:700;color:#8F1616;padding:2px 0;">${escapeHtml(order.order_code)}</td></tr>
            <tr><td style="color:#78716C;padding:2px 0;">Số Zalo đăng ký:</td><td style="color:#1C1917;padding:2px 0;">${escapeHtml(order.phone_zalo)}</td></tr>
            <tr><td style="color:#78716C;padding:2px 0;">Nội dung giao dịch:</td><td style="font-family:Consolas,monospace;color:#1C1917;padding:2px 0;">${escapeHtml(order.transfer_content)}</td></tr>
            <tr><td style="color:#78716C;padding:2px 0;">Trạng thái:</td><td style="font-weight:700;color:#166534;padding:2px 0;">Đã duyệt & Xác nhận giữ suất</td></tr>
          </table>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#57534E;">
      Vui lòng dùng đúng số Zalo <strong>${escapeHtml(order.phone_zalo)}</strong> khi gửi yêu cầu tham gia nhóm và không chia sẻ liên kết nhóm ra bên ngoài.
    </p>
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: subject,
      preheader: `Đơn ${order.order_code} đã được duyệt! Nhấn để vào nhóm Zalo lớp HSK 1 – Nhà Hán Ngữ.`,
      badgeText: "Đã duyệt • Xác nhận giữ suất",
      badgeBg: "#DCFCE7",
      badgeColor: "#166534",
      bodyHtml,
      env
    })
  };
}

export function buildRejectedEmail(order, env) {
  const siteUrl = (env.SITE_URL || "https://dangky.nhahanngu.io.vn").replace(/\/$/, "");
  const hotline = env.HOTLINE || "0924 910 210";
  const reason = order.reject_reason || "Chưa đối soát được giao dịch chuyển khoản tương ứng.";

  const subject = `[Nhà Hán Ngữ] Cần kiểm tra lại đơn đăng ký HSK 1 – ${order.order_code}`;
  const bodyHtml = `
    <p style="margin:0 0 14px 0;">Chào <strong>${escapeHtml(order.full_name)}</strong>,</p>
    <p style="margin:0 0 16px 0;">
      Nhà Hán Ngữ đã kiểm tra đơn đăng ký <strong>${escapeHtml(order.order_code)}</strong> nhưng hiện chưa thể duyệt do lý do sau:
    </p>
    <div style="background-color:#FEF2F2;border-left:4px solid #B91C1C;padding:14px 16px;border-radius:0 10px 10px 0;margin:0 0 18px 0;font-size:14px;color:#7F1D1D;">
      <strong>Lý do cụ thể:</strong> ${escapeHtml(reason)}
    </div>
    <p style="margin:0 0 18px 0;">
      Nếu bạn đã chuyển khoản thành công nhưng ảnh biên lai bị mờ hoặc sai nội dung, vui lòng nhắn trực tiếp qua Hotline/Zalo hỗ trợ <strong>${escapeHtml(hotline)}</strong> kèm mã đơn <strong>${escapeHtml(order.order_code)}</strong> để được kiểm tra và hỗ trợ ngay.
    </p>
    <p style="margin:0;text-align:center;">
      <a href="${siteUrl}/" style="display:inline-block;padding:12px 24px;background-color:#8F1616;color:#FFFFFF;text-decoration:none;border-radius:10px;font-weight:700;font-size:14px;">
        Quay lại trang đăng ký
      </a>
    </p>
  `;

  return {
    subject,
    html: wrapEmailLayout({
      title: subject,
      preheader: `Đơn ${order.order_code} cần kiểm tra lại thông tin giao dịch.`,
      badgeText: "Chưa thể duyệt • Cần đối soát lại",
      badgeBg: "#FEE2E2",
      badgeColor: "#991B1B",
      bodyHtml,
      env
    })
  };
}

export async function sendBrandedEmail({ to, subject, html, env }) {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey || !String(apiKey).trim()) {
    return {
      ok: false,
      status: "skipped_no_key",
      detail: "Chưa cấu hình RESEND_API_KEY trong Cloudflare Secrets"
    };
  }

  const from = env.MAIL_FROM || "Nhà Hán Ngữ <noreply@nhahanngu.io.vn>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        status: "failed",
        detail: data?.message || `HTTP ${res.status}`
      };
    }
    return {
      ok: true,
      status: "sent",
      id: data?.id || ""
    };
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      detail: err?.message || "Lỗi kết nối dịch vụ gửi email"
    };
  }
}
