import { jsPDF } from "jspdf";
import { ReportData, PhotoAttachment } from "../types";
import { getReportFileName, formatJudulLaporan, extractFormalDateForSignature } from "./dateFormatter";
import { printReportDocument } from "./printHelper";

export const MAX_PDF_SIZE_BYTES = 500 * 1024; // 500 KB (512,000 bytes)
const SAFE_TARGET_PDF_BYTES = 495 * 1024; // Safely under 500 KB

export interface PdfExportResult {
  fileSizeBytes: number;
  pageCount: number;
  compressed: boolean;
  fallbackPrinted?: boolean;
}

interface PhotoPreset {
  maxDimension: number;
  quality: number;
}

// Only attached photos are adaptively compressed — all text, headings, kop lines,
// captions, and footers stay 100% razor-sharp native vector PDF content.
const PHOTO_COMPRESSION_PRESETS: PhotoPreset[] = [
  { maxDimension: 1400, quality: 0.80 },
  { maxDimension: 1200, quality: 0.72 },
  { maxDimension: 1050, quality: 0.62 },
  { maxDimension: 900, quality: 0.54 },
  { maxDimension: 780, quality: 0.45 },
  { maxDimension: 660, quality: 0.36 },
  { maxDimension: 560, quality: 0.28 },
  { maxDimension: 480, quality: 0.22 },
  { maxDimension: 400, quality: 0.18 },
];

// A4 geometry in millimeters
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_TOP = 25;
const MARGIN_BOTTOM = 25;
const MARGIN_LEFT = 25;
const MARGIN_RIGHT = 20;
const CONTENT_W = PAGE_W - MARGIN_LEFT - MARGIN_RIGHT; // 165 mm
const CONTENT_BOTTOM_Y = PAGE_H - MARGIN_BOTTOM - 5; // 267 mm (leaves breathing room above footer)
const FOOTER_LINE_Y = PAGE_H - 19; // 278 mm

const BODY_FONT_PT = 10.5;
const BODY_LINE_H = 5.35; // ~1.44 line height in mm
const SECTION_INDENT = 4; // mm indent for sub-sections and body text
const PARA_FIRST_LINE_INDENT = 8; // mm

