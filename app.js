pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const TOOL_YELLOW = 0, TOOL_CYAN = 1, TOOL_PINK = 2, TOOL_RED = 3;
const MODE_NONE = 0, MODE_CREATE = 1, MODE_MOVE = 2,
      MODE_NW = 3, MODE_N = 4, MODE_NE = 5, MODE_W = 6, MODE_E = 7, MODE_SW = 8, MODE_S = 9, MODE_SE = 10;

let pdfBytes = null;
let pdfDoc = null;
let origFileName = "document";
let currentPage = 1;
let totalPages = 0;
let zoomScale = 1.0;
let pageW = 595, pageH = 842;

let currentTool = TOOL_YELLOW;
let lastHighlighter = TOOL_YELLOW;
let currentLineWidth = 2.0;
let redWhiteFill = false;

let pageHighlights = {}; // pageNum -> Array<{x,y,w,h,tool,lineWidth}>
let hasPending = false;
let pendingRect = { x: 0, y: 0, w: 0, h: 0, tool: TOOL_YELLOW, lineWidth: 2.0 };
let origPending = null;
let dragMode = MODE_NONE;
let startX = 0, startY = 0;
let saveCounter = 1;

const pdfCanvas = document.getElementById("pdf-canvas");
const pdfCtx = pdfCanvas.getContext("2d");
const ovCanvas = document.getElementById("overlay-canvas");
const ovCtx = ovCanvas.getContext("2d");
const statusEl = document.getElementById("status");

function setStatus(msg) { statusEl.textContent = msg; }

function getPageList(p) {
  if (!pageHighlights[p]) pageHighlights[p] = [];
  return pageHighlights[p];
}

function commitPending() {
  if (hasPending) {
    if (pendingRect.w > 2 && pendingRect.h > 2) {
      getPageList(currentPage).push({ ...pendingRect });
    }
    hasPending = false;
    dragMode = MODE_NONE;
  }
}

function stripExtAndNum(name) {
  let base = name.replace(/\.pdf$/i, "");
  base = base.replace(/_\d+[Ff]?$/, "");
  return base || "document";
}

function nextFileName(isFlat) {
  const num = String(saveCounter++).padStart(2, "0");
  return `${origFileName}_${num}${isFlat ? "F" : ""}.pdf`;
}

async function renderPage() {
  if (!pdfDoc) return;
  const page = await pdfDoc.getPage(currentPage);
  const vp1 = page.getViewport({ scale: 1.0 });
  pageW = vp1.width;
  pageH = vp1.height;

  const vp = page.getViewport({ scale: zoomScale });
  pdfCanvas.width = ovCanvas.width = Math.round(vp.width);
  pdfCanvas.height = ovCanvas.height = Math.round(vp.height);

  await page.render({ canvasContext: pdfCtx, viewport: vp }).promise;
  document.getElementById("page-info").textContent = `${currentPage} / ${totalPages}`;
  document.getElementById("zoom-info").textContent = `${Math.round(zoomScale * 100)}%`;
  drawOverlay();
}

