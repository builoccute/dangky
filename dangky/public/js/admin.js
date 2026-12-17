(function () {
  const loginView = document.getElementById("loginView");
  const dashboardView = document.getElementById("dashboardView");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");
  const loginBtn = document.getElementById("loginBtn");
  const adminUserBadge = document.getElementById("adminUserBadge");
  const logoutBtn = document.getElementById("logoutBtn");
  const refreshBtn = document.getElementById("refreshBtn");
  const searchInput = document.getElementById("searchInput");
  const statusFilter = document.getElementById("statusFilter");
  const groupFilter = document.getElementById("groupFilter");
  const sourceFilter = document.getElementById("sourceFilter");
  const ordersTbody = document.getElementById("ordersTbody");
  const orderModal = document.getElementById("orderModal");
  const closeOrderModal = document.getElementById("closeOrderModal");
  const emailModal = document.getElementById("emailModal");
  const closeEmailModal = document.getElementById("closeEmailModal");
  const toastEl = document.getElementById("toast");

  let allItems = [];
  let activeOrder = null;
  let activeEmailHtml = "";

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2800);
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatVnd(n) {
    return Number(n || 0).toLocaleString("vi-VN") + "đ";
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function statusBadgeHtml(status) {
    if (status === "approved") return '<span class="badge badge-approved">Đã duyệt</span>';
    if (status === "rejected") return '<span class="badge badge-rejected">Từ chối</span>';
    return '<span class="badge badge-pending">Chờ duyệt</span>';
  }

  function renderBreakdown(containerId, rows, total) {
    const el = document.getElementById(containerId);
    if (!rows || !rows.length) {
      el.innerHTML = '<div style="font-size:13px;color:var(--muted);">Chưa có dữ liệu thống kê.</div>';
      return;
    }
    const maxVal = Math.max(...rows.map((r) => Number(r.total || 0)), 1);
    el.innerHTML = rows
      .map((r) => {
        const pct = Math.round((Number(r.total || 0) / maxVal) * 100);
        const share = total > 0 ? Math.round((Number(r.total || 0) / total) * 100) : 0;
        return `
          <div class="mini-bar-row">
            <div class="mini-bar-head">
              <span>${escapeHtml(r.label)}</span>
              <strong>${r.total} đơn (${share}%) · Duyệt: ${r.approved || 0}</strong>
            </div>
            <div class="mini-bar-track"><div class="mini-bar-fill" style="width:${pct}%"></div></div>
          </div>`;
      })
      .join("");
  }

  async function loadDashboard() {
    const params = new URLSearchParams();
    if (statusFilter.value !== "all") params.set("status", statusFilter.value);
    if (groupFilter.value !== "all") params.set("group", groupFilter.value);
    if (sourceFilter.value !== "all") params.set("source", sourceFilter.value);
    if (searchInput.value.trim()) params.set("q", searchInput.value.trim());

    ordersTbody.innerHTML =
      '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--muted);">Đang tải dữ liệu...</td></tr>';

    const res = await fetch("/api/admin/registrations?" + params.toString(), {
      credentials: "same-origin"
    });
    if (res.status === 401) {
      showLogin();
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      ordersTbody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--danger);">Không tải được danh sách đơn.</td></tr>';
      return;
    }

    const s = data.summary;
    document.getElementById("kpiApprovedRevenue").textContent = formatVnd(s.approved_revenue);
    document.getElementById("kpiApprovedCount").textContent = s.approved_count;
    document.getElementById("kpiPendingRevenue").textContent = formatVnd(s.pending_revenue);
    document.getElementById("kpiPendingCount").textContent = s.pending_count;
    document.getElementById("kpiProjectedRevenue").textContent = formatVnd(s.projected_revenue);
    document.getElementById("kpiActiveCount").textContent = s.approved_count + s.pending_count;
    document.getElementById("kpiTotalCount").textContent = s.total_count;
    document.getElementById("kpiApprovalRate").textContent = `${s.approval_rate}%`;
    document.getElementById("kpiRejectedCount").textContent = s.rejected_count;

    document.getElementById("resendWarn").classList.toggle("hidden", Boolean(s.resend_configured));
    renderBreakdown("groupBreakdown", s.by_group, s.total_count);
    renderBreakdown("sourceBreakdown", s.by_source, s.total_count);

    allItems = data.items || [];
    if (!allItems.length) {
      ordersTbody.innerHTML =
        '<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--muted);">Chưa có đơn đăng ký nào khớp bộ lọc hiện tại.</td></tr>';
      return;
    }

    ordersTbody.innerHTML = allItems
      .map(
        (item) => `
        <tr>
          <td>
            <strong style="color:var(--crimson);">${escapeHtml(item.order_code)}</strong><br>
            <span style="font-size:12px;color:var(--muted);">${escapeHtml(formatDate(item.created_at))}</span>
          </td>
          <td>
            <strong>${escapeHtml(item.full_name)}</strong> (${escapeHtml(item.birth_year)})<br>
            <span style="font-size:12px;color:var(--muted);">${escapeHtml(item.learner_group)} · ${escapeHtml(item.province)}</span>
          </td>
          <td>
            <div>${escapeHtml(item.phone_zalo)}</div>
            <div style="font-size:12px;color:var(--muted);word-break:break-all;">${escapeHtml(item.email)}</div>
          </td>
          <td>
            <div style="font-family:Consolas,monospace;font-size:12.5px;font-weight:700;">${escapeHtml(item.transfer_content)}</div>
            <div style="font-size:12.5px;color:var(--ink-soft);">${formatVnd(item.fee_amount)}</div>
          </td>
          <td>
            ${statusBadgeHtml(item.status)}
            ${item.status === "rejected" && item.reject_reason ? `<div style="font-size:11.5px;color:var(--danger);margin-top:4px;max-width:180px;">${escapeHtml(item.reject_reason)}</div>` : ""}
          </td>
          <td>
            <button type="button" class="btn btn-secondary btn-sm" data-view-code="${escapeHtml(item.order_code)}">Xem &amp; Duyệt</button>
          </td>
        </tr>`
      )
      .join("");

    ordersTbody.querySelectorAll("[data-view-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-view-code");
        const found = allItems.find((x) => x.order_code === code);
        if (found) openOrderDetail(found);
      });
    });
  }

  function openOrderDetail(order) {
    activeOrder = order;
    document.getElementById("mOrderCode").textContent = `Đơn ${order.order_code}`;
    const badge = document.getElementById("mStatusBadge");
    badge.className =
      order.status === "approved"
        ? "badge badge-approved"
        : order.status === "rejected"
          ? "badge badge-rejected"
          : "badge badge-pending";
    badge.textContent =
      order.status === "approved" ? "Đã duyệt" : order.status === "rejected" ? "Từ chối" : "Chờ duyệt";

    const rows = [
      ["Họ và tên", `${order.full_name} (${order.birth_year})`],
      ["Trường / Nơi làm việc", order.school_or_work],
      ["Email", order.email],
      ["SĐT (Zalo)", order.phone_zalo],
      ["Tỉnh / Thành phố", order.province],
      ["Đối tượng", order.learner_group],
      ["Trình độ hiện tại", order.current_level],
      ["Mục tiêu học", order.learning_goal],
      ["Nguồn biết đến lớp", order.referral_source],
      ["Nội dung CK", order.transfer_content],
      ["Học phí", formatVnd(order.fee_amount)],
      ["Thời gian gửi", formatDate(order.created_at)],
      ["Email tiếp nhận", order.email_received_status || "—"],
      ["Email kết quả", order.email_decision_status || "Chưa gửi"]
    ];
    if (order.notes) rows.push(["Ghi chú học viên", order.notes]);
    if (order.approved_at) rows.push(["Đã duyệt lúc", `${formatDate(order.approved_at)} (${order.approved_by || ""})`]);

    document.getElementById("mOrderDetails").innerHTML = rows
      .map(
        ([k, v]) =>
          `<div class="detail-row"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`
      )
      .join("");

    document.getElementById("mAdminNote").value = order.admin_note || "";
    document.getElementById("mRejectReason").value = order.reject_reason || "";

    const receiptUrl = `/api/admin/receipt/${encodeURIComponent(order.order_code)}?t=${Date.now()}`;
    document.getElementById("mReceiptImg").src = receiptUrl;
    document.getElementById("mReceiptFullLink").href = receiptUrl;
    const sigBox = document.getElementById("mSigBox");
    if (order.signature_key) {
      document.getElementById("mSigImg").src = `/api/admin/signature/${encodeURIComponent(order.order_code)}?t=${Date.now()}`;
      sigBox.classList.remove("hidden");
    } else {
      sigBox.classList.add("hidden");
    }

    orderModal.classList.add("open");
  }

  document.getElementById("mApproveBtn").addEventListener("click", async () => {
    if (!activeOrder) return;
    const btn = document.getElementById("mApproveBtn");
    btn.disabled = true;
    try {
      const res = await fetch(
        `/api/admin/registrations/${encodeURIComponent(activeOrder.order_code)}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ admin_note: document.getElementById("mAdminNote").value.trim() })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || "Không thể duyệt đơn.");
        return;
      }
      const mailMsg = data.email_result?.ok
        ? "Đã duyệt và gửi email kèm link Zalo!"
        : `Đã duyệt đơn (Email: ${data.email_result?.status || "chưa gửi"}).`;
      showToast(mailMsg);
      orderModal.classList.remove("open");
      await loadDashboard();
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("mRejectBtn").addEventListener("click", async () => {
    if (!activeOrder) return;
    const reason = document.getElementById("mRejectReason").value.trim();
    if (!reason) {
      showToast("Vui lòng nhập lý do từ chối trước.");
      document.getElementById("mRejectReason").focus();
      return;
    }
    const btn = document.getElementById("mRejectBtn");
    btn.disabled = true;
    try {
      const res = await fetch(
        `/api/admin/registrations/${encodeURIComponent(activeOrder.order_code)}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            reason,
            admin_note: document.getElementById("mAdminNote").value.trim()
          })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || "Không thể từ chối đơn.");
        return;
      }
      showToast("Đã cập nhật trạng thái Từ chối.");
      orderModal.classList.remove("open");
      await loadDashboard();
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("mResendBtn").addEventListener("click", async () => {
    if (!activeOrder) return;
    const res = await fetch(
      `/api/admin/registrations/${encodeURIComponent(activeOrder.order_code)}/resend-email`,
      { method: "POST", credentials: "same-origin" }
    );
    const data = await res.json().catch(() => ({}));
    if (data.ok && data.email_result?.ok) {
      showToast("Đã gửi lại email thành công.");
    } else {
      showToast(data.email_result?.detail || data.error || "Chưa gửi được email.");
    }
    await loadDashboard();
  });

  document.getElementById("mDeleteBtn").addEventListener("click", async () => {
    if (!activeOrder) return;
    if (!confirm(`Xóa vĩnh viễn đơn ${activeOrder.order_code} cùng ảnh biên lai? Thao tác này không thể hoàn tác.`)) {
      return;
    }
    const res = await fetch(
      `/api/admin/registrations/${encodeURIComponent(activeOrder.order_code)}`,
      { method: "DELETE", credentials: "same-origin" }
    );
    const data = await res.json().catch(() => ({}));
    if (data.ok) {
      showToast(`Đã xóa đơn ${activeOrder.order_code}`);
      orderModal.classList.remove("open");
      await loadDashboard();
    } else {
      showToast(data.error || "Xóa thất bại.");
    }
  });

  async function loadEmailPreview(type) {
    document.querySelectorAll("[data-email-tab]").forEach((b) => {
      const isAct = b.getAttribute("data-email-tab") === type;
      b.className = isAct ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm";
    });
    const res = await fetch(`/api/admin/email-preview/${type}`, { credentials: "same-origin" });
    const data = await res.json().catch(() => ({}));
    if (data.ok) {
      activeEmailHtml = data.html;
      document.getElementById("emailPreviewSubject").textContent = data.subject;
      document.getElementById("emailPreviewFrame").srcdoc = data.html;
    }
  }

  document.getElementById("openEmailTemplatesBtn").addEventListener("click", () => {
    emailModal.classList.add("open");
    loadEmailPreview("received");
  });

  document.querySelectorAll("[data-email-tab]").forEach((btn) => {
    btn.addEventListener("click", () => loadEmailPreview(btn.getAttribute("data-email-tab")));
  });

  document.getElementById("copyEmailHtmlBtn").addEventListener("click", async () => {
    if (!activeEmailHtml) return;
    await navigator.clipboard.writeText(activeEmailHtml);
    showToast("Đã sao chép mã HTML email");
  });

  closeOrderModal.addEventListener("click", () => orderModal.classList.remove("open"));
  orderModal.addEventListener("click", (e) => {
    if (e.target === orderModal) orderModal.classList.remove("open");
  });

  closeEmailModal.addEventListener("click", () => emailModal.classList.remove("open"));
  emailModal.addEventListener("click", (e) => {
    if (e.target === emailModal) emailModal.classList.remove("open");
  });

  function showLogin() {
    dashboardView.classList.add("hidden");
    loginView.classList.remove("hidden");
  }

  function showDashboard(username) {
    loginView.classList.add("hidden");
    dashboardView.classList.remove("hidden");
    adminUserBadge.textContent = `Xin chào, ${username}`;
    loadDashboard();
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    loginBtn.disabled = true;
    loginBtn.textContent = "Đang xác thực...";

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          username: document.getElementById("adminUser").value.trim(),
          password: document.getElementById("adminPass").value
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        loginError.textContent = data.error || "Đăng nhập thất bại.";
        loginError.classList.remove("hidden");
        return;
      }
      document.getElementById("adminPass").value = "";
      showDashboard(data.username);
    } catch {
      loginError.textContent = "Lỗi kết nối máy chủ.";
      loginError.classList.remove("hidden");
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = "Đăng nhập";
    }
  });

  logoutBtn.addEventListener("click", async () => {
    await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" });
    showLogin();
  });

  refreshBtn.addEventListener("click", loadDashboard);
  [statusFilter, groupFilter, sourceFilter].forEach((el) => el.addEventListener("change", loadDashboard));

  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadDashboard, 280);
  });

  // Kiểm tra phiên đăng nhập hiện tại
  fetch("/api/admin/me", { credentials: "same-origin" })
    .then((r) => r.json())
    .then((data) => {
      if (!data.configured) {
        loginError.textContent =
          "Hệ thống chưa cài đặt biến bí mật ADMIN_USERNAME, ADMIN_PASSWORD và SESSION_SECRET trên Cloudflare.";
        loginError.classList.remove("hidden");
      }
      if (data.authenticated) {
        showDashboard(data.username);
      } else {
        showLogin();
      }
    })
    .catch(showLogin);
})();