const KEMENSOS_LOGO_FALLBACK_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="455" height="510" viewBox="0 0 455 510.2">
<defs><clipPath id="clip1"><path d="M 0 331 L 440 331 L 440 510.199219 L 0 510.199219 Z M 0 331 "/></clipPath></defs>
<g id="surface1">
<path style="stroke:none;fill-rule:evenodd;fill:rgb(15.7%,29%,52.9%);fill-opacity:1;" d="M 12.722656 133.859375 C 62.632813 172.242188 108.160156 182.398438 143.222656 158.023438 C 118.410156 206.359375 112.933594 271.445313 126.789063 353.289063 C 121.570313 260.761719 74.683594 192.855469 12.722656 133.859375 Z M 91.746094 61.816406 C 114.371094 61.816406 132.816406 80.265625 132.816406 102.886719 C 132.816406 125.503906 114.371094 143.953125 91.746094 143.953125 C 69.132813 143.953125 50.683594 125.503906 50.683594 102.886719 C 50.683594 80.265625 69.132813 61.816406 91.746094 61.816406 Z"/>
<path style="stroke:none;fill-rule:evenodd;fill:rgb(0%,60%,20.4%);fill-opacity:1;" d="M 312.191406 42.3125 C 237.410156 83.753906 150.660156 155.960938 133.550781 264.519531 C 133.507813 261.273438 133.492188 258.019531 133.539063 254.753906 C 135.511719 124.046875 235.386719 44.980469 318.886719 -0.078125 L 312.195313 42.3125 Z M 135.53125 359.777344 C 146.585938 302.101563 202.128906 245.566406 316.714844 190.546875 L 370.472656 211.449219 C 271.078125 238.753906 181.734375 276.617188 135.53125 359.777344 Z M 135.53125 324.933594 C 152.789063 209.128906 307.421875 129.152344 374.453125 106.921875 L 455.089844 132.804688 C 260.304688 160.015625 190.949219 249.941406 135.53125 324.933594 Z M 133.585938 291.4375 C 152.691406 167.960938 267.976563 90.632813 384.410156 19.316406 L 364.496094 90.992188 C 249.078125 132.121094 172.019531 205.183594 133.585938 291.4375 Z"/>
<g clip-path="url(#clip1)" clip-rule="nonzero">
<path style="stroke:none;fill-rule:evenodd;fill:rgb(97.3%,76.6%,0.4%);fill-opacity:1;" d="M 0 331.601563 C 12.769531 363.601563 38.863281 386.878906 90.011719 386.878906 C 133.746094 386.878906 174.664063 363.601563 187.363281 331.601563 L 223.070313 331.601563 C 217.21875 334.132813 212.726563 338.234375 210.652344 342.574219 C 197.304688 370.503906 169.984375 393.839844 133.40625 400.839844 C 185.492188 400.714844 229.191406 371.011719 239.796875 331.601563 L 275.808594 331.601563 C 266.050781 338.234375 256.621094 347.675781 255.734375 353.261719 C 249.03125 395.527344 214.078125 422.078125 168.273438 432.65625 C 232.585938 431.511719 269.789063 398.589844 278.984375 353.867188 C 280.171875 348.089844 284.15625 337.214844 291.578125 331.601563 L 324.414063 331.601563 C 317.433594 337.046875 310.03125 344.335938 309.410156 352.585938 C 305.566406 403.855469 262.367188 446.027344 204.886719 456.191406 C 269.445313 454.007813 326.34375 412.09375 334.359375 358.222656 C 335.5625 350.152344 339.570313 339.339844 344.730469 331.601563 L 380.535156 331.601563 C 371.941406 337.128906 363.800781 344.628906 363.800781 351.210938 C 361.183594 406.324219 313.3125 459.789063 242.269531 480.144531 C 324.949219 474.097656 386.214844 416.460938 390.953125 353.3125 C 391.449219 346.734375 394.699219 339.351563 400.085938 331.601563 L 439.5625 331.601563 C 423.019531 339.117188 422.910156 346.355469 421.453125 353.730469 C 403.460938 445.085938 325.246094 510.15625 213.203125 510.15625 C 106.398438 510.15625 17.253906 432.726563 0 331.601563 Z"/>
</g>
</g>
</svg>`;

interface LoadedImageAsset {
  dataUrl: string;
  format: "JPEG" | "PNG";
  width: number;
  height: number;
}

/**
 * Normalize punctuation/unicode characters so built-in PDF WinAnsi fonts (Times/Helvetica)
 * never render garbled glyphs.
 */
function sanitizeText(raw: string): string {
  return (raw || "")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2015]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[\u2022\u2023\u25E6\u2043\u2219]/g, "-")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF]/g, "");
}

function splitParagraphs(raw: string): string[] {
  return sanitizeText(raw)
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = setTimeout(() => resolve(null), 3000);
    img.onload = () => {
      clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    img.src = src;
  });
}

async function prepareKemensosLogo(): Promise<LoadedImageAsset | null> {
  // Try static asset first, then inline SVG data URI fallback
  const sources = [
    "/logo-kemensos.svg",
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(KEMENSOS_LOGO_FALLBACK_SVG)}`,
  ];

  for (const src of sources) {
    const img = await loadImageElement(src);
    if (!img) continue;
    try {
      const targetW = 260;
      const targetH = 292;
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      // Solid white background so JPEG is compact and never shows black transparency
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return {
        dataUrl: canvas.toDataURL("image/jpeg", 0.88),
        format: "JPEG",
        width: targetW,
        height: targetH,
      };
    } catch {
      continue;
    }
  }
  return null;
}

