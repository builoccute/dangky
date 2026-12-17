import {
  clearSessionCookie,
  createSessionCookie,
  getAuthenticatedAdmin,
  isAuthConfigured,
  verifyAdminCredentials
} from "./auth.js";
import {
  buildApprovedEmail,
  buildReceivedEmail,
  buildRejectedEmail,
  sendBrandedEmail
} from "./emails.js";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

let schemaReady = false;

async function ensureSchema(env) {
  if (schemaReady || !env?.DB) return;

  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      birth_year INTEGER NOT NULL,
      school_or_work TEXT NOT NULL,
      email TEXT NOT NULL,
      phone_zalo TEXT NOT NULL,
      province TEXT NOT NULL,
      learner_group TEXT NOT NULL,
      current_level TEXT NOT NULL,
      learning_goal TEXT NOT NULL,
      referral_source TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      transfer_content TEXT NOT NULL,
      fee_amount INTEGER NOT NULL DEFAULT 100000,
      receipt_key TEXT NOT NULL,
      receipt_mime TEXT NOT NULL,
      receipt_size INTEGER NOT NULL DEFAULT 0,
      signature_key TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reject_reason TEXT NOT NULL DEFAULT '',
      admin_note TEXT NOT NULL DEFAULT '',
      approved_by TEXT NOT NULL DEFAULT '',
      approved_at TEXT NOT NULL DEFAULT '',
      rejected_at TEXT NOT NULL DEFAULT '',
      email_received_status TEXT NOT NULL DEFAULT 'pending',
      email_decision_status TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ).run();

  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      order_code TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`
  ).run();

  const colInfo = await env.DB.prepare("PRAGMA table_info(registrations)").all();
  const existingCols = new Set((colInfo?.results || []).map((c) => c.name));
  const requiredCols = [
    ["signature_key", "TEXT NOT NULL DEFAULT ''"],
    ["receipt_mime", "TEXT NOT NULL DEFAULT 'image/jpeg'"],
    ["receipt_size", "INTEGER NOT NULL DEFAULT 0"],
    ["reject_reason", "TEXT NOT NULL DEFAULT ''"],
    ["admin_note", "TEXT NOT NULL DEFAULT ''"],
    ["approved_by", "TEXT NOT NULL DEFAULT ''"],
    ["approved_at", "TEXT NOT NULL DEFAULT ''"],
    ["rejected_at", "TEXT NOT NULL DEFAULT ''"],
    ["email_received_status", "TEXT NOT NULL DEFAULT 'pending'"],
    ["email_decision_status", "TEXT NOT NULL DEFAULT ''"]
  ];

  for (const [colName, colDef] of requiredCols) {
    if (!existingCols.has(colName)) {
      await env.DB.prepare(`ALTER TABLE registrations ADD COLUMN ${colName} ${colDef}`).run();
    }
  }

  schemaReady = true;
}

function isUploadedFile(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof value.arrayBuffer === "function" &&
      Number(value.size || 0) > 0
  );
}

function normalizeImageMime(file) {
  const raw = String(file?.type || "").toLowerCase().trim();
  if (raw === "image/jpg") return "image/jpeg";
  if (ALLOWED_IMAGE_MIMES.has(raw)) return raw;
  const name = String(file?.name || "").toLowerCase();
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  return raw;
}
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

function stripDiacritics(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function normalizePhone(phone) {
  return String(phone || "").replace(/[^0-9]/g, "");
}

function buildTransferContent(fullName, phone) {
  const cleanName = stripDiacritics(fullName) || "HOC VIEN";
  const cleanPhone = normalizePhone(phone) || "SDT";
  return `${cleanName}_${cleanPhone}_NHN`;
}

function generateOrderCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[bytes[i] % chars.length];
  return `NHN-HSK1-${suffix}`;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim());
}

function csvCell(value) {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function logAudit(env, actor, action, orderCode = "", detail = "") {
  try {
    await env.DB.prepare(
      `INSERT INTO admin_audit_logs (actor, action, order_code, detail, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(actor, action, orderCode, detail, new Date().toISOString())
      .run();
  } catch {
    // Không chặn luồng chính nếu bảng audit chưa khởi tạo
  }
}