function drawRectItem(ctx, r) {
  ctx.save();
  if (r.tool === TOOL_RED) {
    if (redWhiteFill) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    ctx.strokeStyle = "rgb(230, 0, 0)";
    ctx.lineWidth = r.lineWidth;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  } else if (r.tool === TOOL_CYAN) {
    ctx.fillStyle = "rgba(0, 204, 255, 0.35)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
  } else if (r.tool === TOOL_PINK) {
    ctx.fillStyle = "rgba(255, 102, 204, 0.35)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
  } else {
    ctx.fillStyle = "rgba(255, 255, 0, 0.40)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  ctx.restore();
}

function getHandles(r) {
  const x0 = r.x, xm = r.x + r.w / 2, x1 = r.x + r.w;
  const y0 = r.y, ym = r.y + r.h / 2, y1 = r.y + r.h;
  return [
    { x: x0, y: y0, mode: MODE_NW }, { x: xm, y: y0, mode: MODE_N }, { x: x1, y: y0, mode: MODE_NE },
    { x: x0, y: ym, mode: MODE_W  },                                  { x: x1, y: ym, mode: MODE_E  },
    { x: x0, y: y1, mode: MODE_SW }, { x: xm, y: y1, mode: MODE_S }, { x: x1, y: y1, mode: MODE_SE }
  ];
}

function drawOverlay() {
  ovCtx.clearRect(0, 0, ovCanvas.width, ovCanvas.height);
  ovCtx.save();
  ovCtx.scale(zoomScale, zoomScale);

  const list = getPageList(currentPage);
  for (const r of list) drawRectItem(ovCtx, r);

  if (hasPending) {
    drawRectItem(ovCtx, pendingRect);
    ovCtx.strokeStyle = "rgba(0, 115, 242, 0.9)";
    ovCtx.lineWidth = 1.5 / zoomScale;
    ovCtx.setLineDash([4 / zoomScale, 4 / zoomScale]);
    ovCtx.strokeRect(pendingRect.x, pendingRect.y, pendingRect.w, pendingRect.h);
    ovCtx.setLineDash([]);

    const hs = 8 / zoomScale;
    for (const h of getHandles(pendingRect)) {
      ovCtx.fillStyle = "#fff";
      ovCtx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
      ovCtx.strokeStyle = "rgb(0, 115, 242)";
      ovCtx.lineWidth = 1.2 / zoomScale;
      ovCtx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
    }
  }
  ovCtx.restore();
}

function getPointerPos(ev) {
  const rect = ovCanvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / zoomScale,
    y: (ev.clientY - rect.top) / zoomScale
  };
}

function hitTestPending(px, py) {
  if (!hasPending) return MODE_NONE;
  const tol = 10 / zoomScale;
  for (const h of getHandles(pendingRect)) {
    if (Math.abs(px - h.x) <= tol && Math.abs(py - h.y) <= tol) return h.mode;
  }
  if (px >= pendingRect.x && px <= pendingRect.x + pendingRect.w &&
      py >= pendingRect.y && py <= pendingRect.y + pendingRect.h) {
    return MODE_MOVE;
  }
  return MODE_NONE;
}

function hitTestCommitted(px, py) {
  const list = getPageList(currentPage);
  const tol = 6 / zoomScale;
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    if (px >= r.x - tol && px <= r.x + r.w + tol &&
        py >= r.y - tol && py <= r.y + r.h + tol) {
      return i;
    }
  }
  return -1;
}

ovCanvas.addEventListener("pointerdown", (ev) => {
  if (!pdfDoc) return;
  ovCanvas.setPointerCapture(ev.pointerId);
  const { x, y } = getPointerPos(ev);
  startX = x; startY = y;

  if (hasPending) {
    const hit = hitTestPending(x, y);
    if (hit !== MODE_NONE) {
      dragMode = hit;
      origPending = { ...pendingRect };
      return;
    } else {
      commitPending();
    }
  }

  const idx = hitTestCommitted(x, y);
  if (idx >= 0) {
    const list = getPageList(currentPage);
    pendingRect = list.splice(idx, 1)[0];
    origPending = { ...pendingRect };
    hasPending = true;
    dragMode = MODE_MOVE;
    drawOverlay();
    return;
  }

  hasPending = true;
  dragMode = MODE_CREATE;
  pendingRect = { x, y, w: 0, h: 0, tool: currentTool, lineWidth: currentLineWidth };
  drawOverlay();
});

ovCanvas.addEventListener("pointermove", (ev) => {
  if (!pdfDoc || dragMode === MODE_NONE) return;
  const { x, y } = getPointerPos(ev);
  const dx = x - startX, dy = y - startY;

  if (dragMode === MODE_CREATE) {
    pendingRect.x = Math.min(startX, x);
    pendingRect.y = Math.min(startY, y);
    pendingRect.w = Math.abs(x - startX);
    pendingRect.h = Math.abs(y - startY);
  } else if (dragMode === MODE_MOVE) {
    pendingRect.x = origPending.x + dx;
    pendingRect.y = origPending.y + dy;
  } else {
    let x0 = origPending.x, y0 = origPending.y;
    let x1 = origPending.x + origPending.w, y1 = origPending.y + origPending.h;
    if (dragMode === MODE_NW || dragMode === MODE_W || dragMode === MODE_SW) x0 += dx;
    if (dragMode === MODE_NE || dragMode === MODE_E || dragMode === MODE_SE) x1 += dx;
    if (dragMode === MODE_NW || dragMode === MODE_N || dragMode === MODE_NE) y0 += dy;
    if (dragMode === MODE_SW || dragMode === MODE_S || dragMode === MODE_SE) y1 += dy;
    pendingRect.x = Math.min(x0, x1);
    pendingRect.y = Math.min(y0, y1);
    pendingRect.w = Math.abs(x1 - x0);
    pendingRect.h = Math.abs(y1 - y0);
  }
  drawOverlay();
});