async function prepareSignatureImage(signatureData?: string): Promise<LoadedImageAsset | null> {
  if (!signatureData) return null;
  const img = await loadImageElement(signatureData);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;
  try {
    const maxW = 480;
    const maxH = 180;
    const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
    const w = Math.max(1, Math.round(img.naturalWidth * ratio));
    const h = Math.max(1, Math.round(img.naturalHeight * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return {
      dataUrl: canvas.toDataURL("image/jpeg", 0.84),
      format: "JPEG",
      width: w,
      height: h,
    };
  } catch {
    return null;
  }
}

function encodePhotoElement(
  img: HTMLImageElement,
  preset: PhotoPreset
): LoadedImageAsset | null {
  try {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return null;
    const scale = Math.min(preset.maxDimension / Math.max(srcW, srcH), 1);
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return {
      dataUrl: canvas.toDataURL("image/jpeg", preset.quality),
      format: "JPEG",
      width: w,
      height: h,
    };
  } catch {
    return null;
  }
}

/**
 * Draw a single justified line of text across targetWidth (mm).
 * Preserves natural spacing for short lines or single-word lines.
 */
function drawJustifiedLine(
  pdf: jsPDF,
  line: string,
  x: number,
  y: number,
  targetWidth: number
): void {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    pdf.text(line.trim(), x, y);
    return;
  }
  const textWithoutSpaces = words.join("");
  const wordsWidth = pdf.getTextWidth(textWithoutSpaces);
  const gapCount = words.length - 1;
  const totalExtra = targetWidth - wordsWidth;
  // Guard against overly stretched gaps on awkward breaks
  const naturalSpace = pdf.getTextWidth(" ");
  if (totalExtra < 0 || totalExtra / gapCount > naturalSpace * 4.2) {
    pdf.text(line.trim(), x, y);
    return;
  }
  const spaceW = totalExtra / gapCount;
  let cursorX = x;
  for (let i = 0; i < words.length; i++) {
    pdf.text(words[i], cursorX, y);
    cursorX += pdf.getTextWidth(words[i]) + spaceW;
  }
}

/**
 * Word-wrap a paragraph allowing a distinct width for the first line (for first-line indent).
 */
function wrapParagraphWithIndent(
  pdf: jsPDF,
  text: string,
  firstLineWidth: number,
  restLineWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = "";
  let lineIndex = 0;

  for (const word of words) {
    const maxW = lineIndex === 0 ? firstLineWidth : restLineWidth;
    const candidate = current ? `${current} ${word}` : word;
    if (pdf.getTextWidth(candidate) <= maxW || !current) {
      current = candidate;
    } else {
      lines.push(current);
      lineIndex++;
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function buildVectorPdfDocument(
  data: ReportData,
  logoAsset: LoadedImageAsset | null,
  signatureAsset: LoadedImageAsset | null,
  photos: PhotoAttachment[],
  photoAssets: Array<LoadedImageAsset | null>
): jsPDF {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  let y = MARGIN_TOP;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > CONTENT_BOTTOM_Y) {
      pdf.addPage("a4", "portrait");
      y = MARGIN_TOP;
    }
  };

  // --- 1. OFFICIAL KEMENSOS RI LETTERHEAD (Vector text + crisp logo + double border) ---
  const logoW = 19;
  const logoH = 21.3;
  const logoX = MARGIN_LEFT + 1;
  const logoY = y - 1;
  if (logoAsset) {
    pdf.addImage(logoAsset.dataUrl, logoAsset.format, logoX, logoY, logoW, logoH, "logo_kemensos", "FAST");
  }

  const kopTextLeft = MARGIN_LEFT + logoW + 4;
  const kopTextW = CONTENT_W - logoW - 4;
  const kopCenterX = kopTextLeft + kopTextW / 2;

  pdf.setTextColor(0, 0, 0);
  pdf.setFont("times", "bold");
  pdf.setFontSize(11);
  pdf.text("KEMENTERIAN SOSIAL REPUBLIK INDONESIA", kopCenterX, y + 4.2, { align: "center" });

  pdf.setFontSize(9.5);
  pdf.text("DIREKTORAT JENDERAL PERLINDUNGAN DAN JAMINAN SOSIAL", kopCenterX, y + 9.2, { align: "center" });

  pdf.setFontSize(8.5);
  pdf.text("DIREKTORAT PERLINDUNGAN SOSIAL NON KEBENCANAAN", kopCenterX, y + 13.7, { align: "center" });

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.2);
  pdf.setTextColor(45, 55, 72);
  pdf.text(
    "Jl. Salemba Raya No. 28 Jakarta Pusat 10430 Telp. (021) 3103591 http://www.kemsos.go.id",
    kopCenterX,
    y + 18.0,
    { align: "center" }
  );

  y += 22.8;
  // Double horizontal rule
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.75);
  pdf.line(MARGIN_LEFT, y, MARGIN_LEFT + CONTENT_W, y);
  pdf.setLineWidth(0.25);
  pdf.line(MARGIN_LEFT, y + 1.15, MARGIN_LEFT + CONTENT_W, y + 1.15);
  y += 7.5;

  // --- 2. TITLE BLOCK ---
  const centerX = MARGIN_LEFT + CONTENT_W / 2;
  pdf.setTextColor(0, 0, 0);
  pdf.setFont("times", "bold");
  pdf.setFontSize(12.5);
  pdf.text("LAPORAN", centerX, y, { align: "center" });
  y += 5.2;

  pdf.setFontSize(10);
  pdf.text("TENTANG", centerX, y, { align: "center" });
  y += 5.4;

  const judulLaporan = sanitizeText(formatJudulLaporan(data.rencanaAksi)).toUpperCase();
  pdf.setFontSize(11);
  const titleLines: string[] = pdf.splitTextToSize(judulLaporan, CONTENT_W - 10);
  titleLines.forEach((line) => {
    pdf.text(line, centerX, y, { align: "center" });
    y += 5.0;
  });
  y += 4.5;

  // --- 3. VECTOR TEXT HELPERS ---
  const drawSectionHeading = (title: string, extraSpaceTop = 3.8, isFirstBlock = false) => {
    if (!isFirstBlock) {
      // Prevent orphaned headings: need heading + ~2 lines of content below
      ensureSpace(extraSpaceTop + 18);
      y += extraSpaceTop;
    }
    pdf.setTextColor(0, 0, 0);
    pdf.setFont("times", "bold");
    pdf.setFontSize(11);
    pdf.text(sanitizeText(title).toUpperCase(), MARGIN_LEFT, y);
    y += 5.6;
  };

  const drawSubHeading = (title: string, isFirstSub = false) => {
    if (!isFirstSub) {
      ensureSpace(16);
      y += 2.2;
    }
    pdf.setTextColor(0, 0, 0);
    pdf.setFont("times", "bold");
    pdf.setFontSize(BODY_FONT_PT);
    pdf.text(sanitizeText(title), MARGIN_LEFT + SECTION_INDENT, y);
    y += 5.1;
  };

  const drawNarrativeParagraphs = (rawText: string) => {
    const paragraphs = splitParagraphs(rawText);
    if (paragraphs.length === 0) return;

    pdf.setTextColor(0, 0, 0);
    pdf.setFont("times", "normal");
    pdf.setFontSize(BODY_FONT_PT);

    const baseX = MARGIN_LEFT + SECTION_INDENT;
    const baseW = CONTENT_W - SECTION_INDENT;
    const firstW = baseW - PARA_FIRST_LINE_INDENT;

    paragraphs.forEach((para) => {
      const lines = wrapParagraphWithIndent(pdf, para, firstW, baseW);
      lines.forEach((line, idx) => {
        ensureSpace(BODY_LINE_H + 0.5);
        const lineX = idx === 0 ? baseX + PARA_FIRST_LINE_INDENT : baseX;
        const targetW = idx === 0 ? firstW : baseW;
        const isLastLine = idx === lines.length - 1;
        if (isLastLine) {
          pdf.text(line, lineX, y);
        } else {
          drawJustifiedLine(pdf, line, lineX, y, targetW);
        }
        y += BODY_LINE_H;
      });
      y += 1.8; // clean paragraph gap
    });
  };

  const drawDasarItems = (rawText: string) => {
    const items = splitParagraphs(rawText);
    if (items.length === 0) return;

    pdf.setTextColor(0, 0, 0);
    pdf.setFont("times", "normal");
    pdf.setFontSize(BODY_FONT_PT);

    const baseX = MARGIN_LEFT + SECTION_INDENT;
    const baseW = CONTENT_W - SECTION_INDENT;
    const hangingOffset = 5.5;

    items.forEach((item) => {
      const match = /^([a-zA-Z0-9]+\.)\s+(.+)$/.exec(item);
      if (match) {
        const label = match[1];
        const body = match[2];
        const textW = baseW - hangingOffset;
        const lines: string[] = pdf.splitTextToSize(body, textW);
        lines.forEach((line, idx) => {
          ensureSpace(BODY_LINE_H + 0.4);
          if (idx === 0) {
            pdf.text(label, baseX, y);
          }
          const isLastLine = idx === lines.length - 1;
          if (isLastLine) {
            pdf.text(line, baseX + hangingOffset, y);
          } else {
            drawJustifiedLine(pdf, line, baseX + hangingOffset, y, textW);
          }
          y += BODY_LINE_H;
        });
      } else {
        const lines: string[] = pdf.splitTextToSize(item, baseW);
        lines.forEach((line) => {
          ensureSpace(BODY_LINE_H + 0.4);
          pdf.text(line, baseX, y);
          y += BODY_LINE_H;
        });
      }
      y += 1.1;
    });
  };

  // --- 4. REPORT BODY SECTIONS ---
  drawSectionHeading("A. PENDAHULUAN", 0, true);
  drawSubHeading("1. Umum", true);
  drawNarrativeParagraphs(data.pendahuluan.umum);

  drawSubHeading("2. Maksud dan Tujuan");
  drawNarrativeParagraphs(data.pendahuluan.maksudDanTujuan);

  drawSubHeading("3. Ruang Lingkup");
  drawNarrativeParagraphs(data.pendahuluan.ruangLingkup);

  drawSubHeading("4. Dasar");
  drawDasarItems(data.pendahuluan.dasar);

  drawSectionHeading("B. KEGIATAN YANG DILAKSANAKAN");
  drawNarrativeParagraphs(data.kegiatanLaksana);

  drawSectionHeading("C. HASIL YANG DICAPAI");
  drawNarrativeParagraphs(data.hasilDicapai);

  drawSectionHeading("D. SIMPULAN DAN SARAN");
  drawSubHeading("1. Kesimpulan", true);
  drawNarrativeParagraphs(data.simpulanDanSaran.kesimpulan);

  drawSubHeading("2. Saran");
  drawNarrativeParagraphs(data.simpulanDanSaran.saran);

  drawSectionHeading("E. PENUTUP");
  drawNarrativeParagraphs(data.penutup);

  // --- 5. SIGNATURE BLOCK (atomic, never split across pages) ---
  const sigBlockHeight = 48;
  ensureSpace(sigBlockHeight + 6);
  y += 6;

  const sigX = MARGIN_LEFT + CONTENT_W * 0.48;
  const sigW = CONTENT_W * 0.52;
  const signatureDate = sanitizeText(
    extractFormalDateForSignature(data.waktuPelaksanaan, data.tanggalPembuatan)
  );
  const tempat = sanitizeText(data.tempatPembuatan || "Jakarta");
  const jabatan = sanitizeText(data.jabatan || "Pelapor").toUpperCase();
  const nama = sanitizeText(data.nama || "-").toUpperCase();
  const nip = sanitizeText(data.nip || "-");

  pdf.setTextColor(0, 0, 0);
  pdf.setFont("times", "normal");
  pdf.setFontSize(BODY_FONT_PT);
  pdf.text(`${tempat}, ${signatureDate}`, sigX, y);
  y += 4.8;

  pdf.setFont("times", "bold");
  pdf.setFontSize(9.5);
  const jabatanLines: string[] = pdf.splitTextToSize(jabatan, sigW);
  jabatanLines.forEach((line) => {
    pdf.text(line, sigX, y);
    y += 4.2;
  });

  const sigImgAreaH = 19;
  if (signatureAsset) {
    const maxSigW = 46;
    const maxSigH = sigImgAreaH - 2;
    const ratio = Math.min(maxSigW / signatureAsset.width, maxSigH / signatureAsset.height);
    const drawW = signatureAsset.width * ratio;
    const drawH = signatureAsset.height * ratio;
    pdf.addImage(
      signatureAsset.dataUrl,
      signatureAsset.format,
      sigX,
      y + (sigImgAreaH - drawH) / 2,
      drawW,
      drawH,
      "ttd_petugas",
      "FAST"
    );
  }
  y += sigImgAreaH + 1;

  // Name with underline & NIP
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.4);
  pdf.line(sigX, y, sigX + Math.min(62, sigW), y);
  y += 4.5;

  pdf.setFont("times", "bold");
  pdf.setFontSize(BODY_FONT_PT);
  pdf.text(nama, sigX, y);
  const nameWidth = pdf.getTextWidth(nama);
  pdf.setLineWidth(0.3);
  pdf.line(sigX, y + 0.8, sigX + nameWidth, y + 0.8);
  y += 4.5;

  pdf.setFont("times", "normal");
  pdf.setFontSize(9.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(`NIP. ${nip}`, sigX, y);

  // --- 6. DEDICATED PHOTO ATTACHMENT PAGES (max 2 photos per page) ---
  if (photos.length > 0) {
    const photosPerPage = 2;
    for (let i = 0; i < photos.length; i += photosPerPage) {
      pdf.addPage("a4", "portrait");
      let py = MARGIN_TOP;
      const isFirstPhotoPage = i === 0;

      pdf.setTextColor(0, 0, 0);
      pdf.setFont("times", "bold");
      pdf.setFontSize(11.5);
      pdf.text(
        isFirstPhotoPage
          ? "LAMPIRAN: DOKUMENTASI FOTO KEGIATAN"
          : "LAMPIRAN: DOKUMENTASI FOTO KEGIATAN (LANJUTAN)",
        centerX,
        py + 2,
        { align: "center" }
      );
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.45);
      pdf.line(centerX - 18, py + 4.8, centerX + 18, py + 4.8);
      py += 13;

      const batch = photos.slice(i, i + photosPerPage);
      batch.forEach((photo, batchIdx) => {
        const asset = photoAssets[i + batchIdx];
        const cardH = 104;
        const cardPadding = 4.5;

        // Clean light frame
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.3);
        pdf.roundedRect(MARGIN_LEFT, py, CONTENT_W, cardH, 2, 2, "FD");

        const captionText = sanitizeText(`Foto ${i + batchIdx + 1}: ${photo.caption || photo.fileName}`);
        pdf.setFont("helvetica", "italic");
        pdf.setFontSize(9);
        const capLines: string[] = pdf.splitTextToSize(captionText, CONTENT_W - 14);
        const capBlockH = Math.min(capLines.length, 3) * 4.2 + 2;

        const imgAreaX = MARGIN_LEFT + cardPadding;
        const imgAreaY = py + cardPadding;
        const imgAreaW = CONTENT_W - cardPadding * 2;
        const imgAreaH = cardH - cardPadding * 2 - capBlockH - 2;

        if (asset && asset.width > 0 && asset.height > 0) {
          const ratio = Math.min(imgAreaW / asset.width, imgAreaH / asset.height);
          const drawW = asset.width * ratio;
          const drawH = asset.height * ratio;
          const drawX = imgAreaX + (imgAreaW - drawW) / 2;
          const drawY = imgAreaY + (imgAreaH - drawH) / 2;

          pdf.setFillColor(255, 255, 255);
          pdf.rect(drawX - 0.5, drawY - 0.5, drawW + 1, drawH + 1, "F");
          pdf.addImage(asset.dataUrl, asset.format, drawX, drawY, drawW, drawH, `foto_${i + batchIdx}`, "FAST");
        }

        // Caption centered at bottom of card
        pdf.setTextColor(30, 41, 59);
        let cy = py + cardH - cardPadding - (Math.min(capLines.length, 3) - 1) * 4.2;
        capLines.slice(0, 3).forEach((line) => {
          pdf.text(line, centerX, cy, { align: "center" });
          cy += 4.2;
        });

        py += cardH + 9;
      });
    }
  }

  // --- 7. VECTOR FOOTER ON EVERY PAGE ---
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineWidth(0.2);
    pdf.line(MARGIN_LEFT, FOOTER_LINE_Y, MARGIN_LEFT + CONTENT_W, FOOTER_LINE_Y);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    pdf.text("Laporan Realisasi Rencana Hasil Kerja (RHK)", MARGIN_LEFT, FOOTER_LINE_Y + 4.4);
    pdf.text(`Halaman ${p} dari ${totalPages}`, MARGIN_LEFT + CONTENT_W, FOOTER_LINE_Y + 4.4, { align: "right" });
  }

  return pdf;
}

