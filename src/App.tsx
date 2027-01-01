import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  FileText, 
  Sparkles, 
  Trash2, 
  Check, 
  Download, 
  Printer, 
  ChevronRight, 
  RotateCcw, 
  UploadCloud, 
  FileSignature, 
  Layers, 
  Briefcase,
  Calendar,
  MapPin,
  RefreshCw,
  Camera,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Image as ImageIcon,
  FileUp,
  Paperclip,
  Sun,
  Moon,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { ReportData, PhotoAttachment, GenerationInput, SuratTugasAttachment } from "./types";
import { JOB_TEMPLATES, JobTemplate } from "./data/templates";
import { PKH_RHK_OPTIONS } from "./data/pkhOptions";
import { A4Preview } from "./components/A4Preview";
import { exportToWord } from "./utils/wordGenerator";
import { ProfileSignatureCard } from "./components/ProfileSignatureCard";
import { formatIndonesianDateRange, getReportFileName, extractFormalDateForSignature } from "./utils/dateFormatter";
import { printReportDocument } from "./utils/printHelper";
import { downloadDirectPdf } from "./utils/pdfGenerator";
import { compressImageFile, formatFileSize, SAFE_TARGET_IMAGE_BYTES } from "./utils/imageCompressor";

export const OFFICIAL_DASAR_TEXT = () => {
  return `a. Undang-Undang Nomor 11 Tahun 2009 tentang Kesejahteraan Sosial.\nb. Peraturan Menteri Sosial Republik Indonesia Nomor 8 Tahun 2026 tentang Program Keluarga Harapan.\nc. Keputusan Direktur Jenderal Perlindungan dan Jaminan Sosial Nomor 20/3/HK.01/3/2025.`;
};

