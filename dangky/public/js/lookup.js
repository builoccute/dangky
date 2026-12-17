(function () {
  const form = document.getElementById("lookupForm");
  const codeInput = document.getElementById("order_code");
  const emailInput = document.getElementById("lookup_email");
  const errorBox = document.getElementById("lookupError");
  const resultCard = document.getElementById("lookupResultCard");
  const lookupBtn = document.getElementById("lookupBtn");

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

  async function runLookup() {
    errorBox.classList.add("hidden");
    resultCard.classList.add("hidden");

    const order_code = codeInput.value.trim().toUpperCase();
    const email = emailInput.value.trim().toLowerCase();
    if (!order_code || !email) {
      errorBox.textContent = "Vui lòng nhập đầy đủ Mã đơn và Email đã đăng ký.";
      errorBox.classList.remove("hidden");
      return;
    }

    lookupBtn.disabled = true;
    const orig = lookupBtn.innerHTML;
    lookupBtn.textContent = "Đang kiểm tra...";

    try {
      const res = await fetch("/api/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_code, email })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        errorBox.textContent = data.error || "Không tìm thấy đơn đăng ký phù hợp.";
        errorBox.classList.remove("hidden");
        return;
      }

      const o = data.order;
      document.getElementById("outCode").textContent = o.order_code;
      document.getElementById("outName").textContent = o.full_name;
      document.getElementById("outFee").textContent = formatVnd(o.fee_amount);
      document.getElementById("outTransfer").textContent = o.transfer_content;
      document.getElementById("outCreated").textContent = formatDate(o.created_at);

      const badge = document.getElementById("lookupStatusBadge");
      const pendingBox = document.getElementById("outPendingBox");
      const approvedBox = document.getElementById("outApprovedBox");
      const rejectedBox = document.getElementById("outRejectedBox");

      pendingBox.classList.add("hidden");
      approvedBox.classList.add("hidden");
      rejectedBox.classList.add("hidden");

      if (o.status === "approved") {
        badge.className = "badge badge-approved";
        badge.textContent = "Đã duyệt & Giữ suất";
        document.getElementById("outZaloBtn").href = o.zalo_group_url || "#";
        approvedBox.classList.remove("hidden");
      } else if (o.status === "rejected") {
        badge.className = "badge badge-rejected";
        badge.textContent = "Chưa được duyệt";
        document.getElementById("outRejectReason").textContent =
          "Lý do: " + (o.reject_reason || "Chưa đối soát được giao dịch.");
        rejectedBox.classList.remove("hidden");
      } else {
        badge.className = "badge badge-pending";
        badge.textContent = "Chờ duyệt";
        pendingBox.classList.remove("hidden");
      }

      resultCard.classList.remove("hidden");
    } catch {
      errorBox.textContent = "Lỗi kết nối mạng. Vui lòng thử lại.";
      errorBox.classList.remove("hidden");
    } finally {
      lookupBtn.disabled = false;
      lookupBtn.innerHTML = orig;
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    runLookup();
  });

  const params = new URLSearchParams(window.location.search);
  const qCode = params.get("code");
  const qEmail = params.get("email");
  if (qCode) codeInput.value = qCode.toUpperCase();
  if (qEmail) emailInput.value = qEmail;
  if (qCode && qEmail) runLookup();
})();
