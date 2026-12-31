import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  User, 
  Sparkles, 
  Check, 
  Trash2, 
  Upload, 
  Type, 
  ChevronDown, 
  ChevronUp, 
  Save, 
  CheckCircle,
  AlertCircle,
  Lock,
  Unlock
} from "lucide-react";
import { GenerationInput } from "../types";

interface ProfileSignatureCardProps {
  inputs: GenerationInput;
  setInputs: React.Dispatch<React.SetStateAction<GenerationInput>>;
  onApplyProfile: (profile: Partial<GenerationInput> & { signatureData?: string }) => void;
}

export const ProfileSignatureCard: React.FC<ProfileSignatureCardProps> = ({ 
  inputs, 
  setInputs,
  onApplyProfile
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const [isSavedNotify, setIsSavedNotify] = useState(false);
  const [sigTab, setSigTab] = useState<"draw" | "upload" | "text">("draw");
  const [typedName, setTypedName] = useState(inputs.nama || "");

  // Signature Canvas Ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  
  // Local profile states
  const [localProfile, setLocalProfile] = useState({
    nama: inputs.nama,
    nip: inputs.nip,
    jabatan: inputs.jabatan,
    unitKerja: inputs.unitKerja,
    tempatPembuatan: inputs.tempatPembuatan || "Jakarta",
    signatureData: inputs.signatureData || ""
  });

  // Track if profile is stored in localStorage
  const [hasStoredProfile, setHasStoredProfile] = useState(false);
  // Lock signature canvas once profile & signature are saved so scrolling won't scribble on it
  const [isSignatureLocked, setIsSignatureLocked] = useState(false);

  // Load saved profile on mount
  useEffect(() => {
    const stored = localStorage.getItem("pkh_saved_profile");
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        setLocalProfile(parsed);
        setHasStoredProfile(true);
        if (parsed.signatureData) {
          setIsSignatureLocked(true);
        }
        // Sync to parent right away so that it is pre-populated
        onApplyProfile(parsed);
        if (parsed.nama) {
          setTypedName(parsed.nama);
        }
      } catch (e) {
        console.error("Gagal membaca profil tersimpan:", e);
      }
    } else {
      // If we don't have stored, let's sync local with whatever parent has (e.g. after a template load)
      setLocalProfile({
        nama: inputs.nama,
        nip: inputs.nip,
        jabatan: inputs.jabatan,
        unitKerja: inputs.unitKerja,
        tempatPembuatan: inputs.tempatPembuatan || "Jakarta",
        signatureData: inputs.signatureData || ""
      });
    }
  }, []);

  // Update local profile states when parent inputs change (e.g., when a template is applied)
  useEffect(() => {
    setLocalProfile((prev) => ({
      ...prev,
      nama: inputs.nama,
      nip: inputs.nip,
      jabatan: inputs.jabatan,
      unitKerja: inputs.unitKerja,
      tempatPembuatan: inputs.tempatPembuatan || "Jakarta",
      signatureData: inputs.signatureData || prev.signatureData
    }));
    if (inputs.nama && !typedName) {
      setTypedName(inputs.nama);
    }
  }, [inputs.nama, inputs.nip, inputs.jabatan, inputs.unitKerja, inputs.tempatPembuatan, inputs.signatureData]);

  // Adjust canvas scale for high DPI displays
  useEffect(() => {
    if (sigTab === "draw" && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.strokeStyle = "#1e3a8a"; // Navy blue ink
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
      }
    }
  }, [sigTab, isOpen, isSignatureLocked]);

  // Canvas Drawing Logic
  const getCoordinates = (e: React.MouseEvent | React.TouchEvent | any) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    
    const rect = canvas.getBoundingClientRect();
    
    // For touches
    if (e.touches && e.touches.length > 0) {
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top
      };
    }
    
    // For mouse
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (isSignatureLocked) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const coords = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(coords.x, coords.y);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (isSignatureLocked || !isDrawing) return;
    e.preventDefault();
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const coords = getCoordinates(e);
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (isSignatureLocked) {
      setIsDrawing(false);
      return;
    }
    if (isDrawing) {
      setIsDrawing(false);
      saveCanvasToState();
    }
  };

  const saveCanvasToState = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Check if canvas is empty
    const isEmpty = isCanvasBlank(canvas);
    if (!isEmpty) {
      const b64Data = canvas.toDataURL("image/png");
      setLocalProfile(prev => ({
        ...prev,
        signatureData: b64Data
      }));
    }
  };

  const isCanvasBlank = (c: HTMLCanvasElement) => {
    const ctx = c.getContext("2d");
    if (!ctx) return true;
    const buffer = new Uint32Array(
      ctx.getImageData(0, 0, c.width, c.height).data.buffer
    );
    return !buffer.some(color => color !== 0);
  };

  const clearCanvas = () => {
    if (isSignatureLocked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setLocalProfile(prev => ({
      ...prev,
      signatureData: ""
    }));
  };

  // Image Upload handler
  const handleUploadSignature = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isSignatureLocked) return;
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setLocalProfile(prev => ({
          ...prev,
          signatureData: event.target?.result as string
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  // Type-to-Signature generator
  const generateTypedSignature = (styleIdx: number) => {
    if (isSignatureLocked) return;
    const name = typedName.trim() || localProfile.nama || "Pegawai";
    
    // Create temporary canvas
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = 400;
    tempCanvas.height = 150;
    const ctx = tempCanvas.getContext("2d");
    if (!ctx) return;

    // Clear context
    ctx.clearRect(0, 0, 400, 150);
    
    // Smooth text drawing
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    
    // Choose font & style
    if (styleIdx === 1) {
      ctx.font = "italic 42px 'Brush Script MT', 'Comic Sans MS', cursive";
      ctx.fillStyle = "#1e3a8a"; // Navy
    } else if (styleIdx === 2) {
      ctx.font = "italic 38px 'Lucida Handwriting', 'Segoe Script', cursive";
      ctx.fillStyle = "#0f172a"; // Dark charcoal
    } else {
      ctx.font = "italic 44px 'Edwardian Script ITC', 'Apple Chancery', cursive";
      ctx.fillStyle = "#16a34a"; // Green-ish calligraphic
    }

    // Write name
    ctx.fillText(name, 200, 70);

    // Draw an organic underlining signature trail
    ctx.strokeStyle = styleIdx === 1 ? "#1e40af" : styleIdx === 2 ? "#334155" : "#15803d";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(80, 105);
    ctx.bezierCurveTo(150, 115, 250, 95, 320, 110);
    ctx.stroke();

    const dataUrl = tempCanvas.toDataURL("image/png");
    setLocalProfile(prev => ({
      ...prev,
      signatureData: dataUrl
    }));
  };

  // Save the entire profile to localstorage and sync to parent
  const handleSaveProfile = () => {
    // Validate required parts
    if (!localProfile.nama) {
      alert("Harap lengkapi nama pegawai di profil Anda");
      return;
    }

    localStorage.setItem("pkh_saved_profile", JSON.stringify(localProfile));
    setHasStoredProfile(true);
    setIsSignatureLocked(Boolean(localProfile.signatureData));
    onApplyProfile(localProfile);
    
    // Trigger Success Notification bubble
    setIsSavedNotify(true);
    setTimeout(() => {
      setIsSavedNotify(false);
    }, 4500);
  };

  const handleDeleteProfile = () => {
    if (confirm("Apakah Anda yakin ingin menghapus data profil yang tersimpan di browser ini?")) {
      localStorage.removeItem("pkh_saved_profile");
      setHasStoredProfile(false);
      setIsSignatureLocked(false);
      setLocalProfile({
        nama: "",
        nip: "",
        jabatan: "",
        unitKerja: "",
        tempatPembuatan: "Jakarta",
        signatureData: ""
      });
      // Clear parent form as well
      onApplyProfile({
        nama: "",
        nip: "",
        jabatan: "",
        unitKerja: "",
        tempatPembuatan: "Jakarta",
        signatureData: ""
      });
    }
  };

  return (
    <div className="bg-surface rounded-3xl border border-border-soft shadow-xs overflow-hidden no-print">
      {/* Header Banner */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="w-full text-left bg-surface-muted border-b border-border-soft px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-accent-soft/60 transition-colors select-none min-h-[60px]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center border border-border-soft shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-ink flex flex-wrap items-center gap-2 leading-snug">
              <span className="truncate">Profil Pegawai &amp; Tanda Tangan</span>
              {hasStoredProfile && (
                <span className="text-[11px] font-semibold text-accent flex items-center gap-1 shrink-0">
                  <Check className="w-3.5 h-3.5" /> Tersimpan
                </span>
              )}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5 line-clamp-1">
              Simpan biodata dan TTE sekali agar otomatis terisi di laporan baru.
            </p>
          </div>
        </div>
        <div className="text-accent shrink-0 p-1">
          {isOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </div>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="p-4 sm:p-6 space-y-6">
              
              {isSavedNotify && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-accent-soft/70 border border-border-strong text-ink rounded-2xl p-4 flex items-start gap-3"
                >
                  <CheckCircle className="w-5 h-5 text-accent shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm">
                    <p className="font-bold">Profil berhasil disimpan permanen</p>
                    <p className="text-ink-muted mt-0.5">
                      Biodata dan tanda tangan tersimpan di browser ini dan layar tanda tangan dikunci agar tidak tercoret saat di-scroll.
                    </p>
                  </div>
                </motion.div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                
                {/* Section A: Biodata Form */}
                <div className="space-y-4">
                  <div className="border-b border-border-soft pb-2">
                    <span className="text-xs font-bold text-accent uppercase tracking-wider block">
                      A. Biodata Pegawai
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                        Nama Lengkap &amp; Gelar <span className="text-red-700">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Sri Wahyuni, S.Pd., M.A."
                        value={localProfile.nama}
                        onChange={(e) => {
                          setLocalProfile({ ...localProfile, nama: e.target.value });
                          setTypedName(e.target.value);
                        }}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                        Nomor Induk Pegawai (NIP / NIK)
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: 19851120 201101 2 003"
                        value={localProfile.nip}
                        onChange={(e) => setLocalProfile({ ...localProfile, nip: e.target.value })}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                          Jabatan Pelapor
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Pendamping PKH"
                          value={localProfile.jabatan}
                          onChange={(e) => setLocalProfile({ ...localProfile, jabatan: e.target.value })}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                          Unit Kerja
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: PPKH Kec. Baki"
                          value={localProfile.unitKerja}
                          onChange={(e) => setLocalProfile({ ...localProfile, unitKerja: e.target.value })}
                          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink-muted mb-1.5">
                        Tempat Penandatangan Dokumen
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Sukoharjo"
                        value={localProfile.tempatPembuatan}
                        onChange={(e) => setLocalProfile({ ...localProfile, tempatPembuatan: e.target.value })}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-border-strong/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 text-base sm:text-sm bg-surface-raised text-ink placeholder:text-ink-subtle"
                      />
                    </div>
                  </div>
                </div>

                {/* Section B: Signature Widget */}
                <div className="space-y-4">
                  <div className="border-b border-border-soft pb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-accent uppercase tracking-wider block">
                      B. Tanda Tangan Elektronik
                    </span>
                    {isSignatureLocked ? (
                      <span className="text-accent text-[11px] font-semibold flex items-center gap-1 shrink-0">
                        <Lock className="w-3.5 h-3.5" /> Terkunci
                      </span>
                    ) : localProfile.signatureData ? (
                      <span className="text-accent text-[11px] font-semibold shrink-0">
                        ✓ Siap Disimpan
                      </span>
                    ) : null}
                  </div>

                  {/* Signature Method Selector Tabs */}
                  <div className={`grid grid-cols-3 gap-1 bg-canvas-soft p-1 rounded-xl border border-border-soft/60 ${isSignatureLocked ? "opacity-65" : ""}`}>
                    <button
                      type="button"
                      disabled={isSignatureLocked}
                      onClick={() => setSigTab("draw")}
                      className={`min-h-[40px] py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        sigTab === "draw"
                          ? "bg-surface-raised text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      } ${isSignatureLocked ? "cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      Gambar
                    </button>
                    <button
                      type="button"
                      disabled={isSignatureLocked}
                      onClick={() => setSigTab("upload")}
                      className={`min-h-[40px] py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        sigTab === "upload"
                          ? "bg-surface-raised text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      } ${isSignatureLocked ? "cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      Unggah
                    </button>
                    <button
                      type="button"
                      disabled={isSignatureLocked}
                      onClick={() => setSigTab("text")}
                      className={`min-h-[40px] py-2 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        sigTab === "text"
                          ? "bg-surface-raised text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      } ${isSignatureLocked ? "cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      Ketik
                    </button>
                  </div>

                  {/* Tab Body Contents */}
                  <div className="bg-surface-muted/70 rounded-2xl p-3.5 sm:p-4 border border-border-soft min-h-[185px] flex flex-col justify-between">
                    
                    {sigTab === "draw" && (
                      <div className="space-y-3">
                        <p className="text-xs text-ink-muted">
                          {isSignatureLocked
                            ? "Kanvas dinonaktifkan karena profil & tanda tangan sudah disimpan agar aman saat di-scroll."
                            : "Gunakan jari atau mouse untuk menandatangani di kotak berikut:"}
                        </p>
                        <div className="relative border border-border-strong rounded-xl overflow-hidden bg-white shadow-inner">
                          <canvas
                            ref={canvasRef}
                            width={320}
                            height={120}
                            onMouseDown={startDrawing}
                            onMouseMove={draw}
                            onMouseUp={stopDrawing}
                            onMouseLeave={stopDrawing}
                            onTouchStart={startDrawing}
                            onTouchMove={draw}
                            onTouchEnd={stopDrawing}
                            className={`w-full h-[120px] block ${
                              isSignatureLocked
                                ? "pointer-events-none opacity-40 touch-auto"
                                : "cursor-crosshair touch-none"
                            }`}
                          />
                          {isSignatureLocked ? (
                            <div className="absolute inset-0 bg-canvas-soft/85 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2.5 p-3 text-center">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                                <Lock className="w-4 h-4 text-accent" />
                                Layar tanda tangan dikunci
                              </div>
                              <button
                                type="button"
                                onClick={() => setIsSignatureLocked(false)}
                                className="min-h-[40px] px-4 py-2 bg-surface-raised hover:bg-accent-soft text-ink border border-border-strong rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                              >
                                <Unlock className="w-3.5 h-3.5 text-accent" />
                                Ubah Tanda Tangan
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={clearCanvas}
                              aria-label="Bersihkan Gambar"
                              className="absolute bottom-2 right-2 min-w-[38px] min-h-[38px] flex items-center justify-center bg-danger-bg text-danger-ink rounded-xl hover:bg-danger-hover border border-danger-border transition-colors cursor-pointer"
                              title="Bersihkan Gambar"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {sigTab === "upload" && (
                      <div className="space-y-3 flex flex-col items-center justify-center py-2">
                        <p className="text-xs text-ink-muted text-center">
                          {isSignatureLocked
                            ? "Unggah tanda tangan dinonaktifkan karena profil sudah disimpan."
                            : "Unggah foto scan tanda tangan (PNG transparan disarankan):"}
                        </p>
                        <label
                          className={`w-full flex flex-col items-center justify-center px-4 py-6 border-2 border-dashed rounded-xl transition-colors bg-surface-raised ${
                            isSignatureLocked
                              ? "border-border-soft opacity-60 cursor-not-allowed"
                              : "border-border-strong hover:border-accent hover:bg-accent-soft/30 cursor-pointer"
                          }`}
                        >
                          <Upload className="w-6 h-6 text-accent mb-2" />
                          <span className="text-xs text-ink font-bold">Pilih Berkas Foto TTD</span>
                          <span className="text-[11px] text-ink-subtle mt-1">PNG, JPG, atau GIF (Maks. 3 MB)</span>
                          <input 
                            type="file" 
                            accept="image/*" 
                            disabled={isSignatureLocked}
                            onChange={handleUploadSignature}
                            className="hidden" 
                          />
                        </label>
                      </div>
                    )}

                    {sigTab === "text" && (
                      <div className={`space-y-3 bg-surface-raised p-3.5 rounded-xl border border-border-soft ${isSignatureLocked ? "opacity-60" : ""}`}>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-semibold text-ink-muted">
                            Nama untuk Tanda Tangan
                          </label>
                          <input
                            type="text"
                            disabled={isSignatureLocked}
                            placeholder="Ketik inisial atau nama Anda"
                            value={typedName}
                            onChange={(e) => setTypedName(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-border-strong/80 text-base sm:text-sm bg-surface focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </div>
                        
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-ink-muted">
                            Pilih Gaya Tulisan:
                          </span>
                          <div className="grid grid-cols-3 gap-2">
                            <button
                              type="button"
                              disabled={isSignatureLocked}
                              onClick={() => generateTypedSignature(1)}
                              className="min-h-[40px] py-2 px-2 bg-accent-soft/70 text-ink rounded-xl text-[11px] font-bold border border-border-strong hover:bg-accent-soft transition-colors disabled:cursor-not-allowed cursor-pointer"
                            >
                              Biru
                            </button>
                            <button
                              type="button"
                              disabled={isSignatureLocked}
                              onClick={() => generateTypedSignature(2)}
                              className="min-h-[40px] py-2 px-2 bg-surface-muted text-ink rounded-xl text-[11px] font-bold border border-border-soft hover:bg-canvas-soft transition-colors font-serif disabled:cursor-not-allowed cursor-pointer"
                            >
                              Hitam
                            </button>
                            <button
                              type="button"
                              disabled={isSignatureLocked}
                              onClick={() => generateTypedSignature(3)}
                              className="min-h-[40px] py-2 px-2 bg-success-bg text-success-ink rounded-xl text-[11px] font-bold border border-success-border hover:bg-success-hover transition-colors italic disabled:cursor-not-allowed cursor-pointer"
                            >
                              Klasik
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Preview Area for what is selected */}
                    {localProfile.signatureData && (
                      <div className="mt-3 bg-surface-raised p-3 rounded-xl border border-border-soft flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-[11px] text-ink-muted block font-semibold">
                            Pratinjau TTD Aktif
                          </span>
                          <img 
                            src={localProfile.signatureData} 
                            alt="Signature Preview" 
                            className="h-[44px] max-w-[160px] object-contain mt-1 block select-none bg-white border border-border-soft rounded-lg p-1"
                          />
                        </div>
                        {isSignatureLocked ? (
                          <button
                            type="button"
                            onClick={() => setIsSignatureLocked(false)}
                            className="min-h-[40px] px-3 py-2 bg-accent-soft text-ink rounded-xl hover:bg-canvas transition-colors border border-border-strong text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <Unlock className="w-3.5 h-3.5 text-accent" /> Ubah TTD
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setLocalProfile({ ...localProfile, signatureData: "" })}
                            className="min-h-[40px] px-3 py-2 bg-danger-bg text-danger-ink rounded-xl hover:bg-danger-hover border border-danger-border transition-colors text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Action row */}
              <div className="pt-4 border-t border-border-soft flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2 text-xs text-ink-muted">
                  <AlertCircle className="w-4 h-4 text-accent shrink-0 mt-0.5 sm:mt-0" />
                  <span>Profil &amp; tanda tangan disimpan lokal di perangkat Anda.</span>
                </div>
                <div className="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
                  {hasStoredProfile && (
                    <button
                      type="button"
                      onClick={handleDeleteProfile}
                      className="min-h-[44px] px-4 py-2.5 bg-danger-bg text-danger-ink font-bold hover:bg-danger-hover text-xs rounded-xl border border-danger-border transition-colors cursor-pointer"
                    >
                      Hapus Simpanan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    className="min-h-[48px] px-5 py-3 bg-accent text-accent-ink font-bold hover:bg-accent-hover text-sm rounded-xl shadow-xs flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    Simpan Profil &amp; TTE
                  </button>
                </div>
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