async function handleRegister(request, env) {
  if (!env?.DB) {
    return jsonResponse(
      { ok: false, error: "Hệ thống chưa gắn kết cơ sở dữ liệu D1 (binding DB). Vui lòng kiểm tra cấu hình Cloudflare Worker." },
      503
    );
  }
  if (!env?.RECEIPTS_BUCKET) {
    return jsonResponse(
      { ok: false, error: "Hệ thống chưa gắn kết kho lưu trữ ảnh R2 (binding RECEIPTS_BUCKET). Vui lòng kiểm tra cấu hình Cloudflare Worker." },
      503
    );
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse({ ok: false, error: "Dữ liệu biểu mẫu không hợp lệ." }, 400);
  }

  const full_name = String(form.get("full_name") || "").trim();
  const birth_year = Number(form.get("birth_year") || 0);
  const school_or_work = String(form.get("school_or_work") || "").trim();
  const email = String(form.get("email") || "").trim().toLowerCase();
  const phone_zalo = normalizePhone(form.get("phone_zalo") || "");
  const province = String(form.get("province") || "").trim();
  const learner_group = String(form.get("learner_group") || "").trim();
  const current_level = String(form.get("current_level") || "").trim();
  const learning_goal = String(form.get("learning_goal") || "").trim();
  const referral_source = String(form.get("referral_source") || "").trim();
  const notes = String(form.get("notes") || "").trim().slice(0, 1000);
  const agreed = String(form.get("agreed") || "") === "true";
  const receipt = form.get("receipt");
  const signature = form.get("signature");

  if (!full_name || full_name.length < 2) {
    return jsonResponse({ ok: false, error: "Vui lòng nhập đầy đủ Họ và tên." }, 400);
  }
  if (!Number.isInteger(birth_year) || birth_year < 1940 || birth_year > 2022) {
    return jsonResponse({ ok: false, error: "Năm sinh không hợp lệ (1940–2022)." }, 400);
  }
  if (!school_or_work) {
    return jsonResponse({ ok: false, error: "Vui lòng nhập Trường học hoặc Nơi làm việc." }, 400);
  }
  if (!isValidEmail(email)) {
    return jsonResponse({ ok: false, error: "Địa chỉ Email không hợp lệ." }, 400);
  }
  if (phone_zalo.length < 9 || phone_zalo.length > 12) {
    return jsonResponse({ ok: false, error: "Số điện thoại (Zalo) phải gồm 9–12 chữ số." }, 400);
  }
  if (!province || !learner_group || !current_level || !learning_goal || !referral_source) {
    return jsonResponse({ ok: false, error: "Vui lòng điền đầy đủ các mục bắt buộc." }, 400);
  }
  if (!agreed) {
    return jsonResponse({ ok: false, error: "Bạn cần xác nhận đã hoàn tất chuyển khoản trước khi gửi." }, 400);
  }
  if (!isUploadedFile(receipt)) {
    return jsonResponse({ ok: false, error: "Vui lòng tải lên ảnh biên lai chuyển khoản." }, 400);
  }
  const receiptMime = normalizeImageMime(receipt);
  if (!ALLOWED_IMAGE_MIMES.has(receiptMime)) {
    return jsonResponse({ ok: false, error: "Ảnh biên lai chỉ hỗ trợ định dạng JPG, PNG hoặc WEBP." }, 400);
  }
  if (receipt.size > MAX_RECEIPT_BYTES) {
    return jsonResponse({ ok: false, error: "Ảnh biên lai vượt quá giới hạn 5 MB." }, 400);
  }

  try {
    await ensureSchema(env);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: `Lỗi khởi tạo cơ sở dữ liệu D1: ${err?.message || "Không xác định"}` },
      500
    );
  }

  let order_code = generateOrderCode();
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await env.DB.prepare("SELECT 1 FROM registrations WHERE order_code = ?")
        .bind(order_code)
        .first();
      if (!exists) break;
      order_code = generateOrderCode();
    }
  } catch (err) {
    return jsonResponse(
      { ok: false, error: `Không thể truy vấn cơ sở dữ liệu D1: ${err?.message || "Không xác định"}` },
      500
    );
  }

  const ext = receiptMime === "image/png" ? "png" : receiptMime === "image/webp" ? "webp" : "jpg";
  const receipt_key = `receipts/${order_code}-${Date.now()}.${ext}`;
  let signature_key = "";

  try {
    if (isUploadedFile(signature) && signature.size <= 1024 * 1024 && normalizeImageMime(signature) === "image/png") {
      signature_key = `signatures/${order_code}-${Date.now()}.png`;
      const sigBuf = await signature.arrayBuffer();
      await env.RECEIPTS_BUCKET.put(signature_key, sigBuf, {
        httpMetadata: { contentType: "image/png" },
        customMetadata: { order_code, type: "signature" }
      });
    }

    const receiptBuffer = await receipt.arrayBuffer();
    await env.RECEIPTS_BUCKET.put(receipt_key, receiptBuffer, {
      httpMetadata: { contentType: receiptMime },
      customMetadata: { order_code, email }
    });
  } catch (err) {
    return jsonResponse(
      { ok: false, error: `Không thể lưu ảnh biên lai/chữ ký lên kho R2: ${err?.message || "Không xác định"}` },
      500
    );
  }

  const fee_amount = Number(env.COURSE_FEE || 100000);
  const transfer_content = buildTransferContent(full_name, phone_zalo);
  const now = new Date().toISOString();

  try {
    await env.DB.prepare(
      `INSERT INTO registrations (
        order_code, full_name, birth_year, school_or_work, email, phone_zalo,
        province, learner_group, current_level, learning_goal, referral_source,
        notes, transfer_content, fee_amount, receipt_key, receipt_mime, receipt_size, signature_key,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
      .bind(
        order_code,
        full_name,
        birth_year,
        school_or_work,
        email,
        phone_zalo,
        province,
        learner_group,
        current_level,
        learning_goal,
        referral_source,
        notes,
        transfer_content,
        fee_amount,
        receipt_key,
        receiptMime,
        receipt.size,
        signature_key,
        now,
        now
      )
      .run();
  } catch (err) {
    return jsonResponse(
      { ok: false, error: `Không thể lưu đơn đăng ký vào cơ sở dữ liệu D1: ${err?.message || "Không xác định"}` },
      500
    );
  }

  let emailResult = { ok: false, status: "failed" };
  try {
    const orderObj = {
      order_code,
      full_name,
      email,
      phone_zalo,
      transfer_content,
      fee_amount,
      created_at: now
    };
    const mail = buildReceivedEmail(orderObj, env);
    emailResult = await sendBrandedEmail({
      to: email,
      subject: mail.subject,
      html: mail.html,
      env
    });

    await env.DB.prepare(
      "UPDATE registrations SET email_received_status = ?, updated_at = ? WHERE order_code = ?"
    )
      .bind(emailResult.status, new Date().toISOString(), order_code)
      .run();
  } catch {
    // Đơn đã lưu thành công trong D1 và R2; không chặn kết quả đăng ký nếu gửi email lỗi
  }

  return jsonResponse(
    {
      ok: true,
      order_code,
      full_name,
      transfer_content,
      fee_amount,
      status: "pending",
      created_at: now,
      email_sent: emailResult.ok
    },
    201
  );
}

async function handleLookup(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Dữ liệu tra cứu không hợp lệ." }, 400);
  }

  const order_code = String(body.order_code || "").trim().toUpperCase();
  const email = String(body.email || "").trim().toLowerCase();

  if (!order_code || !email) {
    return jsonResponse({ ok: false, error: "Vui lòng nhập đầy đủ Mã đơn và Email đã đăng ký." }, 400);
  }

  await ensureSchema(env);

  const row = await env.DB.prepare(
    `SELECT order_code, full_name, email, phone_zalo, transfer_content, fee_amount,
            status, reject_reason, created_at, approved_at, rejected_at
     FROM registrations
     WHERE UPPER(order_code) = ? AND LOWER(email) = ?`
  )
    .bind(order_code, email)
    .first();

  if (!row) {
    return jsonResponse(
      { ok: false, error: "Không tìm thấy đơn phù hợp với Mã đơn và Email vừa nhập." },
      404
    );
  }

  const payload = {
    ok: true,
    order: {
      order_code: row.order_code,
      full_name: row.full_name,
      transfer_content: row.transfer_content,
      fee_amount: row.fee_amount,
      status: row.status,
      reject_reason: row.status === "rejected" ? row.reject_reason : "",
      created_at: row.created_at,
      approved_at: row.approved_at || "",
      rejected_at: row.rejected_at || "",
      zalo_group_url: row.status === "approved" ? (env.ZALO_GROUP_URL || "https://zalo.me/g/3gxyvcfsmwpwyv8c21vb") : null
    }
  };

  return jsonResponse(payload);
}

async function requireAdmin(request, env) {
  const admin = await getAuthenticatedAdmin(request, env);
  if (!admin) {
    return {
      admin: null,
      response: jsonResponse(
        { ok: false, error: "Phiên đăng nhập quản trị không hợp lệ hoặc đã hết hạn." },
        401,
        { "X-Robots-Tag": "noindex, nofollow" }
      )
    };
  }
  return { admin, response: null };
}

async function handleAdminList(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;

  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "all").trim();
  const group = (url.searchParams.get("group") || "all").trim();
  const source = (url.searchParams.get("source") || "all").trim();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  await ensureSchema(env);

  const summaryRow = await env.DB.prepare(
    `SELECT
      COUNT(*) AS total_count,
      SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count,
      COALESCE(SUM(CASE WHEN status = 'approved' THEN fee_amount ELSE 0 END), 0) AS approved_revenue,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN fee_amount ELSE 0 END), 0) AS pending_revenue,
      COALESCE(SUM(CASE WHEN status = 'rejected' THEN fee_amount ELSE 0 END), 0) AS rejected_revenue
    FROM registrations`
  ).first();

  const groupRows = await env.DB.prepare(
    `SELECT learner_group AS label,
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved
     FROM registrations
     GROUP BY learner_group
     ORDER BY total DESC`
  ).all();

  const sourceRows = await env.DB.prepare(
    `SELECT referral_source AS label,
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved
     FROM registrations
     GROUP BY referral_source
     ORDER BY total DESC`
  ).all();

  const conditions = [];
  const binds = [];

  if (status && status !== "all" && ["pending", "approved", "rejected"].includes(status)) {
    conditions.push("status = ?");
    binds.push(status);
  }
  if (group && group !== "all") {
    conditions.push("learner_group = ?");
    binds.push(group);
  }
  if (source && source !== "all") {
    conditions.push("referral_source = ?");
    binds.push(source);
  }
  if (q) {
    conditions.push(
      "(LOWER(order_code) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR phone_zalo LIKE ? OR LOWER(transfer_content) LIKE ? OR LOWER(school_or_work) LIKE ?)"
    );
    const like = `%${q}%`;
    binds.push(like, like, like, like, like, like);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const listStmt = env.DB.prepare(
    `SELECT * FROM registrations ${whereClause} ORDER BY created_at DESC LIMIT 500`
  );
  const listResult = binds.length ? await listStmt.bind(...binds).all() : await listStmt.all();

  const totalCount = Number(summaryRow?.total_count || 0);
  const approvedCount = Number(summaryRow?.approved_count || 0);
  const pendingCount = Number(summaryRow?.pending_count || 0);
  const rejectedCount = Number(summaryRow?.rejected_count || 0);
  const approvedRevenue = Number(summaryRow?.approved_revenue || 0);
  const pendingRevenue = Number(summaryRow?.pending_revenue || 0);
  const rejectedRevenue = Number(summaryRow?.rejected_revenue || 0);
  const projectedRevenue = approvedRevenue + pendingRevenue;
  const approvalRate = totalCount > 0 ? Math.round((approvedCount / totalCount) * 1000) / 10 : 0;

  return jsonResponse(
    {
      ok: true,
      summary: {
        unit_fee: Number(env.COURSE_FEE || 100000),
        total_count: totalCount,
        approved_count: approvedCount,
        pending_count: pendingCount,
        rejected_count: rejectedCount,
        approved_revenue: approvedRevenue,
        pending_revenue: pendingRevenue,
        projected_revenue: projectedRevenue,
        rejected_revenue: rejectedRevenue,
        approval_rate: approvalRate,
        resend_configured: Boolean(env.RESEND_API_KEY && String(env.RESEND_API_KEY).trim()),
        by_group: groupRows.results || [],
        by_source: sourceRows.results || []
      },
      items: listResult.results || []
    },
    200,
    { "X-Robots-Tag": "noindex, nofollow" }
  );
}

async function handleAdminReceipt(request, env, orderCode) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;

  const row = await env.DB.prepare(
    "SELECT receipt_key, receipt_mime FROM registrations WHERE order_code = ?"
  )
    .bind(orderCode)
    .first();

  if (!row || !row.receipt_key) {
    return jsonResponse({ ok: false, error: "Không tìm thấy ảnh biên lai." }, 404);
  }

  const obj = await env.RECEIPTS_BUCKET.get(row.receipt_key);
  if (!obj) {
    return jsonResponse({ ok: false, error: "Tệp biên lai không còn trên kho lưu trữ." }, 404);
  }

  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": row.receipt_mime || obj.httpMetadata?.contentType || "image/jpeg",
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}

async function handleAdminApprove(request, env, orderCode) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;

  const row = await env.DB.prepare("SELECT * FROM registrations WHERE order_code = ?")
    .bind(orderCode)
    .first();
  if (!row) return jsonResponse({ ok: false, error: "Không tìm thấy đơn đăng ký." }, 404);

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const admin_note = String(body.admin_note ?? row.admin_note ?? "").trim().slice(0, 1000);
  const now = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE registrations
     SET status = 'approved', reject_reason = '', admin_note = ?,
         approved_by = ?, approved_at = ?, updated_at = ?
     WHERE order_code = ?`
  )
    .bind(admin_note, admin.username, now, now, orderCode)
    .run();

  const updated = { ...row, status: "approved", admin_note, approved_by: admin.username, approved_at: now };
  const mail = buildApprovedEmail(updated, env);
  const emailResult = await sendBrandedEmail({
    to: row.email,
    subject: mail.subject,
    html: mail.html,
    env
  });

  await env.DB.prepare(
    "UPDATE registrations SET email_decision_status = ?, updated_at = ? WHERE order_code = ?"
  )
    .bind(emailResult.status, new Date().toISOString(), orderCode)
    .run();

  await logAudit(env, admin.username, "approve", orderCode, `email=${emailResult.status}`);

  return jsonResponse({
    ok: true,
    order_code: orderCode,
    status: "approved",
    email_result: emailResult
  });
}