ovCanvas.addEventListener("pointerup", () => {
  if (dragMode === MODE_CREATE && (pendingRect.w <= 2 || pendingRect.h <= 2)) {
    hasPending = false;
  }
  dragMode = MODE_NONE;
  drawOverlay();
});

function setTool(t) {
  currentTool = t;
  if (t !== TOOL_RED) lastHighlighter = t;
  if (hasPending) {
    pendingRect.tool = t;
    pendingRect.lineWidth = currentLineWidth;
  }
  ["tool-yellow", "tool-cyan", "tool-pink", "tool-red"].forEach((id, i) => {
    document.getElementById(id).classList.toggle("active", i === t);
  });
  drawOverlay();
}

function toggleTool() {
  if (currentTool === TOOL_RED) setTool(lastHighlighter);
  else setTool(TOOL_RED);
}

function cycleWidth() {
  if (currentLineWidth < 1.8) currentLineWidth = 2.5;
  else if (currentLineWidth < 3.0) currentLineWidth = 4.0;
  else if (currentLineWidth < 5.0) currentLineWidth = 6.0;
  else currentLineWidth = 1.5;

  if (hasPending && pendingRect.tool === TOOL_RED) pendingRect.lineWidth = currentLineWidth;
  for (const k of Object.keys(pageHighlights)) {
    for (const r of pageHighlights[k]) {
      if (r.tool === TOOL_RED) r.lineWidth = currentLineWidth;
    }
  }
  document.getElementById("btn-width").textContent = `太さ: ${currentLineWidth.toFixed(1)}pt`;
  drawOverlay();
}

function toggleFill() {
  redWhiteFill = !redWhiteFill;
  document.getElementById("btn-fill").textContent =
    redWhiteFill ? "赤枠: 白地/問題" : "赤枠: 透明/解答";
  drawOverlay();
}

function goPage(p) {
  if (!pdfDoc || p < 1 || p > totalPages) return;
  commitPending();
  currentPage = p;
  renderPage();
}

function setZoom(z) {
  zoomScale = Math.max(0.25, Math.min(4.0, z));
  renderPage();
}

function undoLast() {
  if (hasPending) {
    hasPending = false;
    dragMode = MODE_NONE;
  } else {
    const list = getPageList(currentPage);
    if (list.length > 0) list.pop();
  }
  drawOverlay();
}

async function savePdf(isFlat) {
  if (!pdfBytes || !pdfDoc) return;
  commitPending();
  setStatus(isFlat ? "印刷用PDFを作成中..." : "編集用PDFを作成中...");

  const { PDFDocument, rgb } = PDFLib;
  const outDoc = await PDFDocument.load(pdfBytes);
  const pages = outDoc.getPages();

  for (let i = 0; i < pages.length; i++) {
    const pNum = i + 1;
    const list = pageHighlights[pNum];
    if (!list || list.length === 0) continue;
    const pg = pages[i];
    const ph = pg.getHeight();

    for (const r of list) {
      const y = ph - (r.y + r.h);
      if (r.tool === TOOL_RED) {
        pg.drawRectangle({
          x: r.x, y, width: r.w, height: r.h,
          borderColor: rgb(0.9, 0, 0),
          borderWidth: r.lineWidth,
          color: redWhiteFill ? rgb(1, 1, 1) : undefined,
          opacity: redWhiteFill ? 1.0 : 0.0,
          borderOpacity: 1.0
        });
      } else if (r.tool === TOOL_CYAN) {
        pg.drawRectangle({
          x: r.x, y, width: r.w, height: r.h,
          color: rgb(0, 0.8, 1), opacity: 0.35
        });
      } else if (r.tool === TOOL_PINK) {
        pg.drawRectangle({
          x: r.x, y, width: r.w, height: r.h,
          color: rgb(1, 0.4, 0.8), opacity: 0.35
        });
      } else {
        pg.drawRectangle({
          x: r.x, y, width: r.w, height: r.h,
          color: rgb(1, 1, 0), opacity: 0.40
        });
      }
    }
  }

  const outBytes = await outDoc.save();
  const blob = new Blob([outBytes], { type: "application/pdf" });
  const fname = nextFileName(isFlat);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(`保存しました: ${fname}`);
}