/**
 * Downloads a razor-sharp, native-vector multi-page A4 PDF report:
 * 1. ALL text, letterhead typography, double rules, headings, signature labels, captions,
 *    and footers are crisp native PDF vectors — NEVER pixelated at any zoom level.
 * 2. Exact A4 margins (2.5cm Top, 2.5cm Bottom, 2.5cm Left, 2.0cm Right) on every page.
 * 3. Smart pagination with orphan-heading prevention & atomic signature block.
 * 4. Dedicated photo attachment sheets (max 2 per page) with photo-only adaptive compression
 *    so the final PDF fits comfortably under 500 KB while text stays 100% razor-sharp.
 */
export async function downloadDirectPdf(
  data: ReportData,
  photos: PhotoAttachment[] = [],
  maxPdfBytes: number = SAFE_TARGET_PDF_BYTES
): Promise<PdfExportResult> {
  const fileName = `${getReportFileName(data)}.pdf`;

  try {
    // Load static image assets in parallel
    const [logoAsset, signatureAsset, loadedPhotos] = await Promise.all([
      prepareKemensosLogo(),
      prepareSignatureImage(data.signatureData),
      Promise.all(photos.map((p) => loadImageElement(p.base64Data))),
    ]);

    // If there are no photos, one single pass creates an ultra-sharp ~25-45 KB PDF!
    if (photos.length === 0) {
      const pdf = buildVectorPdfDocument(data, logoAsset, signatureAsset, [], []);
      const byteLength = pdf.output("arraybuffer").byteLength;
      const pageCount = pdf.getNumberOfPages();
      pdf.save(fileName);
      return {
        fileSizeBytes: byteLength,
        pageCount,
        compressed: false,
      };
    }

    // With photos: step ONLY through photo compression presets until total PDF <= 495 KB
    let bestPdf: jsPDF | null = null;
    let bestSize = Infinity;
    let usedCompression = false;

    for (let i = 0; i < PHOTO_COMPRESSION_PRESETS.length; i++) {
      const preset = PHOTO_COMPRESSION_PRESETS[i];
      const photoAssets = loadedPhotos.map((img) => (img ? encodePhotoElement(img, preset) : null));
      const pdf = buildVectorPdfDocument(data, logoAsset, signatureAsset, photos, photoAssets);
      const byteLength = pdf.output("arraybuffer").byteLength;

      if (byteLength < bestSize) {
        bestPdf = pdf;
        bestSize = byteLength;
        usedCompression = i > 0;
      }
      if (byteLength <= maxPdfBytes) {
        bestPdf = pdf;
        bestSize = byteLength;
        usedCompression = i > 0;
        break;
      }
    }

    if (!bestPdf) {
      throw new Error("Gagal membuat dokumen PDF.");
    }

    const pageCount = bestPdf.getNumberOfPages();
    bestPdf.save(fileName);
    return {
      fileSizeBytes: bestSize,
      pageCount,
      compressed: usedCompression,
    };
  } catch (err) {
    console.error("Vector PDF generation encountered an error:", err);
    printReportDocument(data, photos);
    return { fileSizeBytes: 0, pageCount: 1, compressed: false, fallbackPrinted: true };
  }
}
