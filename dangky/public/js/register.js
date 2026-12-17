(function () {
  const form = document.getElementById("registerForm");
  const fullNameInput = document.getElementById("full_name");
  const phoneInput = document.getElementById("phone_zalo");
  const transferPreview = document.getElementById("transferContentPreview");
  const copyTransferBtn = document.getElementById("copyTransferBtn");
  const dropzone = document.getElementById("dropzone");
  const receiptInput = document.getElementById("receiptInput");
  const receiptPreview = document.getElementById("receiptPreview");
  const receiptPreviewImg = document.getElementById("receiptPreviewImg");
  const receiptFileMeta = document.getElementById("receiptFileMeta");
  const clearReceiptBtn = document.getElementById("clearReceiptBtn");
  const formError = document.getElementById("formError");
  const submitBtn = document.getElementById("submitBtn");
  const successModal = document.getElementById("successModal");
  const closeSuccessModal = document.getElementById("closeSuccessModal");
  const toastEl = document.getElementById("toast");

  let selectedReceiptFile = null;

  // --- Canvas Signature Pad ---
  const sigCanvas = document.getElementById("sigCanvas");
  const sigCtx = sigCanvas.getContext("2d");
  const sigPlaceholder = document.getElementById("sigPlaceholder");
  const sigStatus = document.getElementById("sigStatus");
  const clearSigBtn = document.getElementById("clearSigBtn");
  let isDrawing = false;
  let hasSignature = false;
  let lastPoint = null;

  function resizeSigCanvas(preserve = false) {
    let dataUrl = null;
    if (preserve && hasSignature) {
      dataUrl = sigCanvas.toDataURL("image/png");
    }
    const rect = sigCanvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    sigCanvas.width = Math.round(rect.width * dpr);
    sigCanvas.height = Math.round(rect.height * dpr);
    sigCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sigCtx.fillStyle = "#FFFFFF";
    sigCtx.fillRect(0, 0, rect.width, rect.height);
    sigCtx.strokeStyle = "#1C1917";
    sigCtx.lineWidth = 2.4;
    sigCtx.lineCap = "round";
    sigCtx.lineJoin = "round";
    if (dataUrl) {
      const img = new Image();
      img.onload = () => sigCtx.drawImage(img, 0, 0, rect.width, rect.height);
      img.src = dataUrl;
    }
  }

  function getCanvasPoint(e) {
    const rect = sigCanvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function startDraw(e) {
    isDrawing = true;
    lastPoint = getCanvasPoint(e);
    sigCanvas.setPointerCapture?.(e.pointerId);
    sigCtx.beginPath();
    sigCtx.arc(lastPoint.x, lastPoint.y, 1.1, 0, Math.PI * 2);
    sigCtx.fillStyle = "#1C1917";
    sigCtx.fill();
    if (!hasSignature) {
      hasSignature = true;
      sigPlaceholder.classList.add("hidden");
      sigStatus.textContent = "Đã ký xác nhận";
      sigStatus.classList.add("signed");
    }
  }

  function moveDraw(e) {
    if (!isDrawing) return;
    const pt = getCanvasPoint(e);
    sigCtx.beginPath();
    sigCtx.moveTo(lastPoint.x, lastPoint.y);
    sigCtx.lineTo(pt.x, pt.y);
    sigCtx.stroke();
    lastPoint = pt;
  }

  function endDraw(e) {
    if (!isDrawing) return;
    isDrawing = false;
    lastPoint = null;
    sigCanvas.releasePointerCapture?.(e.pointerId);
  }

  function clearSignature() {
    hasSignature = false;
    sigPlaceholder.classList.remove("hidden");
    sigStatus.textContent = "Chưa ký xác nhận";
    sigStatus.classList.remove("signed");
    resizeSigCanvas(false);
  }

  sigCanvas.addEventListener("pointerdown", startDraw);
  sigCanvas.addEventListener("pointermove", moveDraw);
  sigCanvas.addEventListener("pointerup", endDraw);
  sigCanvas.addEventListener("pointercancel", endDraw);
  sigCanvas.addEventListener("pointerleave", endDraw);
  clearSigBtn.addEventListener("click", clearSignature);
  window.addEventListener("resize", () => resizeSigCanvas(true));
  resizeSigCanvas(false);

  function getSignatureBlob() {
    return new Promise((resolve) => {
      if (!hasSignature) return resolve(null);
      sigCanvas.toBlob((blob) => resolve(blob), "image/png");
    });
  }

  let lastOrderCode = "";

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2600);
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

  function buildTransferContent() {
    const name = stripDiacritics(fullNameInput.value) || "HO TEN";
    const phone = String(phoneInput.value || "").replace(/[^0-9]/g, "") || "SDT";
    return `${name}_${phone}_NHN`;
  }

  function updateTransferPreview() {
    transferPreview.textContent = buildTransferContent();
  }

  fullNameInput.addEventListener("input", updateTransferPreview);
  phoneInput.addEventListener("input", updateTransferPreview);
  updateTransferPreview();

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Đã sao chép ${label}`);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(`Đã sao chép ${label}`);
    }
  }

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy"), "số tài khoản"));
  });

  copyTransferBtn.addEventListener("click", () => {
    copyText(buildTransferContent(), "nội dung chuyển khoản");
  });

  async function compressImageIfNeeded(file) {
    if (file.size <= 1.8 * 1024 * 1024) return file;
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) return resolve(file);
            resolve(new File([blob], "bien-lai.jpg", { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.84
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  async function handleReceiptSelection(file) {
    formError.classList.add("hidden");
    if (!file) return;
    const lowerName = String(file.name || "").toLowerCase();
    const mimeOk = ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type);
    const extOk = !file.type && /\.(jpe?g|png|webp)$/.test(lowerName);
    if (!mimeOk && !extOk) {
      formError.textContent = "Chỉ hỗ trợ ảnh biên lai định dạng JPG, PNG hoặc WEBP.";
      formError.classList.remove("hidden");
      return;
    }
    const processed = await compressImageIfNeeded(file);
    if (processed.size > 5 * 1024 * 1024) {
      formError.textContent = "Ảnh biên lai vượt quá 5 MB, vui lòng chọn ảnh dung lượng nhỏ hơn.";
      formError.classList.remove("hidden");
      return;
    }
    selectedReceiptFile = processed;
    const reader = new FileReader();
    reader.onload = (e) => {
      receiptPreviewImg.src = e.target.result;
      receiptFileMeta.textContent = `${file.name} (${(processed.size / 1024).toFixed(0)} KB)`;
      receiptPreview.classList.add("visible");
    };
    reader.readAsDataURL(processed);
  }

  receiptInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      handleReceiptSelection(e.target.files[0]);
    }
  });

  ["dragenter", "dragover"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleReceiptSelection(file);
  });

  clearReceiptBtn.addEventListener("click", () => {
    selectedReceiptFile = null;
    receiptInput.value = "";
    receiptPreview.classList.remove("visible");
    receiptPreviewImg.removeAttribute("src");
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    formError.classList.add("hidden");

    const agreed = document.getElementById("agreed").checked;
    if (!selectedReceiptFile) {
      formError.textContent = "Vui lòng tải lên ảnh biên lai chuyển khoản 100.000đ trước khi gửi đơn.";
      formError.classList.remove("hidden");
      dropzone.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!hasSignature) {
      formError.textContent = "Vui lòng ký xác nhận vào khung chữ ký trước khi gửi đơn.";
      formError.classList.remove("hidden");
      sigCanvas.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!agreed) {
      formError.textContent = "Vui lòng tích chọn xác nhận đã hoàn tất chuyển khoản.";
      formError.classList.remove("hidden");
      return;
    }

    const fd = new FormData();
    [
      "full_name",
      "birth_year",
      "school_or_work",
      "email",
      "phone_zalo",
      "province",
      "learner_group",
      "current_level",
      "learning_goal",
      "referral_source",
      "notes"
    ].forEach((name) => {
      const el = form.elements[name];
      fd.append(name, el ? el.value.trim() : "");
    });
    fd.append("agreed", "true");
    fd.append("receipt", selectedReceiptFile, selectedReceiptFile.name || "bien-lai.jpg");
    const sigBlob = await getSignatureBlob();
    if (sigBlob) fd.append("signature", sigBlob, "chu-ky.png");

    submitBtn.disabled = true;
    const origText = submitBtn.innerHTML;
    submitBtn.textContent = "Đang gửi hồ sơ & tải biên lai...";

    try {
      const res = await fetch("/api/register", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        let fallbackMsg = `Lỗi máy chủ (HTTP ${res.status}). Không thể gửi đơn đăng ký, vui lòng thử lại sau.`;
        if (res.status === 404 || res.status === 405) {
          fallbackMsg = `Không tìm thấy API đăng ký (HTTP ${res.status}). Vui lòng kiểm tra lại cấu hình Cloudflare Worker.`;
        }
        formError.textContent = data.error || fallbackMsg;
        formError.classList.remove("hidden");
        formError.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }

      lastOrderCode = data.order_code;
      document.getElementById("resOrderCode").textContent = data.order_code;
      document.getElementById("resFullName").textContent = data.full_name;
      document.getElementById("resTransfer").textContent = data.transfer_content;
      const emailVal = form.elements.email.value.trim();
      document.getElementById("goLookupLink").href =
        `/tra-cuu?code=${encodeURIComponent(data.order_code)}&email=${encodeURIComponent(emailVal)}`;

      successModal.classList.add("open");
      form.reset();
      selectedReceiptFile = null;
      receiptPreview.classList.remove("visible");
      clearSignature();
      updateTransferPreview();
    } catch {
      formError.textContent = "Lỗi kết nối mạng. Vui lòng thử lại sau giây lát.";
      formError.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origText;
    }
  });

  document.getElementById("copyOrderCodeBtn").addEventListener("click", () => {
    if (lastOrderCode) copyText(lastOrderCode, "mã đơn đăng ký");
  });

  closeSuccessModal.addEventListener("click", () => successModal.classList.remove("open"));
  successModal.addEventListener("click", (e) => {
    if (e.target === successModal) successModal.classList.remove("open");
  });
})();
