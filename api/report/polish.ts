import { GoogleGenAI } from "@google/genai";

function formatFriendlyAiError(error: any): { status: number; message: string } {
  const raw = String(error?.message || "");
  const code = Number(error?.status || error?.code || 0);

  if (code === 403 || code === 401 || /PERMISSION_DENIED|API_KEY_INVALID|GEMINI_API_KEY/i.test(raw)) {
    return {
      status: 500,
      message: "GEMINI_API_KEY belum diatur atau belum valid di Environment Variables Vercel.",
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
      message: "Layanan AI sedang sangat sibuk atau kehabisan waktu tunggu. Silakan coba kembali.",
    };
  }
  return {
    status: 500,
    message: "Gagal memoles konten laporan dengan AI.",
  };
}

async function parseJsonBody(req: any): Promise<any> {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string") {
    return req.body ? JSON.parse(req.body) : {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req: any, res: any) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Metode tidak diizinkan. Gunakan POST." });
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: "GEMINI_API_KEY belum dikonfigurasi pada Environment Variables Vercel.",
      });
    }

    const body = await parseJsonBody(req);
    const { sectionTitle, currentContent, instruction, jabatan, rhkUtama } = body ?? {};
    if (!currentContent) {
      return res.status(400).json({ error: "Konten yang ingin dipoles tidak boleh kosong." });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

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

    const candidates = ["gemini-3.5-flash-lite", "gemini-helium"];
    let lastError: unknown;
    for (const model of candidates) {
      try {
        const result = await ai.interactions.create({
          model,
          input: prompt,
          generation_config: { thinking_level: "low" },
          store: false,
          stream: false,
        });
        if (result.output_text?.trim()) {
          return res.status(200).json({ polishedText: result.output_text.trim() });
        }
      } catch (err) {
        lastError = err;
        console.warn(`Vercel polish call failed on ${model}:`, (err as any)?.message || err);
      }
    }

    throw lastError || new Error("Gagal memoles konten laporan.");
  } catch (error: any) {
    console.error("Error in Vercel /api/report/polish:", error);
    const { status, message } = formatFriendlyAiError(error);
    return res.status(status).json({ error: message });
  }
}