async function handleAdminReject(request, env, orderCode) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;

  const row = await env.DB.prepare("SELECT * FROM registrations WHERE order_code = ?")
    .bind(orderCode)
    .first();
  if (!row) return jsonResponse({ ok: false, error: "Không tìm thấy đơn đăng ký." }, 404);

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const reason = String(body.reason || "").trim();
  if (!reason) {
    return jsonResponse({ ok: false, error: "Vui lòng nhập lý do từ chối." }, 400);
  }
  const admin_note = String(body.admin_note ?? row.admin_note ?? "").trim().slice(0, 1000);
  const now = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE registrations
     SET status = 'rejected', reject_reason = ?, admin_note = ?,
         rejected_at = ?, updated_at = ?
     WHERE order_code = ?`
  )
    .bind(reason.slice(0, 600), admin_note, now, now, orderCode)
    .run();

  const updated = { ...row, status: "rejected", reject_reason: reason, admin_note, rejected_at: now };
  const mail = buildRejectedEmail(updated, env);
  const emailResult = await sendBrandedEmail({
    to: row.email,
    subject: mail.subject,
    html: mail.html,
    env
  });

  await env.DB.prepare(
    "UPDATE registrations SET email_decision_status = ?, updated_at = ? WHERE order_code = ?"
  )
    .bind(emailResult.status, new Date().toISOString(), orderCode)
    .run();

  await logAudit(env, admin.username, "reject", orderCode, `${reason.slice(0, 120)} | email=${emailResult.status}`);

  return jsonResponse({
    ok: true,
    order_code: orderCode,
    status: "rejected",
    email_result: emailResult
  });
}

async function handleAdminResendEmail(request, env, orderCode) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;

  const row = await env.DB.prepare("SELECT * FROM registrations WHERE order_code = ?")
    .bind(orderCode)
    .first();
  if (!row) return jsonResponse({ ok: false, error: "Không tìm thấy đơn đăng ký." }, 404);

  const mail =
    row.status === "approved"
      ? buildApprovedEmail(row, env)
      : row.status === "rejected"
        ? buildRejectedEmail(row, env)
        : buildReceivedEmail(row, env);

  const emailResult = await sendBrandedEmail({
    to: row.email,
    subject: mail.subject,
    html: mail.html,
    env
  });

  const col = row.status === "pending" ? "email_received_status" : "email_decision_status";
  await env.DB.prepare(`UPDATE registrations SET ${col} = ?, updated_at = ? WHERE order_code = ?`)
    .bind(emailResult.status, new Date().toISOString(), orderCode)
    .run();

  await logAudit(env, admin.username, "resend_email", orderCode, `${row.status}:${emailResult.status}`);

  return jsonResponse({ ok: true, email_result: emailResult });
}

async function handleAdminSignature(request, env, orderCode) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;

  const row = await env.DB.prepare("SELECT signature_key FROM registrations WHERE order_code = ?")
    .bind(orderCode)
    .first();
  if (!row || !row.signature_key) {
    return jsonResponse({ ok: false, error: "Đơn này chưa có ảnh chữ ký." }, 404);
  }
  const obj = await env.RECEIPTS_BUCKET.get(row.signature_key);
  if (!obj) {
    return jsonResponse({ ok: false, error: "Không tìm thấy tệp chữ ký trên kho lưu trữ." }, 404);
  }
  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}

async function handleAdminDelete(request, env, orderCode) {
  const { admin, response } = await requireAdmin(request, env);
  if (response) return response;

  const row = await env.DB.prepare("SELECT receipt_key, signature_key FROM registrations WHERE order_code = ?")
    .bind(orderCode)
    .first();
  if (!row) return jsonResponse({ ok: false, error: "Không tìm thấy đơn đăng ký." }, 404);

  if (row.receipt_key) {
    await env.RECEIPTS_BUCKET.delete(row.receipt_key).catch(() => {});
  }
  if (row.signature_key) {
    await env.RECEIPTS_BUCKET.delete(row.signature_key).catch(() => {});
  }
  await env.DB.prepare("DELETE FROM registrations WHERE order_code = ?").bind(orderCode).run();
  await logAudit(env, admin.username, "delete", orderCode, "deleted_d1_and_r2");

  return jsonResponse({ ok: true, deleted: orderCode });
}

async function handleAdminExportCsv(request, env) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;

  const rows = await env.DB.prepare("SELECT * FROM registrations ORDER BY created_at DESC").all();
  const list = rows.results || [];

  const statusVi = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };
  const header = [
    "Mã đơn",
    "Trạng thái",
    "Học phí (VNĐ)",
    "Họ và tên",
    "Năm sinh",
    "Trường / Nơi làm việc",
    "Email",
    "SĐT (Zalo)",
    "Tỉnh / Thành phố",
    "Đối tượng",
    "Trình độ hiện tại",
    "Mục tiêu học",
    "Nguồn biết đến lớp",
    "Nội dung CK",
    "Ghi chú học viên",
    "Ghi chú quản trị",
    "Lý do từ chối",
    "Thời gian đăng ký",
    "Thời gian duyệt"
  ];

  let approvedCount = 0;
  let approvedTotal = 0;
  const lines = [header.map(csvCell).join(",")];

  for (const r of list) {
    if (r.status === "approved") {
      approvedCount++;
      approvedTotal += Number(r.fee_amount || 0);
    }
    lines.push(
      [
        r.order_code,
        statusVi[r.status] || r.status,
        r.fee_amount,
        r.full_name,
        r.birth_year,
        r.school_or_work,
        r.email,
        r.phone_zalo,
        r.province,
        r.learner_group,
        r.current_level,
        r.learning_goal,
        r.referral_source,
        r.transfer_content,
        r.notes,
        r.admin_note,
        r.reject_reason,
        r.created_at,
        r.approved_at
      ]
        .map(csvCell)
        .join(",")
    );
  }

  lines.push("");
  lines.push(
    [
      "TỔNG KẾT ĐÃ DUYỆT",
      `${approvedCount} học viên`,
      approvedTotal,
      "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""
    ]
      .map(csvCell)
      .join(",")
  );

  const bom = "\uFEFF";
  return new Response(bom + lines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="danh-sach-hsk1-nhahanngu-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow"
    }
  });
}

async function handleAdminEmailPreview(request, env, type) {
  const { response } = await requireAdmin(request, env);
  if (response) return response;

  const url = new URL(request.url);
  const code = (url.searchParams.get("code") || "").trim().toUpperCase();
  let order = null;
  if (code) {
    order = await env.DB.prepare("SELECT * FROM registrations WHERE order_code = ?").bind(code).first();
  }
  if (!order) {
    order = {
      order_code: "NHN-HSK1-MẪU",
      full_name: "[Họ và tên học viên]",
      email: "hocvien@example.com",
      phone_zalo: "[Số Zalo học viên]",
      transfer_content: "HO TEN_SDT_NHN",
      fee_amount: Number(env.COURSE_FEE || 100000),
      reject_reason: "[Lý do từ chối cụ thể]",
      created_at: new Date().toISOString()
    };
  }

  const mail =
    type === "approved"
      ? buildApprovedEmail(order, env)
      : type === "rejected"
        ? buildRejectedEmail(order, env)
        : buildReceivedEmail(order, env);

  return jsonResponse({ ok: true, subject: mail.subject, html: mail.html });
}

async function serveAsset(request, env, pathnameOverride, extraHeaders = {}) {
  const url = new URL(request.url);
  const assetUrl = new URL(pathnameOverride || url.pathname, url.origin);
  const res = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method, headers: request.headers }));
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    try {
    // Public APIs
    if (pathname === "/api/register" && method === "POST") {
      return handleRegister(request, env);
    }
    if (pathname === "/api/lookup" && method === "POST") {
      return handleLookup(request, env);
    }

    // Admin Auth APIs
    if (pathname === "/api/admin/me" && method === "GET") {
      const configured = isAuthConfigured(env);
      const admin = await getAuthenticatedAdmin(request, env);
      if (!admin) {
        return jsonResponse(
          { ok: false, authenticated: false, configured },
          200,
          { "X-Robots-Tag": "noindex, nofollow" }
        );
      }
      return jsonResponse(
        { ok: true, authenticated: true, configured, username: admin.username },
        200,
        { "X-Robots-Tag": "noindex, nofollow" }
      );
    }

    if (pathname === "/api/admin/login" && method === "POST") {
      if (!isAuthConfigured(env)) {
        return jsonResponse(
          {
            ok: false,
            error: "Hệ thống chưa cài đặt biến bí mật đăng nhập quản trị. Vui lòng thiết lập ADMIN_USERNAME, ADMIN_PASSWORD và SESSION_SECRET."
          },
          503,
          { "X-Robots-Tag": "noindex, nofollow" }
        );
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ ok: false, error: "Dữ liệu đăng nhập không hợp lệ." }, 400);
      }
      const valid = await verifyAdminCredentials(env, body.username, body.password);
      if (!valid) {
        return jsonResponse(
          { ok: false, error: "Tên đăng nhập hoặc mật khẩu không chính xác." },
          401,
          { "X-Robots-Tag": "noindex, nofollow" }
        );
      }
      const cookie = await createSessionCookie(env, String(body.username).trim(), request.url);
      await logAudit(env, String(body.username).trim(), "login", "", "success");
      return jsonResponse(
        { ok: true, username: String(body.username).trim() },
        200,
        { "Set-Cookie": cookie, "X-Robots-Tag": "noindex, nofollow" }
      );
    }

    if (pathname === "/api/admin/logout" && method === "POST") {
      return jsonResponse(
        { ok: true },
        200,
        { "Set-Cookie": clearSessionCookie(request.url), "X-Robots-Tag": "noindex, nofollow" }
      );
    }

    // Protected Admin APIs
    if (pathname === "/api/admin/registrations" && method === "GET") {
      return handleAdminList(request, env);
    }
    if (pathname === "/api/admin/export.csv" && method === "GET") {
      return handleAdminExportCsv(request, env);
    }

    const receiptMatch = pathname.match(/^\/api\/admin\/receipt\/([A-Z0-9-]+)$/i);
    if (receiptMatch && method === "GET") {
      return handleAdminReceipt(request, env, receiptMatch[1].toUpperCase());
    }
    const sigMatch = pathname.match(/^\/api\/admin\/signature\/([A-Z0-9-]+)$/i);
    if (sigMatch && method === "GET") {
      return handleAdminSignature(request, env, sigMatch[1].toUpperCase());
    }

    const approveMatch = pathname.match(/^\/api\/admin\/registrations\/([A-Z0-9-]+)\/approve$/i);
    if (approveMatch && method === "POST") {
      return handleAdminApprove(request, env, approveMatch[1].toUpperCase());
    }

    const rejectMatch = pathname.match(/^\/api\/admin\/registrations\/([A-Z0-9-]+)\/reject$/i);
    if (rejectMatch && method === "POST") {
      return handleAdminReject(request, env, rejectMatch[1].toUpperCase());
    }

    const resendMatch = pathname.match(/^\/api\/admin\/registrations\/([A-Z0-9-]+)\/resend-email$/i);
    if (resendMatch && method === "POST") {
      return handleAdminResendEmail(request, env, resendMatch[1].toUpperCase());
    }

    const deleteMatch = pathname.match(/^\/api\/admin\/registrations\/([A-Z0-9-]+)$/i);
    if (deleteMatch && method === "DELETE") {
      return handleAdminDelete(request, env, deleteMatch[1].toUpperCase());
    }

    const previewMatch = pathname.match(/^\/api\/admin\/email-preview\/(received|approved|rejected)$/);
    if (previewMatch && method === "GET") {
      return handleAdminEmailPreview(request, env, previewMatch[1]);
    }

    if (pathname.startsWith("/api/")) {
      return jsonResponse({ ok: false, error: "Không tìm thấy đường dẫn API." }, 404);
    }

    // Static Page & Asset Routes
    if (pathname === "/" || pathname === "/index.html") {
      return serveAsset(request, env, "/index.html");
    }
    if (pathname === "/tra-cuu" || pathname === "/tra-cuu/" || pathname === "/tra-cuu.html") {
      return serveAsset(request, env, "/tra-cuu.html");
    }
    if (pathname === "/chinh-sach-bao-mat" || pathname === "/chinh-sach-bao-mat/" || pathname === "/chinh-sach-bao-mat.html") {
      return serveAsset(request, env, "/chinh-sach-bao-mat.html");
    }
    if (pathname === "/dieu-khoan-su-dung" || pathname === "/dieu-khoan-su-dung/" || pathname === "/dieu-khoan-su-dung.html") {
      return serveAsset(request, env, "/dieu-khoan-su-dung.html");
    }
    if (pathname === "/admin" || pathname === "/admin/" || pathname === "/admin.html") {
      return serveAsset(request, env, "/admin.html", {
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "Cache-Control": "no-store"
      });
    }
    if (pathname === "/favicon.ico") {
      return serveAsset(request, env, "/assets/favicon.ico");
    }

    return serveAsset(request, env);
    } catch (err) {
      if (pathname.startsWith("/api/")) {
        return jsonResponse(
          { ok: false, error: `Lỗi hệ thống máy chủ: ${err?.message || "Không xác định"}` },
          500
        );
      }
      throw err;
    }
  }
};