document.getElementById("file-input").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  origFileName = stripExtAndNum(file.name);
  saveCounter = 1;
  pdfBytes = await file.arrayBuffer();
  pdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  totalPages = pdfDoc.numPages;
  currentPage = 1;
  pageHighlights = {};
  hasPending = false;
  dragMode = MODE_NONE;
  await renderPage();
  setStatus(`${file.name} (${totalPages}ページ)`);
});

document.getElementById("btn-save").onclick = () => savePdf(false);
document.getElementById("btn-flat").onclick = () => savePdf(true);
document.getElementById("btn-prev").onclick = () => goPage(currentPage - 1);
document.getElementById("btn-next").onclick = () => goPage(currentPage + 1);
document.getElementById("btn-zin").onclick = () => setZoom(zoomScale + 0.25);
document.getElementById("btn-zout").onclick = () => setZoom(zoomScale - 0.25);
document.getElementById("btn-zrst").onclick = () => setZoom(1.0);
document.getElementById("tool-yellow").onclick = () => setTool(TOOL_YELLOW);
document.getElementById("tool-cyan").onclick = () => setTool(TOOL_CYAN);
document.getElementById("tool-pink").onclick = () => setTool(TOOL_PINK);
document.getElementById("tool-red").onclick = () => setTool(TOOL_RED);
document.getElementById("btn-width").onclick = cycleWidth;
document.getElementById("btn-fill").onclick = toggleFill;
document.getElementById("btn-confirm").onclick = () => { commitPending(); drawOverlay(); };
document.getElementById("btn-del").onclick = () => { hasPending = false; dragMode = MODE_NONE; drawOverlay(); };
document.getElementById("btn-undo").onclick = undoLast;
document.getElementById("btn-clear").onclick = () => {
  hasPending = false;
  dragMode = MODE_NONE;
  pageHighlights = {};
  drawOverlay();
  setStatus("すべて消去しました");
};

window.addEventListener("keydown", (ev) => {
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod) {
    if (ev.key === "z" || ev.key === "Z") { ev.preventDefault(); undoLast(); }
    else if (ev.key === "s" || ev.key === "S") {
      ev.preventDefault();
      savePdf(ev.shiftKey);
    }
    return;
  }
  if (ev.key === "Enter" && hasPending) { ev.preventDefault(); commitPending(); drawOverlay(); }
  else if ((ev.key === "Escape" || ev.key === "Delete" || ev.key === "Backspace") && hasPending) {
    ev.preventDefault(); hasPending = false; dragMode = MODE_NONE; drawOverlay();
  }
  else if (ev.key === "ArrowLeft" || ev.key === "PageUp") { goPage(currentPage - 1); }
  else if (ev.key === "ArrowRight" || ev.key === "PageDown") { goPage(currentPage + 1); }
  else if (ev.key === "+" || ev.key === "=") { setZoom(zoomScale + 0.25); }
  else if (ev.key === "-") { setZoom(zoomScale - 0.25); }
  else if (ev.key === "0") { setZoom(1.0); }
  else if (ev.key === "1") { setTool(TOOL_YELLOW); }
  else if (ev.key === "2") { setTool(TOOL_CYAN); }
  else if (ev.key === "3") { setTool(TOOL_PINK); }
  else if (ev.key === "4") { setTool(TOOL_RED); }
  else if (ev.key === "Tab") { ev.preventDefault(); toggleTool(); }
  else if (ev.key === "w" || ev.key === "W") { cycleWidth(); }
  else if (ev.key === "f" || ev.key === "F") { toggleFill(); }
});
