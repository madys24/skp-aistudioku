import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Allow up to 20mb JSON body for base64-encoded Surat Tugas PDF/image attachments
app.use(express.json({ limit: "20mb" }));

// Convert Express JSON parser errors (e.g., payload too large) into clean JSON responses
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.type === "entity.too.large" || err?.status === 413) {
    return res.status(413).json({
      error: "Ukuran berkas lampiran Surat Tugas terlalu besar untuk dikirim. Mohon gunakan berkas PDF/foto yang lebih kecil (disarankan di bawah 4 MB).",
    });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ error: "Format data permintaan tidak valid." });
  }
  next(err);
});

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const objMatch = /\{[\s\S]*\}/.exec(trimmed);
  return objMatch ? objMatch[0] : trimmed;
}

function formatFriendlyAiError(error: any): { status: number; message: string } {
  const raw = String(error?.message || "");
  const code = Number(error?.status || error?.code || 0);

  if (code === 413 || /too large|payload/i.test(raw)) {
    return {
      status: 413,
      message: "Ukuran berkas lampiran Surat Tugas terlalu besar. Coba kompres atau gunakan foto yang lebih ringan.",
    };
  }
  if (code === 403 || code === 401 || /PERMISSION_DENIED|API_KEY_INVALID|GEMINI_API_KEY/i.test(raw)) {
    return {
      status: 500,
      message: "Kunci API AI belum valid atau belum dikonfigurasi pada server (Settings > Secrets).",
    };
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw)) {
    return {
      status: 429,
      message: "Batas penggunaan AI sementara tercapai. Mohon tunggu sebentar lalu coba kembali.",
    };
  }
  if (code === 503 || code === 504 || /high demand|service_unavailable|overloaded|timeout|abort/i.test(raw)) {
    return {
      status: 503,
      message: "Layanan AI sedang sangat sibuk atau kehabisan waktu tunggu. Silakan coba klik Buat Laporan sekali lagi.",
    };
  }
  if (error instanceof SyntaxError || /JSON/i.test(raw)) {
    return {
      status: 502,
      message: "Hasil dari AI belum lengkap sehingga gagal dibaca. Silakan coba kembali.",
    };
  }
  return {
    status: 500,
    message: "Gagal menyusun laporan otomatis menggunakan AI. Silakan coba kembali beberapa saat lagi.",
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout setelah ${Math.round(ms / 1000)} detik`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runInteractionWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI["interactions"]["create"]>[0], "model" | "generation_config" | "stream">,
  options: { hasAttachment?: boolean } = {}
) {
  // Primary: gemini-3.5-flash-lite (fast ~5s multimodal PDF/image & JSON, avoids proxy timeouts)
  // Fallback: gemini-helium (deeper reasoning model if primary fails)
  const candidates: Array<{ model: string; thinkingLevel: "low" | "medium"; timeoutMs: number }> = [
    { model: "gemini-3.5-flash-lite", thinkingLevel: "low", timeoutMs: options.hasAttachment ? 45000 : 40000 },
    { model: "gemini-helium", thinkingLevel: "low", timeoutMs: 55000 },
  ];

  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      const result = await withTimeout(
        ai.interactions.create({
          ...params,
          model: candidate.model,
          generation_config: { thinking_level: candidate.thinkingLevel },
          store: false,
          stream: false,
        }),
        candidate.timeoutMs,
        candidate.model
      );
      if (result.output_text?.trim()) {
        return result;
      }
      throw new Error(`Model ${candidate.model} tidak mengembalikan teks.`);
    } catch (err) {
      lastError = err;
      console.warn(`AI call failed on ${candidate.model}, trying next candidate:`, (err as any)?.message || err);
    }
  }
  throw lastError || new Error("Seluruh model AI gagal merespons.");
}

const ALLOWED_SURAT_TUGAS_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const MAX_SURAT_TUGAS_BYTES = 10 * 1024 * 1024; // 10 MB decoded limit

function parseDataUrl(dataUrlOrBase64: string, fallbackMime?: string): { mimeType: string; rawBase64: string } {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrlOrBase64.trim());
  if (match) {
    return {
      mimeType: match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase(),
      rawBase64: match[2].replace(/\s+/g, ""),
    };
  }
  const normalizedFallback = (fallbackMime || "").toLowerCase();
  return {
    mimeType: normalizedFallback === "image/jpg" ? "image/jpeg" : normalizedFallback,
    rawBase64: dataUrlOrBase64.replace(/\s+/g, ""),
  };
}

// Lazy instance helper for Gemini API
let aiInstance: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY belum dikonfigurasi pada Secrets server.");
    }
    aiInstance = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiInstance;
}

// API Route: Generate Complete RHK Report Draft with deep multimodal Surat Tugas analysis
app.post("/api/report/generate", async (req, res) => {
  try {
    const {
      nama,
      nip,
      jabatan,
      unitKerja,
      rhkUtama,
      ringkasanKegiatan,
      targetWaktu,
      peranInstansi,
      rencanaAksi,
      waktuPelaksanaan,
      tempatPelaksanaan,
      pihakTerlibat,

      // Surat Tugas Kemensos
      hasSuratTugas,
      suratTugasNomor,
      suratTugasPemberi,
      suratTugasTanggal,
      suratTugasPerihal,
      suratTugasCatatan,
      suratTugasFile,
    } = req.body ?? {};

    if (!jabatan || !rhkUtama || !ringkasanKegiatan || !rencanaAksi || !waktuPelaksanaan || !tempatPelaksanaan || !pihakTerlibat) {
      return res.status(400).json({
        error: "Harap isi Jabatan, RHK Utama, Rencana Aksi, Ringkasan Kegiatan, Waktu, Tempat, dan Pihak Terlibat terlebih dahulu.",
      });
    }

    // Validate optional Surat Tugas document attachment
    type AllowedMime = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    let validatedAttachment: { mimeType: AllowedMime; rawBase64: string; fileName: string } | null = null;
    if (suratTugasFile && typeof suratTugasFile === "object" && suratTugasFile.base64Data) {
      if (typeof suratTugasFile.base64Data !== "string") {
        return res.status(400).json({ error: "Format berkas Surat Tugas tidak valid." });
      }
      const { mimeType, rawBase64 } = parseDataUrl(suratTugasFile.base64Data, suratTugasFile.mimeType);
      if (!ALLOWED_SURAT_TUGAS_MIME.has(mimeType)) {
        return res.status(400).json({
          error: "Format lampiran Surat Tugas harus berupa PDF, JPG, PNG, atau WebP.",
        });
      }
      const normalizedMime: AllowedMime =
        mimeType === "image/jpg" ? "image/jpeg" : (mimeType as AllowedMime);
      const decodedBytes = Buffer.byteLength(rawBase64, "base64");
      if (decodedBytes === 0) {
        return res.status(400).json({ error: "Berkas Surat Tugas kosong." });
      }
      if (decodedBytes > MAX_SURAT_TUGAS_BYTES) {
        return res.status(400).json({ error: "Ukuran berkas Surat Tugas melebihi batas maksimal 10 MB." });
      }
      validatedAttachment = {
        mimeType: normalizedMime,
        rawBase64,
        fileName: typeof suratTugasFile.fileName === "string" ? suratTugasFile.fileName.slice(0, 180) : "Surat_Tugas",
      };
    }

    const ai = getGeminiClient();
    const hasAttachedDoc = Boolean(validatedAttachment);
    const hasManualSuratTugas = Boolean(hasSuratTugas && (suratTugasNomor || suratTugasPemberi || suratTugasPerihal || suratTugasCatatan));

    let assignmentLetterContext = "";
    if (hasAttachedDoc) {
      assignmentLetterContext = `
LAMPIRAN DOKUMEN SURAT TUGAS KEMENSOS TERLAMPIR (${validatedAttachment!.fileName}):
Saya melampirkan berkas asli Surat Tugas dari Kementerian Sosial RI terkait RHK ini.
LAKUKAN ANALISIS MENDALAM TERHADAP ISI DOKUMEN SURAT TUGAS TERSEBUT:
1. Baca dan identifikasi secara cermat: Nomor Surat Tugas, Tanggal Surat, Pejabat Pemberi Tugas/Penandatangan, Konsiderans/Dasar Surat, Daftar/Peran Petugas yang ditugaskan, Maksud/Perihal Penugasan, Lokasi & Jadwal penugasan, Sasaran/Target output, serta setiap arahan operasional atau instruksi khusus di dalam surat.
2. Selaraskan dan hubungkan setiap amanat/poin penting pada Surat Tugas tersebut dengan RHK Utama, Rencana Aksi, serta Ringkasan Catatan Kegiatan Lapangan agar laporan ini sangat terarah, spesifik, detail, dan membuktikan pelaksanaan penuh atas penugasan resmi Kemensos tersebut.
3. JANGAN mengarang nomor surat, tanggal, atau pejabat yang tidak tertulis di dokumen atau input pengguna. Jika ada informasi yang tidak terbaca jelas, kosongkan string tersebut pada field extractedSuratTugas.
4. Pada bagian "A.1 Umum", "A.2 Maksud dan Tujuan", "A.3 Ruang Lingkup", "B. Kegiatan yang Dilaksanakan", "C. Hasil yang Dicapai", serta "D. Simpulan dan Saran", integrasikan secara alami dan mendalam poin-poin arahan, tujuan, sasaran, dan lingkup dari Surat Tugas tersebut.
${suratTugasCatatan ? `\nCatatan Tambahan dari Petugas terkait Surat Tugas:\n"${String(suratTugasCatatan).slice(0, 3000)}"` : ""}
${suratTugasNomor ? `\nNomor Surat Tugas (input pengguna): "${suratTugasNomor}"` : ""}
${suratTugasPemberi ? `\nPemberi Tugas (input pengguna): "${suratTugasPemberi}"` : ""}
${suratTugasTanggal ? `\nTanggal Surat Tugas (input pengguna): "${suratTugasTanggal}"` : ""}
${suratTugasPerihal ? `\nPerihal Surat Tugas (input pengguna): "${suratTugasPerihal}"` : ""}
`;
    } else if (hasManualSuratTugas) {
      assignmentLetterContext = `
INFORMASI SURAT TUGAS KEMENSOS:
- Nomor Surat Tugas: "${suratTugasNomor || "-"}"
- Pejabat Pemberi Tugas: "${suratTugasPemberi || "-"}"
- Tanggal Surat Tugas: "${suratTugasTanggal || "-"}"
- Perihal Surat Tugas: "${suratTugasPerihal || "-"}"
${suratTugasCatatan ? `- Ringkasan Isi / Arahan Surat Tugas: "${String(suratTugasCatatan).slice(0, 3000)}"` : ""}

Integrasikan konteks Surat Tugas tersebut secara mendalam ke dalam latar belakang (A.1), maksud dan tujuan (A.2), ruang lingkup (A.3), narasi pelaksanaan (B), hasil capaian (C), dan simpulan (D) agar laporan lebih detail dan terarah.
`;
    }

    const letterheadContext =
      "Instansi resmi pelapor adalah Kementerian Sosial Republik Indonesia, Direktorat Jenderal Perlindungan dan Jaminan Sosial, Direktorat Perlindungan Sosial Non Kebencanaan. Bingkai latar belakang umum secara relevan dengan tugas perlindungan sosial / Program Keluarga Harapan (PKH).";

    const prompt = `
Anda adalah seorang petugas/pendamping lapangan profesional Kementerian Sosial Republik Indonesia yang berpengalaman menyusun laporan pertanggungjawaban kegiatan operasional secara tajam, mendalam, dan terarah.
Tugas Anda adalah menyusun Laporan Rencana Hasil Kerja (RHK) jabatan "${jabatan}" yang berfokus pada RHK Utama: "${rhkUtama}".

PANDUAN GAYA BAHASA LAPORAN:
1. GAYA BAHASA: Naratif deskriptif, mengalir, natural, komunikatif, operasional, dan lugas. Ceritakan secara hidup apa yang benar-benar dilaksanakan, diamati, diverifikasi, dan dihadapi langsung di lapangan.
2. SUDUT PANDANG: Praktisi/petugas lapangan yang menjalankan mandat penugasan secara nyata, berkoordinasi dengan aparat/mitra setempat, mendampingi sasaran, menuntaskan kendala lapangan, dan mendokumentasikan capaian.
3. WAJIB HILANGKAN POIN-POIN & PENOMORAN DI DALAM NARASI: DILARANG menggunakan daftar berbutir, simbol strip (-), bullet (•), atau penomoran angka/huruf (1., 2., a., b.) pada isi bagian A.1, A.2, A.3, B, C, D.1, D.2, dan E. Seluruh bagian tersebut WAJIB berupa PARAGRAF NARASI yang rapi (hanya A.4 Dasar yang menggunakan poin a, b, c, d).
4. KEDALAMAN PENALARAN: Jabarkan secara rinci, terstruktur, dan mendalam—khususnya apabila terdapat lampiran Surat Tugas Kemensos, pastikan setiap instruksi/tujuan dalam surat dijawab dan dilaporkan pelaksanaannya secara konkret.

INFORMASI KEGIATAN DARI PENGGUNA:
- Rencana Aksi yang dijalankan: "${rencanaAksi}"
- Ringkasan Catatan Kegiatan Lapangan: "${ringkasanKegiatan}"
- Waktu Pelaksanaan: "${waktuPelaksanaan}"
- Tempat / Lokasi Kegiatan: "${tempatPelaksanaan}"
- Pihak yang Terlibat / Ditemui: "${pihakTerlibat}"
- Nama Petugas: "${nama || "(Belum Diatur)"}"
- NIP: "${nip || "(Belum Diatur)"}"
- Unit Kerja: "${unitKerja || "Direktorat Perlindungan Sosial Non Kebencanaan"}"
- Target Periode: "${targetWaktu || "Periode Berjalan"}"
- Peran Instansi: "${peranInstansi || "Perlindungan dan Jaminan Sosial"}"

${letterheadContext}
${assignmentLetterContext}

RINCIAN PENYUSUNAN SETIAP BAGIAN:
- A. PENDAHULUAN (WAJIB MAKSIMAL 3 PARAGRAF PER SUB-BAB UNTUK A.1, A.2, DAN A.3):
  * 1. Umum: 2-3 paragraf (maksimal 3 paragraf) narasi mengalir mengenai latar belakang penugasan, relevansinya dengan mandat Kementerian Sosial / PKH${hasAttachedDoc || hasManualSuratTugas ? " serta Surat Tugas yang diterbitkan" : ""}, dan peran aktif petugas di lapangan.
  * 2. Maksud dan Tujuan: 2 paragraf (maksimal 3 paragraf) narasi mengalir yang memaparkan maksud pelaksanaan tugas dan target konkret yang hendak dicapai sesuai RHK dan Surat Tugas.
  * 3. Ruang Lingkup: 2 paragraf (maksimal 3 paragraf) narasi mengalir yang merinci cakupan wilayah ("${tempatPelaksanaan}"), sasaran/pihak terlibat ("${pihakTerlibat}"), substansi penugasan, dan waktu pelaksanaan ("${waktuPelaksanaan}").
  * 4. Dasar: Wajib berisi HANYA tiga rujukan hukum berikut secara persis (JANGAN menambahkan poin d atau mencantumkan Surat Tugas pada bagian Dasar):
a. Undang-Undang Nomor 11 Tahun 2009 tentang Kesejahteraan Sosial.
b. Peraturan Menteri Sosial Republik Indonesia Nomor 8 Tahun 2026 tentang Program Keluarga Harapan.
c. Keputusan Direktur Jenderal Perlindungan dan Jaminan Sosial Nomor 20/3/HK.01/3/2025.
- B. KEGIATAN YANG DILAKSANAKAN:
  * 4-5 paragraf narasi kronologis mendalam dari persiapan, kehadiran di lokasi "${tempatPelaksanaan}", koordinasi dengan "${pihakTerlibat}", pelaksanaan setiap mandat/tugas secara detail, penanganan kendala di lapangan, hingga verifikasi akhir dan dokumentasi bukti.
- C. HASIL YANG DICAPAI:
  * 3-4 paragraf narasi deskriptif yang menguraikan capaian terukur, pemenuhan arahan penugasan, respons warga/mitra, dan manfaat langsung bagi kelancaran tugas pada "${unitKerja || "unit kerja"}".
- D. SIMPULAN DAN SARAN:
  * Kesimpulan: 2 paragraf narasi evaluasi menyeluruh atas keterlaksanaan tugas dan kesesuaian terhadap mandat penugasan.
  * Saran: 2 paragraf narasi berkesinambungan yang memuat rekomendasi praktis, tindak lanjut lapangan, dan penguatan koordinasi.
- E. PENUTUP:
  * 2 paragraf narasi penutup pertanggungjawaban pelaksanaan tugas.

Keluarkan HANYA JSON valid sesuai skema yang ditentukan.
`;

    // Build multimodal input array when Surat Tugas file is attached
    const inputParts: Array<
      | { type: "document"; mime_type: "application/pdf"; data: string }
      | { type: "image"; mime_type: "image/jpeg" | "image/png" | "image/webp"; data: string }
      | { type: "text"; text: string }
    > = [];

    if (validatedAttachment) {
      if (validatedAttachment.mimeType === "application/pdf") {
        inputParts.push({
          type: "document",
          mime_type: "application/pdf",
          data: validatedAttachment.rawBase64,
        });
      } else {
        inputParts.push({
          type: "image",
          mime_type: validatedAttachment.mimeType,
          data: validatedAttachment.rawBase64,
        });
      }
    }

    inputParts.push({
      type: "text",
      text: prompt,
    });

    const interaction = await runInteractionWithFallback(
      ai,
      {
        input: validatedAttachment ? inputParts : prompt,
        system_instruction:
          "Anda adalah asisten penyusun laporan resmi Kementerian Sosial RI yang teliti dalam membaca Surat Tugas dan menyusun laporan naratif yang ringkas, padat, serta berbasis bukti.",
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            required: ["pendahuluan", "kegiatanLaksana", "hasilDicapai", "simpulanDanSaran", "penutup", "extractedSuratTugas"],
            properties: {
              pendahuluan: {
                type: "object",
                required: ["umum", "maksudDanTujuan", "ruangLingkup", "dasar"],
                properties: {
                  umum: { type: "string" },
                  maksudDanTujuan: { type: "string" },
                  ruangLingkup: { type: "string" },
                  dasar: { type: "string" },
                },
              },
              kegiatanLaksana: { type: "string" },
              hasilDicapai: { type: "string" },
              simpulanDanSaran: {
                type: "object",
                required: ["kesimpulan", "saran"],
                properties: {
                  kesimpulan: { type: "string" },
                  saran: { type: "string" },
                },
              },
              penutup: { type: "string" },
              extractedSuratTugas: {
                type: "object",
                properties: {
                  nomor: { type: "string", description: "Nomor Surat Tugas persis seperti tertulis di dokumen lampiran, atau string kosong jika tidak ada." },
                  pemberi: { type: "string", description: "Jabatan/pejabat pemberi tugas atau penandatangan Surat Tugas, atau string kosong." },
                  tanggal: { type: "string", description: "Tanggal penerbitan Surat Tugas, atau string kosong." },
                  perihal: { type: "string", description: "Perihal atau maksud singkat penugasan dalam Surat Tugas, atau string kosong." },
                  ringkasanArahan: { type: "string", description: "Ringkasan 1-2 kalimat arahan/mandat utama yang ditemukan di dalam Surat Tugas." },
                },
              },
            },
          },
        },
      },
      { hasAttachment: Boolean(validatedAttachment) }
    );

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      throw new Error("Model AI tidak mengembalikan teks laporan.");
    }

    const capParagraphs = (text: unknown, maxParas: number): string => {
      if (typeof text !== "string") return "";
      const paras = text
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);
      if (paras.length <= maxParas) return paras.join("\n\n");
      const head = paras.slice(0, maxParas - 1);
      const mergedTail = paras.slice(maxParas - 1).join(" ");
      return [...head, mergedTail].join("\n\n");
    };

    const reportJson = JSON.parse(extractJsonString(outputText));
    if (reportJson && reportJson.pendahuluan) {
      reportJson.pendahuluan.umum = capParagraphs(reportJson.pendahuluan.umum, 3);
      reportJson.pendahuluan.maksudDanTujuan = capParagraphs(reportJson.pendahuluan.maksudDanTujuan, 3);
      reportJson.pendahuluan.ruangLingkup = capParagraphs(reportJson.pendahuluan.ruangLingkup, 3);
    }
    if (!validatedAttachment) {
      reportJson.extractedSuratTugas = {
        nomor: "",
        pemberi: "",
        tanggal: "",
        perihal: "",
        ringkasanArahan: "",
      };
    }
    res.json(reportJson);
  } catch (error: any) {
    console.error("Error generating report draft:", error);
    const { status, message } = formatFriendlyAiError(error);
    res.status(status).json({ error: message });
  }
});

// API Route: Polish Section of Report
app.post("/api/report/polish", async (req, res) => {
  try {
    const { sectionTitle, currentContent, instruction, jabatan, rhkUtama } = req.body ?? {};

    if (!currentContent) {
      return res.status(400).json({ error: "Konten yang ingin dipoles tidak boleh kosong." });
    }

    const ai = getGeminiClient();

    const prompt = `
Anda adalah penyunting laporan operasional lapangan Kementerian Sosial RI.
Tugas Anda adalah memoles dan memperluas narasi pada bagian "${sectionTitle}" agar menjadi narasi laporan petugas lapangan yang hidup, mengalir, deskriptif, namun tetap tertib dan profesional.

Informasi Jabatan:
- Jabatan: ${jabatan || "Petugas Lapangan"}
- Rencana Hasil Kerja (RHK) Utama: ${rhkUtama || "Kinerja Utama"}

Instruksi Tambahan: "${instruction || "Perluas narasi laporan petugas lapangan dalam bentuk paragraf narasi tanpa poin-poin/angka"}"

Konten Saat Ini:
"""
${currentContent}
"""

ATURAN UTAMA:
1. Tuliskan dalam bentuk PARAGRAF NARASI yang mengalir rapi.
2. DILARANG menggunakan poin-poin berbutir, simbol (-), bullet (•), atau penomoran angka/huruf (1., 2., a., b.).
3. HANYA keluarkan teks hasil revisi akhir tanpa pengantar, penutup, atau tanda petik.
`;

    const interaction = await runInteractionWithFallback(ai, {
      input: prompt,
    });

    const polishedText = interaction.output_text ? interaction.output_text.trim() : currentContent;
    res.json({ polishedText });
  } catch (error: any) {
    console.error("Error polishing report section:", error);
    const { status, message } = formatFriendlyAiError(error);
    res.status(status).json({ error: message });
  }
});

// Health check endpoint
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, status: "ready" });
});

// Return JSON 404 for unknown API routes instead of falling through to SPA HTML
app.all("/api/*", (_req, res) => {
  res.status(404).json({ error: "Endpoint API tidak ditemukan di server ini." });
});

// Serve frontend assets via Vite during development, or static build in production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server RHK MyASN running on port ${PORT}`);
  });
}

startServer();