export default function App() {
  // Navigation / Workflow State: 1. details -> 2. photos -> 3. report
  const [currentStep, setCurrentStep] = useState<"details" | "photos" | "report">("details");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPdfDownloading, setIsPdfDownloading] = useState(false);
  const [genStep, setGenStep] = useState(1);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [theme, setTheme] = useState<"day" | "night">(() => {
    try {
      return localStorage.getItem("pkh_theme") === "night" ? "night" : "day";
    } catch {
      return "day";
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("pkh_theme", theme);
    } catch {}
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "night" ? "#0b1120" : "#ffffff");
    }
  }, [theme]);

  // Form Input States
  const [inputs, setInputs] = useState<GenerationInput>({
    nama: "",
    nip: "",
    jabatan: "",
    unitKerja: "",
    rhkUtama: "",
    ringkasanKegiatan: "",
    targetWaktu: "Bulanan",
    peranInstansi: "",
    tempatPembuatan: "Jakarta",
    tanggalPembuatan: "",
    rencanaAksi: "",
    waktuPelaksanaan: "",
    tempatPelaksanaan: "",
    pihakTerlibat: "",
    kopTipe: "kemensos",
    kopKementerian: "",
    kopEselon1: "",
    kopEselon2: "",
    kopAlamat: "",
    kopTelepon: "",
    kopWebsite: "",
    hasSuratTugas: false,
    suratTugasNomor: "",
    suratTugasPemberi: "",
    suratTugasTanggal: "",
    suratTugasPerihal: "",
    suratTugasCatatan: "",
    suratTugasFile: null,
  });

  // Generated Report Data
  const [report, setReport] = useState<ReportData | null>(null);

  // Uploaded Photos State
  const [photos, setPhotos] = useState<PhotoAttachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressingPhotos, setIsCompressingPhotos] = useState(false);
  const [isProcessingSuratTugas, setIsProcessingSuratTugas] = useState(false);
  const [isSuratTugasOpen, setIsSuratTugasOpen] = useState(false);
  const [suratTugasError, setSuratTugasError] = useState<string | null>(null);
  const [lastPdfInfo, setLastPdfInfo] = useState<{ fileSizeBytes: number; pageCount: number } | null>(null);

  // PKH Interactive Options State
  const [activePkhRhkId, setActivePkhRhkId] = useState<number | null>(null);

  // Saved input history for quick reuse (Tempat Pelaksanaan & Pihak yang Terlibat)
  const MAX_HISTORY_ITEMS = 12;
  const loadHistoryList = (key: string): string[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, MAX_HISTORY_ITEMS)
        : [];
    } catch {
      return [];
    }
  };
  const [tempatHistory, setTempatHistory] = useState<string[]>(() => loadHistoryList("pkh_history_tempat"));
  const [pihakHistory, setPihakHistory] = useState<string[]>(() => loadHistoryList("pkh_history_pihak"));

  const saveFieldHistory = (tempat: string, pihak: string) => {
    const cleanTempat = tempat.trim();
    const cleanPihak = pihak.trim();

    if (cleanTempat) {
      setTempatHistory((prev) => {
        const next = [
          cleanTempat,
          ...prev.filter((item) => item.toLowerCase() !== cleanTempat.toLowerCase()),
        ].slice(0, MAX_HISTORY_ITEMS);
        try {
          localStorage.setItem("pkh_history_tempat", JSON.stringify(next));
        } catch {}
        return next;
      });
    }

    if (cleanPihak) {
      setPihakHistory((prev) => {
        const next = [
          cleanPihak,
          ...prev.filter((item) => item.toLowerCase() !== cleanPihak.toLowerCase()),
        ].slice(0, MAX_HISTORY_ITEMS);
        try {
          localStorage.setItem("pkh_history_pihak", JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  };

  const removeHistoryItem = (kind: "tempat" | "pihak", target: string) => {
    const storageKey = kind === "tempat" ? "pkh_history_tempat" : "pkh_history_pihak";
    const setter = kind === "tempat" ? setTempatHistory : setPihakHistory;
    setter((prev) => {
      const next = prev.filter((item) => item !== target);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Date select helper states
  const [inputsStartDate, setInputsStartDate] = useState("");
  const [inputsEndDate, setInputsEndDate] = useState("");

  // Populate helper: set date automatically on mount to today's date
  useEffect(() => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    const todayIso = `${yyyy}-${mm}-${dd}`;
    
    setInputsStartDate(todayIso);
    const formatted = formatIndonesianDateRange(todayIso);
    setInputs((prev) => ({
      ...prev,
      waktuPelaksanaan: prev.waktuPelaksanaan || formatted,
      tanggalPembuatan: extractFormalDateForSignature(prev.waktuPelaksanaan || formatted),
    }));
  }, []);

  // Prepopulate from templates
  const handleApplyTemplate = (temp: JobTemplate) => {
    setInputs((prev) => {
      const effectiveWaktu = prev.waktuPelaksanaan || (inputsStartDate ? formatIndonesianDateRange(inputsStartDate, inputsEndDate) : "");
      return {
        ...prev,
        jabatan: temp.title,
        rhkUtama: temp.rhkUtama,
        ringkasanKegiatan: temp.ringkasanKegiatan,
        peranInstansi: temp.peranInstansi,
        unitKerja: temp.unitKerja,
        rencanaAksi: temp.rencanaAksi,
        waktuPelaksanaan: effectiveWaktu,
        tanggalPembuatan: extractFormalDateForSignature(effectiveWaktu),
        tempatPelaksanaan: temp.tempatPelaksanaan,
        pihakTerlibat: temp.pihakTerlibat,
        kopTipe: "kemensos",
      };
    });

    // Detect and sync PKH active RHK ID for the dynamic selectors
    if (temp.title.includes("RHK 1")) setActivePkhRhkId(1);
    else if (temp.title.includes("RHK 2")) setActivePkhRhkId(2);
    else if (temp.title.includes("RHK 3")) setActivePkhRhkId(3);
    else if (temp.title.includes("RHK 4")) setActivePkhRhkId(4);
    else if (temp.title.includes("RHK 5")) setActivePkhRhkId(5);
    else if (temp.title.includes("RHK 6")) setActivePkhRhkId(6);
    else if (temp.title.includes("RHK 7")) setActivePkhRhkId(7);
    else if (temp.title.includes("RHK 8")) setActivePkhRhkId(8);
    else if (temp.title.includes("RHK 9")) setActivePkhRhkId(9);
    else setActivePkhRhkId(null);
  };

  // Sync profile settings saved locally
  const handleApplyProfile = (profile: Partial<GenerationInput> & { signatureData?: string }) => {
    setInputs((prev) => ({
      ...prev,
      nama: profile.nama !== undefined ? profile.nama : prev.nama,
      nip: profile.nip !== undefined ? profile.nip : prev.nip,
      jabatan: profile.jabatan !== undefined ? profile.jabatan : prev.jabatan,
      unitKerja: profile.unitKerja !== undefined ? profile.unitKerja : prev.unitKerja,
      tempatPembuatan: profile.tempatPembuatan !== undefined ? profile.tempatPembuatan : prev.tempatPembuatan,
      signatureData: profile.signatureData !== undefined ? profile.signatureData : prev.signatureData
    }));
  };

  // Drag and Drop Photo Handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleProcessFiles = async (files: FileList) => {
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (imageFiles.length === 0) return;

    setIsCompressingPhotos(true);
    try {
      const processed: PhotoAttachment[] = [];
      for (const file of imageFiles) {
        try {
          const result = await compressImageFile(file, SAFE_TARGET_IMAGE_BYTES);
          processed.push({
            id: crypto.randomUUID(),
            base64Data: result.base64Data,
            fileName: file.name,
            caption: `Dokumentasi pelaksanaan ${inputs.rencanaAksi ? inputs.rencanaAksi.substring(0, 50) : (inputs.jabatan || "kegiatan")} - Foto ${photos.length + processed.length + 1}`,
            originalSize: result.originalSize,
            compressedSize: result.compressedSize,
          });
        } catch (err) {
          console.error(`Gagal mengompresi gambar ${file.name}:`, err);
        }
      }

      if (processed.length > 0) {
        setPhotos((prev) => [...prev, ...processed]);
        setLastPdfInfo(null);
      }
    } finally {
      setIsCompressingPhotos(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) {
      void handleProcessFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void handleProcessFiles(e.target.files);
    }
    e.target.value = "";
  };

  const handleDeletePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setLastPdfInfo(null);
  };

  const handleUpdateCaption = (id: string, text: string) => {
    setPhotos((prev) =>
      prev.map((p) => (p.id === id ? { ...p, caption: text } : p))
    );
  };

  // Surat Tugas Kemensos file upload handler (PDF or Image for deep AI reading)
  const handleSuratTugasFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setSuratTugasError(null);
    const allowedTypes = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      setSuratTugasError("Format berkas harus PDF, JPG, PNG, atau WebP.");
      return;
    }

    const maxBytes = 8 * 1024 * 1024; // 8 MB
    if (file.size > maxBytes) {
      setSuratTugasError("Ukuran berkas Surat Tugas maksimal 8 MB.");
      return;
    }

    setIsProcessingSuratTugas(true);
    try {
      let base64Data = "";
      let mimeType = file.type.toLowerCase() === "image/jpg" ? "image/jpeg" : file.type.toLowerCase();
      let finalSize = file.size;

      // Keep PDFs intact; gently resize large images (> 1.5 MB) for faster upload & AI processing
      if (mimeType.startsWith("image/") && file.size > 1.5 * 1024 * 1024) {
        const compressed = await compressImageFile(file, 1.2 * 1024 * 1024);
        base64Data = compressed.base64Data;
        mimeType = "image/jpeg";
        finalSize = compressed.compressedSize;
      } else {
        base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Gagal membaca berkas Surat Tugas."));
          reader.readAsDataURL(file);
        });
      }

      const attachment: SuratTugasAttachment = {
        fileName: file.name,
        mimeType,
        base64Data,
        fileSize: finalSize,
      };

      setInputs((prev) => ({
        ...prev,
        hasSuratTugas: true,
        suratTugasFile: attachment,
      }));
    } catch (err: any) {
      setSuratTugasError(err?.message || "Gagal memproses berkas Surat Tugas.");
    } finally {
      setIsProcessingSuratTugas(false);
    }
  };

  const handleRemoveSuratTugasFile = () => {
    setSuratTugasError(null);
    setInputs((prev) => ({
      ...prev,
      suratTugasFile: null,
      hasSuratTugas: Boolean(prev.suratTugasNomor || prev.suratTugasPemberi || prev.suratTugasCatatan),
    }));
  };

  // Validate Step 1 before moving to Step 2
  const handleProceedToPhotos = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputs.jabatan || !inputs.rhkUtama || !inputs.ringkasanKegiatan || !inputs.rencanaAksi || !inputs.waktuPelaksanaan || !inputs.tempatPelaksanaan || !inputs.pihakTerlibat) {
      setErrorStatus("Harap lengkapi Jabatan, RHK Utama, Rencana Aksi, Ringkasan Kegiatan, Waktu, Tempat, dan Pihak Terlibat.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    saveFieldHistory(inputs.tempatPelaksanaan, inputs.pihakTerlibat);
    setErrorStatus(null);
    setCurrentStep("photos");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Submit complete generation and open report view (without individual bab editing)
  const handleGenerateReport = async () => {
    if (!inputs.jabatan || !inputs.rhkUtama || !inputs.ringkasanKegiatan || !inputs.rencanaAksi || !inputs.waktuPelaksanaan || !inputs.tempatPelaksanaan || !inputs.pihakTerlibat) {
      setErrorStatus("Harap lengkapi detail kegiatan terlebih dahulu.");
      setCurrentStep("details");
      return;
    }

    saveFieldHistory(inputs.tempatPelaksanaan, inputs.pihakTerlibat);

    setErrorStatus(null);
    setIsGenerating(true);
    setGenStep(1);

    const timer1 = setTimeout(() => setGenStep(2), 1500);
    const timer2 = setTimeout(() => setGenStep(3), 3000);
    const timer3 = setTimeout(() => setGenStep(4), 4500);

    const hasAnySuratTugas = Boolean(
      inputs.suratTugasFile ||
      inputs.hasSuratTugas ||
      inputs.suratTugasNomor ||
      inputs.suratTugasCatatan
    );

    const payload = {
      ...inputs,
      kopTipe: "kemensos",
      hasSuratTugas: hasAnySuratTugas,
    };

    try {
      const response = await fetch("/api/report/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const rawText = await response.text();
      let reportJson: any = {};
      try {
        reportJson = rawText ? JSON.parse(rawText) : {};
      } catch {
        reportJson = {};
      }

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error(
            "Endpoint server AI (/api/report/generate) tidak ditemukan (404). Jika deploy di Vercel, pastikan folder api/ dan vercel.json sudah di-push ke GitHub lalu redeploy."
          );
        }
        if (response.status === 413) {
          throw new Error(reportJson?.error || "Ukuran berkas lampiran Surat Tugas terlalu besar. Coba gunakan berkas di bawah 4 MB.");
        }
        if (response.status === 502 || response.status === 504) {
          throw new Error(reportJson?.error || "Waktu tunggu server AI habis. Mohon coba klik Buat Laporan sekali lagi.");
        }
        throw new Error(reportJson?.error || `Gagal menyusun laporan menggunakan AI (kode ${response.status}).`);
      }

      if (!reportJson || !reportJson.pendahuluan) {
        throw new Error("Respons AI tidak lengkap. Silakan coba kembali.");
      }

      const hasUploadedSuratTugasFile = Boolean(inputs.suratTugasFile);
      const sanitizeExtracted = (val: unknown): string => {
        if (typeof val !== "string") return "";
        const cleaned = val.trim();
        if (!cleaned || cleaned === "-" || /^(tidak ada|kosong|none|null|n\/a)$/i.test(cleaned)) {
          return "";
        }
        return cleaned;
      };

      const extracted = hasUploadedSuratTugasFile && reportJson.extractedSuratTugas
        ? {
            nomor: sanitizeExtracted(reportJson.extractedSuratTugas.nomor),
            pemberi: sanitizeExtracted(reportJson.extractedSuratTugas.pemberi),
            tanggal: sanitizeExtracted(reportJson.extractedSuratTugas.tanggal),
            perihal: sanitizeExtracted(reportJson.extractedSuratTugas.perihal),
            ringkasanArahan: sanitizeExtracted(reportJson.extractedSuratTugas.ringkasanArahan),
          }
        : undefined;

      const resolvedNomor = inputs.suratTugasNomor?.trim() || extracted?.nomor || "";
      const resolvedPemberi = inputs.suratTugasPemberi?.trim() || extracted?.pemberi || "";
      const resolvedTanggal = inputs.suratTugasTanggal?.trim() || extracted?.tanggal || "";
      const resolvedPerihal = inputs.suratTugasPerihal?.trim() || extracted?.perihal || "";

      const exactDasar = OFFICIAL_DASAR_TEXT();

      // Only auto-fill Surat Tugas metadata when an actual Surat Tugas file was uploaded
      if (hasUploadedSuratTugasFile && extracted && (extracted.nomor || extracted.pemberi || extracted.tanggal || extracted.perihal)) {
        setInputs((prev) => ({
          ...prev,
          suratTugasNomor: prev.suratTugasNomor || extracted.nomor || "",
          suratTugasPemberi: prev.suratTugasPemberi || extracted.pemberi || "",
          suratTugasTanggal: prev.suratTugasTanggal || extracted.tanggal || "",
          suratTugasPerihal: prev.suratTugasPerihal || extracted.perihal || "",
        }));
      }

      const fullReport: ReportData = {
        ...inputs,
        kopTipe: "kemensos",
        hasSuratTugas: Boolean(hasAnySuratTugas && resolvedNomor),
        suratTugasNomor: resolvedNomor,
        suratTugasPemberi: resolvedPemberi,
        suratTugasTanggal: resolvedTanggal,
        suratTugasPerihal: resolvedPerihal,
        suratTugasFileName: inputs.suratTugasFile?.fileName,
        extractedSuratTugas: extracted,
        pendahuluan: {
          ...reportJson.pendahuluan,
          dasar: exactDasar,
        },
        kegiatanLaksana: reportJson.kegiatanLaksana,
        hasilDicapai: reportJson.hasilDicapai,
        simpulanDanSaran: reportJson.simpulanDanSaran,
        penutup: reportJson.penutup,
      };

      setReport(fullReport);
      setCurrentStep("report");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      console.error("Error generating report:", err);
      setErrorStatus(err?.message || "Gagal menyusun laporan dengan AI. Silakan periksa lampiran Surat Tugas atau coba lagi.");
      // Keep user on photos step (or details if Surat Tugas issue) so error is immediately visible
      if (inputs.suratTugasFile) {
        setCurrentStep("details");
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      setIsGenerating(false);
    }
  };

  // Direct PDF Download Handler
  const handleDirectPdfDownload = async () => {
    if (!report) return;
    setIsPdfDownloading(true);
    try {
      const result = await downloadDirectPdf(report, photos);
      if (result && !result.fallbackPrinted && result.fileSizeBytes > 0) {
        setLastPdfInfo({ fileSizeBytes: result.fileSizeBytes, pageCount: result.pageCount });
      }
    } catch (e) {
      console.error("Direct PDF generation error:", e);
      triggerNativePrint();
    } finally {
      setIsPdfDownloading(false);
    }
  };

  // Trigger A4 Native Print window
  const triggerNativePrint = () => {
    if (report) {
      printReportDocument(report, photos);
    } else {
      window.print();
    }
  };

  // Step switching helpers shared between desktop stepper & mobile bottom bar
  const handleGoToPhotosStep = () => {
    if (!inputs.jabatan || !inputs.rhkUtama || !inputs.ringkasanKegiatan || !inputs.rencanaAksi) {
      setErrorStatus("Harap lengkapi detail kegiatan terlebih dahulu.");
      setCurrentStep("details");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setErrorStatus(null);
    setCurrentStep("photos");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGoToReportStep = () => {
    if (report) {
      setCurrentStep("report");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      void handleGenerateReport();
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-sans antialiased text-ink">
      
      {/* Compact Single-Row Top Navbar */}
      <header className="sticky top-0 z-40 h-14 bg-header/95 backdrop-blur-md text-ink border-b border-border-soft no-print shadow-xs">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-4 flex justify-between items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent text-accent-ink flex items-center justify-center shadow-xs shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-ink truncate leading-tight">
                Laporan SKP RHK
              </h1>
              <p className="hidden sm:block text-[11px] text-ink-muted truncate leading-tight">
                Kementerian Sosial RI · Format A4
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Siang / Malam Theme Switcher */}
            <div
              role="group"
              aria-label="Pilihan tema tampilan"
              className="inline-flex items-center p-0.5 rounded-xl bg-surface-muted border border-border-soft shrink-0"
            >
              <button
                type="button"
                onClick={() => setTheme("day")}
                aria-pressed={theme === "day"}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  theme === "day"
                    ? "bg-surface text-accent shadow-xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Siang</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("night")}
                aria-pressed={theme === "night"}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  theme === "night"
                    ? "bg-accent text-accent-ink shadow-xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Malam</span>
              </button>
            </div>

            {report && currentStep !== "report" && (
              <button 
                type="button"
                onClick={() => {
                  setCurrentStep("report");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="hidden sm:flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 bg-accent hover:bg-accent-hover text-accent-ink rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Lihat Dokumen</span>
              </button>
            )}
            <span className="hidden lg:inline text-xs font-mono font-medium text-ink-muted whitespace-nowrap shrink-0">
              A4 · Maks. 500 KB
            </span>
          </div>
        </div>
      </header>

      {/* Desktop Workflow Step Indicator Bar */}
      <div className="hidden md:block bg-surface/85 backdrop-blur-xs border-b border-border-soft py-3 no-print">
        <div className="max-w-4xl mx-auto px-4">
          <div className="flex items-center justify-between gap-2">
            
            {/* Step 1: Detail Kegiatan */}
            <button
              type="button"
              onClick={() => setCurrentStep("details")}
              className={`flex items-center gap-2.5 transition-colors text-left cursor-pointer whitespace-nowrap shrink-0 ${
                currentStep === "details"
                  ? "text-ink font-bold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                currentStep === "details"
                  ? "bg-accent text-accent-ink ring-4 ring-accent-soft"
                  : "bg-surface-muted text-ink-muted border border-border-strong"
              }`}>
                1
              </div>
              <div>
                <div className="text-xs font-bold leading-tight">Detail Kegiatan</div>
                <div className="text-[11px] text-ink-subtle">Identitas &amp; Surat Tugas</div>
              </div>
            </button>

            <ChevronRight className="w-4 h-4 text-border-strong shrink-0" />

            {/* Step 2: Foto Dokumentasi */}
            <button
              type="button"
              onClick={handleGoToPhotosStep}
              className={`flex items-center gap-2.5 transition-colors text-left cursor-pointer whitespace-nowrap shrink-0 ${
                currentStep === "photos"
                  ? "text-ink font-bold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                currentStep === "photos"
                  ? "bg-accent text-accent-ink ring-4 ring-accent-soft"
                  : photos.length > 0
                    ? "bg-accent-soft text-ink border border-border-strong"
                    : "bg-surface-muted text-ink-muted border border-border-strong"
              }`}>
                {photos.length > 0 ? "✓" : "2"}
              </div>
              <div>
                <div className="text-xs font-bold leading-tight">Foto Dokumentasi</div>
                <div className="text-[11px] text-ink-subtle">
                  {photos.length > 0 ? `${photos.length} foto siap` : "Unggah bukti lapangan"}
                </div>
              </div>
            </button>

            <ChevronRight className="w-4 h-4 text-border-strong shrink-0" />

            {/* Step 3: Hasil Laporan & PDF */}
            <button
              type="button"
              onClick={handleGoToReportStep}
              className={`flex items-center gap-2.5 transition-colors text-left cursor-pointer whitespace-nowrap shrink-0 ${
                currentStep === "report"
                  ? "text-ink font-bold"
                  : report
                    ? "text-ink-muted hover:text-ink"
                    : "text-ink-subtle"
              }`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                currentStep === "report"
                  ? "bg-accent text-accent-ink ring-4 ring-accent-soft"
                  : report
                    ? "bg-accent-soft text-ink border border-border-strong"
                    : "bg-surface-muted text-ink-subtle border border-border-soft"
              }`}>
                3
              </div>
              <div>
                <div className="text-xs font-bold leading-tight">Hasil Laporan &amp; PDF</div>
                <div className="text-[11px] text-ink-subtle">Pratinjau &amp; Ekspor A4</div>
              </div>
            </button>

          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 pb-24 md:pb-10">
        <AnimatePresence mode="wait">
          
          {/* STEP 1: FORM DETAIL KEGIATAN */}
          {currentStep === "details" && !isGenerating && (
            <motion.div
              key="step-details"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="max-w-4xl mx-auto space-y-5 sm:space-y-6"
            >
              
              {/* Profile & Signature Card */}
              <ProfileSignatureCard 
                inputs={inputs}
                setInputs={setInputs}
                onApplyProfile={handleApplyProfile}
              />

              {/* Form Input Detail Kegiatan */}
              <form onSubmit={handleProceedToPhotos} className="bg-surface rounded-3xl shadow-xs border border-border-soft p-4 sm:p-7 space-y-6">
                
                <div className="border-b border-border-soft pb-4">
                  <h2 className="text-base sm:text-lg font-bold text-ink">Detail Kegiatan &amp; Penugasan Lapangan</h2>
                  <p className="text-xs sm:text-sm text-ink-muted mt-1">
                    Kop surat otomatis menggunakan Kop Resmi Kementerian Sosial RI. Lengkapi rincian dan lampirkan Surat Tugas bila ada.
                  </p>
                </div>

                {errorStatus && (
                  <div className="bg-danger-bg border border-danger-border p-3.5 text-xs sm:text-sm text-danger-ink rounded-2xl">
                    {errorStatus}
                  </div>
                )}

                {/* Metadata Pegawai */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      Nama Pegawai (Lengkap + Gelar)
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Andi Pratama, S.Si., M.T."
                      value={inputs.nama}
                      onChange={(e) => setInputs({ ...inputs, nama: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      NIP Pegawai
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: 19940315 201804 1 002"
                      value={inputs.nip}
                      onChange={(e) => setInputs({ ...inputs, nip: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      Jabatan Pelapor <span className="text-red-700">*</span>
                    </label>
                    <div className="relative">
                      <Briefcase className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-accent pointer-events-none" />
                      <input
                        type="text"
                        required
                        placeholder="Contoh: Pendamping Sosial PKH"
                        value={inputs.jabatan}
                        onChange={(e) => setInputs({ ...inputs, jabatan: e.target.value })}
                        className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised font-semibold text-ink placeholder:text-ink-subtle placeholder:font-normal"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      Unit Kerja
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Balai Besar Perlindungan dan Jaminan Sosial"
                      value={inputs.unitKerja}
                      onChange={(e) => setInputs({ ...inputs, unitKerja: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      Tempat Pembuatan Laporan
                    </label>
                    <div className="relative">
                      <MapPin className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-accent pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Jakarta"
                        value={inputs.tempatPembuatan}
                        onChange={(e) => setInputs({ ...inputs, tempatPembuatan: e.target.value })}
                        className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                      Tanggal Tanda Tangan
                    </label>
                    <div className="relative">
                      <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-accent pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Otomatis mengikuti tanggal pelaksanaan"
                        value={inputs.tanggalPembuatan}
                        onChange={(e) => setInputs({ ...inputs, tanggalPembuatan: e.target.value })}
                        className="w-full min-h-[44px] pl-3.5 pr-10 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                      />
                    </div>
                  </div>
                </div>

                {/* ASISTEN PKH RHK PILIHAN CEPAT */}
                <div className="bg-surface-muted border border-border-soft rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-ink flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-accent shrink-0" />
                      Pilihan Cepat RHK PKH Harian
                    </h4>
                    <span className="text-xs text-ink-muted font-semibold whitespace-nowrap shrink-0">
                      RHK 1–9
                    </span>
                  </div>

                  <p className="text-xs text-ink-muted leading-relaxed">
                    Pilih nomor RHK di bawah untuk mengisi Rencana Hasil Kerja dan daftar Rencana Aksi secara otomatis:
                  </p>

                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-2">
                    {PKH_RHK_OPTIONS.map((opt) => {
                      const isSelected = activePkhRhkId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setActivePkhRhkId(opt.id);
                            setInputs(prev => ({
                              ...prev,
                              rhkUtama: opt.rhkUtama,
                              rencanaAksi: opt.rencanaAksiOptions[0] || ""
                            }));
                          }}
                          className={`min-h-[44px] py-2 px-1 text-center text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-accent text-accent-ink border-accent shadow-xs"
                              : "bg-surface-raised text-ink border-border-strong/70 hover:bg-accent-soft/60"
                          }`}
                        >
                          RHK {opt.id}
                        </button>
                      );
                    })}
                  </div>

                  {activePkhRhkId !== null && (
                    <div className="space-y-3 pt-3 border-t border-border-soft">
                      <div className="space-y-2">
                        <span className="block text-xs font-bold text-ink">
                          Pilihan Rencana Aksi Terkait (RHK {activePkhRhkId}):
                        </span>
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {PKH_RHK_OPTIONS.find(o => o.id === activePkhRhkId)?.rencanaAksiOptions.map((rencAction, idx) => {
                            const isSelectedAction = inputs.rencanaAksi === rencAction;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setInputs(prev => ({
                                    ...prev,
                                    rencanaAksi: rencAction
                                  }));
                                }}
                                className={`w-full min-h-[44px] text-left p-3 rounded-xl border text-xs sm:text-sm transition-colors flex items-start gap-2.5 cursor-pointer ${
                                  isSelectedAction
                                    ? "bg-accent-soft text-ink border-accent font-semibold"
                                    : "bg-surface-raised text-ink-muted border-border-soft hover:bg-canvas-soft/60 hover:text-ink"
                                }`}
                              >
                                <div className={`mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                                  isSelectedAction 
                                    ? "border-accent bg-accent text-accent-ink" 
                                    : "border-border-strong bg-surface"
                                }`}>
                                  {isSelectedAction && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                </div>
                                <span className="leading-relaxed">
                                  <span className="font-bold mr-1.5">{idx + 1}.</span>
                                  {rencAction}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* RHK & Rencana Aksi Inputs */}
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                    Rencana Hasil Kerja (RHK) Utama <span className="text-red-700">*</span>
                  </label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Contoh: Terlaksananya monitoring, evaluasi, dan pengawalan penyaluran Bantuan Sosial PKH..."
                    value={inputs.rhkUtama}
                    onChange={(e) => setInputs({ ...inputs, rhkUtama: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink mb-1.5 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-accent" />
                    Pilihan Rencana Aksi <span className="text-red-700">*</span>
                  </label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Contoh: Melakukan monitoring dan fasilitasi kelancaran penyaluran bantuan sosial Program Keluarga Harapan..."
                    value={inputs.rencanaAksi}
                    onChange={(e) => setInputs({ ...inputs, rencanaAksi: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised font-medium text-ink placeholder:text-ink-subtle placeholder:font-normal"
                  />
                </div>

                {/* Waktu, Tempat, Pihak Terlibat Grid */}
                <div className="bg-surface-muted/80 p-4 sm:p-5 rounded-2xl border border-border-soft space-y-4">
                  
                  {/* Tanggal Kalender */}
                  <div>
                    <label className="block text-xs font-bold text-ink flex items-center gap-1.5 mb-2.5">
                      <Calendar className="w-4 h-4 text-accent" />
                      Waktu Pelaksanaan Kegiatan <span className="text-red-700">*</span>
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                      <div>
                        <span className="text-xs font-medium text-ink-muted block mb-1">Mulai Kegiatan</span>
                        <input
                          type="date"
                          value={inputsStartDate}
                          onChange={(e) => {
                            const newStart = e.target.value;
                            setInputsStartDate(newStart);
                            const formatted = formatIndonesianDateRange(newStart, inputsEndDate);
                            setInputs(prev => ({ 
                              ...prev, 
                              waktuPelaksanaan: formatted,
                              tanggalPembuatan: extractFormalDateForSignature(formatted)
                            }));
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink"
                        />
                      </div>
                      <div>
                        <span className="text-xs font-medium text-ink-muted block mb-1">Selesai (Opsional)</span>
                        <input
                          type="date"
                          value={inputsEndDate}
                          onChange={(e) => {
                            const newEnd = e.target.value;
                            setInputsEndDate(newEnd);
                            const formatted = formatIndonesianDateRange(inputsStartDate, newEnd);
                            setInputs(prev => ({ 
                              ...prev, 
                              waktuPelaksanaan: formatted,
                              tanggalPembuatan: extractFormalDateForSignature(formatted)
                            }));
                          }}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink"
                        />
                      </div>
                    </div>

                    <input
                      type="text"
                      required
                      placeholder="Senin, 31 Agustus 2026"
                      value={inputs.waktuPelaksanaan}
                      onChange={(e) => {
                        const val = e.target.value;
                        setInputs({ 
                          ...inputs, 
                          waktuPelaksanaan: val,
                          tanggalPembuatan: extractFormalDateForSignature(val)
                        });
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm font-semibold text-ink bg-surface-raised"
                    />
                  </div>

                  {/* Tempat & Pihak Terlibat */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-border-soft">
                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-accent" />
                        Tempat Pelaksanaan <span className="text-red-700">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        list="history-tempat-list"
                        placeholder="Contoh: Balai Desa Kadilangu"
                        value={inputs.tempatPelaksanaan}
                        onChange={(e) => setInputs({ ...inputs, tempatPelaksanaan: e.target.value })}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink"
                      />
                      <datalist id="history-tempat-list">
                        {tempatHistory.map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                      {tempatHistory.length > 0 && (
                        <div className="mt-2 space-y-1">
                          <span className="block text-[11px] font-medium text-ink-subtle">
                            Riwayat isian sebelumnya:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {tempatHistory.map((item) => {
                              const isActive = inputs.tempatPelaksanaan.trim().toLowerCase() === item.toLowerCase();
                              return (
                                <div
                                  key={item}
                                  className={`inline-flex items-center max-w-full rounded-lg border text-[11px] transition-colors ${
                                    isActive
                                      ? "bg-accent-soft border-accent text-ink font-semibold"
                                      : "bg-surface border-border-soft text-ink-muted hover:border-accent hover:text-ink"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setInputs((prev) => ({ ...prev, tempatPelaksanaan: item }))}
                                    className="px-2.5 py-1 text-left truncate max-w-[190px] cursor-pointer"
                                    title={item}
                                  >
                                    {item}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeHistoryItem("tempat", item)}
                                    aria-label={`Hapus riwayat ${item}`}
                                    className="pr-2 pl-1 py-1 text-ink-subtle hover:text-danger-ink cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-accent" />
                        Pihak yang Terlibat <span className="text-red-700">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        list="history-pihak-list"
                        placeholder="Contoh: KPM, Aparat Desa, Agen Bank"
                        value={inputs.pihakTerlibat}
                        onChange={(e) => setInputs({ ...inputs, pihakTerlibat: e.target.value })}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink"
                      />
                      <datalist id="history-pihak-list">
                        {pihakHistory.map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                      {pihakHistory.length > 0 && (
                        <div className="mt-2 space-y-1">
                          <span className="block text-[11px] font-medium text-ink-subtle">
                            Riwayat isian sebelumnya:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {pihakHistory.map((item) => {
                              const isActive = inputs.pihakTerlibat.trim().toLowerCase() === item.toLowerCase();
                              return (
                                <div
                                  key={item}
                                  className={`inline-flex items-center max-w-full rounded-lg border text-[11px] transition-colors ${
                                    isActive
                                      ? "bg-accent-soft border-accent text-ink font-semibold"
                                      : "bg-surface border-border-soft text-ink-muted hover:border-accent hover:text-ink"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setInputs((prev) => ({ ...prev, pihakTerlibat: item }))}
                                    className="px-2.5 py-1 text-left truncate max-w-[190px] cursor-pointer"
                                    title={item}
                                  >
                                    {item}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeHistoryItem("pihak", item)}
                                    aria-label={`Hapus riwayat ${item}`}
                                    className="pr-2 pl-1 py-1 text-ink-subtle hover:text-danger-ink cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                </div>

                {/* Ringkasan Aktivitas */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Ringkasan Catatan Kegiatan Lapangan <span className="text-red-700">*</span>
                  </label>
                  <p className="text-xs text-ink-muted mb-2">
                    Tuliskan poin-poin aktivitas nyata di lapangan. AI akan memadukannya dengan isi Surat Tugas Kemensos menjadi laporan yang detail dan terarah.
                  </p>
                  <textarea
                    required
                    rows={4}
                    placeholder="Contoh:
- Melakukan pengecekan langsung ke lokasi agen bank terkait saldo bantuan PKH
- Memberikan sosialisasi cara penarikan bansos mandiri
- Membantu KPM yang mengalami KKS terblokir
- Mencatat hasil kehadiran dan rekapitulasi data"
                    value={inputs.ringkasanKegiatan}
                    onChange={(e) => setInputs({ ...inputs, ringkasanKegiatan: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                  />
                </div>

                {/* Lampiran Surat Tugas Kemensos (Collapsible, Untuk Analisis AI Mendalam) */}
                <div className="bg-surface-muted border border-border-soft rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsSuratTugasOpen((prev) => !prev)}
                    aria-expanded={isSuratTugasOpen}
                    className={`w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-accent-soft/60 transition-colors select-none min-h-[60px] ${
                      isSuratTugasOpen ? "border-b border-border-soft" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center border border-border-soft shrink-0">
                        <FileSignature className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold text-ink flex flex-wrap items-center gap-2 leading-snug">
                          <span className="truncate">Lampiran Surat Tugas Kemensos</span>
                          {inputs.suratTugasFile ? (
                            <span className="text-[11px] font-semibold text-accent flex items-center gap-1 shrink-0">
                              <Check className="w-3.5 h-3.5" /> Terlampir
                            </span>
                          ) : inputs.suratTugasNomor || inputs.suratTugasCatatan ? (
                            <span className="text-[11px] font-semibold text-accent flex items-center gap-1 shrink-0">
                              <Check className="w-3.5 h-3.5" /> Terisi
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-ink-subtle shrink-0">Opsional</span>
                          )}
                        </h3>
                        <p className="text-xs text-ink-muted mt-0.5 line-clamp-1">
                          {inputs.suratTugasFile
                            ? inputs.suratTugasFile.fileName
                            : "Unggah PDF/foto Surat Tugas agar analisis AI lebih terarah."}
                        </p>
                      </div>
                    </div>
                    <div className="text-accent shrink-0 p-1">
                      {isSuratTugasOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isSuratTugasOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22 }}
                        className="overflow-hidden"
                      >
                        <div className="p-4 sm:p-5 space-y-4">
                          <p className="text-xs text-ink-muted leading-relaxed">
                            Unggah berkas PDF atau foto Surat Tugas dari Kementerian Sosial RI terkait RHK ini. AI akan membaca isi surat agar laporan sesuai arahan penugasan.
                          </p>

                          {suratTugasError && (
                            <div className="bg-danger-bg border border-danger-border text-danger-ink text-xs rounded-xl p-3">
                              {suratTugasError}
                            </div>
                          )}

                          {/* Upload Box or Attached File Card */}
                          {!inputs.suratTugasFile ? (
                            <label
                              className={`w-full flex flex-col items-center justify-center px-4 py-6 border-2 border-dashed rounded-2xl transition-colors bg-surface-raised text-center ${
                                isProcessingSuratTugas
                                  ? "border-accent bg-accent-soft/40 cursor-wait"
                                  : "border-border-strong hover:border-accent hover:bg-accent-soft/25 cursor-pointer"
                              }`}
                            >
                              <input
                                type="file"
                                accept="application/pdf,image/jpeg,image/png,image/webp"
                                disabled={isProcessingSuratTugas}
                                onChange={handleSuratTugasFileChange}
                                className="hidden"
                              />
                              <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent flex items-center justify-center mb-2.5">
                                {isProcessingSuratTugas ? (
                                  <RefreshCw className="w-5 h-5 animate-spin" />
                                ) : (
                                  <FileUp className="w-5 h-5" />
                                )}
                              </div>
                              <span className="text-xs sm:text-sm font-bold text-ink">
                                {isProcessingSuratTugas ? "Memproses berkas..." : "Unggah Berkas Surat Tugas Kemensos"}
                              </span>
                              <span className="text-[11px] text-ink-subtle mt-1">
                                PDF, JPG, PNG, atau WebP · Maks. 8 MB (opsional, tidak memperbesar ukuran PDF ekspor)
                              </span>
                            </label>
                          ) : (
                            <div className="bg-surface-raised border border-border-strong rounded-2xl p-3.5 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                                  <Paperclip className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs sm:text-sm font-bold text-ink truncate">
                                    {inputs.suratTugasFile.fileName}
                                  </div>
                                  <div className="text-[11px] text-ink-muted">
                                    {inputs.suratTugasFile.mimeType === "application/pdf" ? "Dokumen PDF" : "Gambar Surat"} · {formatFileSize(inputs.suratTugasFile.fileSize)} · Siap dianalisis AI
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={handleRemoveSuratTugasFile}
                                aria-label="Hapus lampiran Surat Tugas"
                                className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-danger-bg text-danger-ink hover:bg-danger-hover border border-danger-border rounded-xl cursor-pointer shrink-0 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}

                          {/* Optional Manual Notes & Reference Fields */}
                          <div className="space-y-3 pt-1">
                            <div>
                              <label className="block text-xs font-semibold text-ink-muted mb-1">
                                Catatan / Poin Tambahan dari Surat Tugas (Opsional)
                              </label>
                              <textarea
                                rows={2}
                                placeholder="Jika ada arahan khusus atau bagian teks surat yang ingin ditekankan oleh AI..."
                                value={inputs.suratTugasCatatan || ""}
                                onChange={(e) => setInputs({ ...inputs, suratTugasCatatan: e.target.value, hasSuratTugas: Boolean(inputs.suratTugasFile || inputs.suratTugasNomor || e.target.value) })}
                                className="w-full px-3 py-2 rounded-xl border border-border-soft focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-xs bg-surface-raised text-ink placeholder:text-ink-subtle"
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-semibold text-ink-muted mb-1">
                                  Nomor Surat Tugas (Otomatis dari lampiran / isi manual)
                                </label>
                                <input
                                  type="text"
                                  placeholder="Otomatis dibaca AI dari lampiran"
                                  value={inputs.suratTugasNomor || ""}
                                  onChange={(e) => setInputs({ ...inputs, suratTugasNomor: e.target.value, hasSuratTugas: Boolean(inputs.suratTugasFile || e.target.value) })}
                                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-border-soft text-base sm:text-xs font-mono bg-surface-raised text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 placeholder:text-ink-subtle placeholder:font-sans"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-ink-muted mb-1">
                                  Pemberi Tugas (Otomatis dari lampiran / isi manual)
                                </label>
                                <input
                                  type="text"
                                  placeholder="Contoh: Direktur Jaminan Sosial"
                                  value={inputs.suratTugasPemberi || ""}
                                  onChange={(e) => setInputs({ ...inputs, suratTugasPemberi: e.target.value, hasSuratTugas: Boolean(inputs.suratTugasFile || inputs.suratTugasNomor || e.target.value) })}
                                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-border-soft text-base sm:text-xs bg-surface-raised text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 placeholder:text-ink-subtle"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Primary Button to Step 2 */}
                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full min-h-[52px] py-3.5 bg-accent hover:bg-accent-hover text-accent-ink rounded-2xl font-bold text-sm sm:text-base shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                  >
                    <span>Lanjut ke Foto Dokumentasi</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

              </form>
            </motion.div>
          )}

          {/* STEP 2: FOTO DOKUMENTASI KEGIATAN */}
          {currentStep === "photos" && !isGenerating && (
            <motion.div
              key="step-photos"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="max-w-4xl mx-auto space-y-6"
            >
              <div className="bg-surface rounded-3xl shadow-xs border border-border-soft p-4 sm:p-7 space-y-6">
                
                <div className="border-b border-border-soft pb-4 flex flex-wrap justify-between items-start sm:items-center gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                      <Camera className="w-5 h-5 text-accent" />
                      Foto Dokumentasi Kegiatan
                    </h2>
                    <p className="text-xs sm:text-sm text-ink-muted mt-1">
                      Foto otomatis dikompresi maksimal 500 KB, dan ekspor PDF otomatis dioptimalkan maksimal 500 KB.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-accent whitespace-nowrap shrink-0">
                    {photos.length} foto ditambahkan
                  </span>
                </div>

                {errorStatus && (
                  <div className="bg-danger-bg border border-danger-border p-3.5 text-xs sm:text-sm text-danger-ink rounded-2xl">
                    {errorStatus}
                  </div>
                )}

                {inputs.suratTugasFile && (
                  <div className="bg-accent-soft/60 border border-border-strong/70 rounded-2xl p-3.5 flex items-center gap-3 text-xs text-ink">
                    <Paperclip className="w-4 h-4 text-accent shrink-0" />
                    <span className="truncate">
                      Surat Tugas terlampir: <strong>{inputs.suratTugasFile.fileName}</strong> — akan dibaca AI saat laporan dibuat.
                    </span>
                  </div>
                )}

                {/* Dropzone Upload */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => !isCompressingPhotos && document.getElementById("step2-photo-input")?.click()}
                  className={`border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-colors flex flex-col items-center justify-center min-h-[180px] ${
                    isCompressingPhotos
                      ? "border-accent bg-accent-soft/40 cursor-wait"
                      : isDragging 
                        ? "border-accent bg-accent-soft/60" 
                        : "border-border-strong hover:border-accent hover:bg-accent-soft/25 bg-surface-raised"
                  }`}
                >
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    className="hidden"
                    id="step2-photo-input"
                    disabled={isCompressingPhotos}
                    onChange={handleFileChange}
                  />
                  <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent flex items-center justify-center mb-3">
                    {isCompressingPhotos ? (
                      <RefreshCw className="w-7 h-7 animate-spin" />
                    ) : (
                      <UploadCloud className="w-7 h-7" />
                    )}
                  </div>
                  <p className="text-sm font-bold text-ink">
                    {isCompressingPhotos
                      ? "Sedang mengompresi foto..."
                      : "Ketuk untuk memilih foto dari galeri atau kamera"}
                  </p>
                  <p className="text-xs text-ink-muted mt-1">
                    JPG, PNG, WebP · Otomatis maks. 500 KB per foto
                  </p>
                </div>

                {/* List of Uploaded Photos */}
                {photos.length > 0 && (
                  <div className="space-y-4 pt-2">
                    <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-semibold text-ink-muted border-b border-border-soft pb-2.5">
                      <span>
                        Daftar Foto ({photos.length}) · Total:{" "}
                        {formatFileSize(
                          photos.reduce((sum, p) => sum + (p.compressedSize || 0), 0)
                        )}
                      </span>
                      <button 
                        type="button" 
                        onClick={() => {
                          setPhotos([]);
                          setLastPdfInfo(null);
                        }} 
                        className="min-h-[36px] px-2 text-danger-ink hover:underline text-xs font-bold cursor-pointer"
                      >
                        Hapus Semua
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {photos.map((p, i) => (
                        <div key={p.id} className="p-3 bg-surface-raised border border-border-soft rounded-2xl flex gap-3 items-start relative">
                          <img
                            src={p.base64Data}
                            alt={p.fileName}
                            className="w-20 h-20 object-cover rounded-xl shrink-0 border border-border-soft bg-surface"
                          />
                          <div className="flex-1 space-y-1.5 pr-9 min-w-0">
                            <div className="text-xs font-bold text-ink truncate">
                              Foto {i + 1}: {p.fileName}
                            </div>
                            {p.compressedSize !== undefined && (
                              <div className="text-[11px] font-semibold text-accent">
                                {p.originalSize && p.originalSize > p.compressedSize
                                  ? `${formatFileSize(p.originalSize)} → ${formatFileSize(p.compressedSize)}`
                                  : formatFileSize(p.compressedSize)}
                              </div>
                            )}
                            <div>
                              <label className="text-[11px] font-medium text-ink-muted block mb-0.5">Keterangan:</label>
                              <input
                                type="text"
                                value={p.caption}
                                placeholder="Masukkan keterangan foto..."
                                onChange={(e) => handleUpdateCaption(p.id, e.target.value)}
                                className="w-full min-h-[40px] px-2.5 py-1.5 border border-border-soft focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 rounded-xl text-base sm:text-xs bg-surface text-ink"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            title="Hapus foto ini"
                            aria-label="Hapus foto ini"
                            onClick={() => handleDeletePhoto(p.id)}
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center text-ink-subtle hover:text-danger-ink rounded-xl hover:bg-surface-muted absolute right-2 top-2 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bottom Navigation Buttons */}
                <div className="pt-4 border-t border-border-soft flex flex-col-reverse sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setCurrentStep("details")}
                    className="min-h-[48px] px-5 py-3 border border-border-strong bg-surface-raised text-ink hover:bg-accent-soft/50 rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Kembali</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateReport}
                    className="min-h-[52px] px-7 py-3.5 bg-accent hover:bg-accent-hover text-accent-ink rounded-2xl text-sm font-bold shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{report ? "Perbarui & Lihat Laporan" : "Buat Laporan (PDF / A4)"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

              </div>
            </motion.div>
          )}

          {/* LOADING STATE DURING GENERATION */}
          {isGenerating && (
            <motion.div
              key="loading"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="max-w-md mx-auto my-8 sm:my-12 bg-surface rounded-3xl shadow-md border border-border-soft p-6 sm:p-8 text-center"
            >
              <div className="relative mx-auto w-16 h-16 flex items-center justify-center text-accent mb-5">
                <RefreshCw className="w-11 h-11 animate-spin text-accent" />
              </div>

              <h2 className="text-base font-bold text-ink mb-1">
                {inputs.suratTugasFile ? "Menganalisis Surat Tugas & Menyusun Laporan..." : "Menyusun Laporan & Format PDF..."}
              </h2>
              <p className="text-xs text-ink-muted mb-6">
                {inputs.suratTugasFile
                  ? `AI sedang mempelajari isi "${inputs.suratTugasFile.fileName}" agar laporan lebih detail dan terarah.`
                  : "Menerapkan kop resmi Kemensos RI, dasar hukum, dan format A4 baku."}
              </p>
              
              <div className="text-left space-y-3 bg-surface-muted p-4 rounded-2xl border border-border-soft">
                <div className="flex items-center gap-3 text-xs">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${genStep >= 1 ? "bg-accent text-accent-ink" : "border border-border-strong bg-surface-raised"}`}>
                    {genStep >= 1 ? "✓" : ""}
                  </div>
                  <span className={genStep >= 1 ? "font-semibold text-ink" : "text-ink-subtle"}>
                    {inputs.suratTugasFile ? "Membaca & mengekstrak arahan Surat Tugas Kemensos" : "Memproses detail kegiatan & peran jabatan"}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${genStep >= 2 ? "bg-accent text-accent-ink" : "border border-border-strong bg-surface-raised"}`}>
                    {genStep >= 2 ? "✓" : ""}
                  </div>
                  <span className={genStep >= 2 ? "font-semibold text-ink" : "text-ink-subtle"}>
                    Menerapkan Dasar Hukum Kesejahteraan Sosial &amp; PKH
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${genStep >= 3 ? "bg-accent text-accent-ink" : "border border-border-strong bg-surface-raised"}`}>
                    {genStep >= 3 ? "✓" : ""}
                  </div>
                  <span className={genStep >= 3 ? "font-semibold text-ink" : "text-ink-subtle"}>
                    Menyusun narasi laporan yang terarah &amp; mendalam
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${genStep >= 4 ? "bg-accent text-accent-ink" : "border border-border-strong bg-surface-raised"}`}>
                    {genStep >= 4 ? "✓" : ""}
                  </div>
                  <span className={genStep >= 4 ? "font-semibold text-ink" : "text-ink-subtle"}>
                    Menyinkronkan lembar A4 Kemensos &amp; lampiran foto
                  </span>
                </div>
              </div>
            </motion.div>
          )}

          {/* STEP 3: HASIL LAPORAN & EKSPOR */}
          {currentStep === "report" && report && !isGenerating && (
            <motion.div
              key="step-report"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-5 max-w-5xl mx-auto"
            >
              
              {/* Clean Responsive Action Bar */}
              <div className="bg-surface rounded-3xl shadow-xs border border-border-soft p-4 sm:p-5 space-y-4 no-print select-none">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-ink flex items-center gap-2">
                    <FileText className="w-4 h-4 text-accent shrink-0" />
                    Laporan RHK Siap Unduh &amp; Cetak
                  </h2>
                  <p className="text-xs text-ink-muted mt-1">
                    {report.jabatan} · {report.waktuPelaksanaan} · {photos.length} foto
                    {lastPdfInfo && (
                      <span className="text-accent font-semibold">
                        {" "}· PDF terakhir: {formatFileSize(lastPdfInfo.fileSizeBytes)} ({lastPdfInfo.pageCount} hal.)
                      </span>
                    )}
                  </p>
                </div>

                {/* Extracted Surat Tugas Analysis Summary (when file was read by AI) */}
                {report.suratTugasFileName && (
                  <div className="bg-accent-soft/55 border border-border-strong/70 rounded-2xl p-3.5 text-xs text-ink space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span>Acuan Surat Tugas dianalisis: {report.suratTugasFileName}</span>
                    </div>
                    {report.extractedSuratTugas?.ringkasanArahan && (
                      <p className="text-ink-muted leading-relaxed">
                        {report.extractedSuratTugas.ringkasanArahan}
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleDirectPdfDownload}
                    disabled={isPdfDownloading}
                    title="Unduh berkas PDF (.pdf) otomatis terkompresi maksimal 500 KB"
                    className="min-h-[48px] sm:min-h-[44px] flex items-center justify-center gap-2 px-5 py-2.5 bg-accent hover:bg-accent-hover disabled:opacity-60 text-accent-ink rounded-xl text-sm sm:text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-[0.98]"
                  >
                    {isPdfDownloading ? (
                      <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4 shrink-0" />
                    )}
                    <span>{isPdfDownloading ? "Menyiapkan PDF..." : "Unduh PDF (.pdf)"}</span>
                  </button>

                  <div className="grid grid-cols-2 sm:flex gap-2">
                    <button
                      type="button"
                      onClick={() => exportToWord(report, photos)}
                      title="Unduh berkas Microsoft Word (.docx)"
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-accent-soft/70 hover:bg-accent-soft text-ink border border-border-strong/70 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4 shrink-0 text-accent" />
                      <span>Word (.docx)</span>
                    </button>

                    <button
                      type="button"
                      onClick={triggerNativePrint}
                      title="Cetak langsung ke printer atau Simpan sebagai PDF"
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-surface-raised hover:bg-canvas-soft text-ink border border-border-soft rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Printer className="w-4 h-4 shrink-0 text-accent" />
                      <span>Cetak / Print</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:flex gap-2 sm:ml-auto">
                    <button
                      type="button"
                      onClick={() => setCurrentStep("photos")}
                      title="Tambah atau kelola foto kegiatan"
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 bg-surface-muted hover:bg-canvas-soft text-ink border border-border-soft rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5 text-accent" />
                      <span>Ubah Foto</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCurrentStep("details")}
                      title="Ubah detail kegiatan"
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 bg-surface-muted hover:bg-canvas-soft text-ink border border-border-soft rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-accent" />
                      <span>Ubah Data</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Matte Slate-Blue A4 Preview Frame */}
              <div className="bg-canvas-soft rounded-2xl p-2 sm:p-5 border border-border-strong/60 shadow-xs">
                <div className="flex justify-between items-center text-ink text-xs font-bold mb-3 px-2 border-b border-border-soft pb-2 no-print">
                  <span className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-accent" />
                    Pratinjau Dokumen A4
                  </span>
                  <span className="text-[11px] font-medium text-ink-muted">
                    Kop Kemensos RI · Margin 2,5 cm
                  </span>
                </div>

                <div className="rounded-xl overflow-hidden shadow-md">
                  <A4Preview data={report} photos={photos} />
                </div>
              </div>

            </motion.div>
          )}

        </AnimatePresence>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi langkah laporan"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-border-strong/70 pb-safe no-print"
      >
        <div className="grid grid-cols-3 h-[56px]">
          <button
            type="button"
            onClick={() => {
              setCurrentStep("details");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              currentStep === "details" ? "text-ink" : "text-ink-muted"
            }`}
          >
            <div className={`px-3 py-1 rounded-full transition-colors ${currentStep === "details" ? "bg-accent-soft" : ""}`}>
              <Briefcase className="w-4 h-4" />
            </div>
            <span>Detail</span>
          </button>

          <button
            type="button"
            onClick={handleGoToPhotosStep}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap relative ${
              currentStep === "photos" ? "text-ink" : "text-ink-muted"
            }`}
          >
            <div className={`px-3 py-1 rounded-full transition-colors relative ${currentStep === "photos" ? "bg-accent-soft" : ""}`}>
              <Camera className="w-4 h-4" />
              {photos.length > 0 && (
                <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-accent text-accent-ink text-[9px] font-bold flex items-center justify-center">
                  {photos.length}
                </span>
              )}
            </div>
            <span>Foto</span>
          </button>

          <button
            type="button"
            onClick={handleGoToReportStep}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              currentStep === "report" ? "text-ink" : report ? "text-ink-muted" : "text-ink-subtle"
            }`}
          >
            <div className={`px-3 py-1 rounded-full transition-colors ${currentStep === "report" ? "bg-accent-soft" : ""}`}>
              <FileText className="w-4 h-4" />
            </div>
            <span>Laporan</span>
          </button>
        </div>
      </nav>

      {/* Clean Micro-Footer */}
      <footer className="bg-surface/75 border-t border-border-soft py-5 mt-8 mb-16 md:mb-0 text-center text-xs text-ink-muted no-print">
        <p className="font-semibold text-ink">Laporan SKP RHK — Kementerian Sosial RI</p>
        <p className="text-[11px] mt-0.5 text-ink-subtle">Format A4 baku dengan analisis Surat Tugas AI dan kompresi foto/PDF maks. 500 KB.</p>
      </footer>

    </div>
  );
}
