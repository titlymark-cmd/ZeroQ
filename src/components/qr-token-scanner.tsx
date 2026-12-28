"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2 } from "lucide-react";

type DetectedCode = { rawValue?: string };
type Detector = { detect: (source: HTMLVideoElement) => Promise<DetectedCode[]> };
type DetectorWindow = Window & { BarcodeDetector?: new (options?: { formats?: string[] }) => Detector };

export default function QrTokenScanner() {
  const [token, setToken] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const stopCamera = () => {
    activeRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  useEffect(() => () => {
    activeRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  const startCamera = async () => {
    setError("");
    const DetectorClass = (window as DetectorWindow).BarcodeDetector;
    if (!DetectorClass) {
      setError("QR camera scanning is not supported in this browser. Enter the 10-character pass code manually.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera access is unavailable. Enter the pass code manually.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (!videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraOpen(true);
      activeRef.current = true;
      const detector = new DetectorClass({ formats: ["qr_code"] });
      const scan = async () => {
        if (!activeRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const raw = codes[0]?.rawValue ?? "";
          const match = raw.toUpperCase().match(/[A-Z0-9]{10}/);
          if (match) {
            setToken(match[0]);
            stopCamera();
            return;
          }
        } catch {
          setError("Could not read that QR code. Keep it steady inside the camera frame.");
        }
        if (activeRef.current) frameRef.current = requestAnimationFrame(scan);
      };
      frameRef.current = requestAnimationFrame(scan);
    } catch {
      setError("Camera permission was denied or the camera is already in use. You can enter the pass code manually.");
      stopCamera();
    }
  };

  return <div className="space-y-2">
    <input type="hidden" name="token" value={token}/>
    <input value={token} onChange={event => setToken(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} required minLength={10} maxLength={10} pattern="[A-Za-z0-9]{10}" placeholder="ADMISSION TOKEN" aria-label="Admission pass code" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-3 font-mono text-center tracking-[.2em] text-white"/>
    <div className="flex items-center gap-2">
      <button type="button" onClick={cameraOpen ? stopCamera : startCamera} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-300/25 bg-emerald-300/[0.08] px-3 py-2.5 text-xs font-semibold text-emerald-100">
        {cameraOpen ? <CameraOff size={15}/> : <Camera size={15}/>}
        {cameraOpen ? "Stop camera" : "Scan QR with camera"}
      </button>
      {token.length === 10 && <span className="inline-flex items-center gap-1 text-xs text-emerald-300"><CheckCircle2 size={14}/> Ready</span>}
    </div>
    <video ref={videoRef} muted playsInline className={cameraOpen ? "max-h-64 w-full rounded-xl border border-emerald-300/20 bg-black object-cover" : "hidden"}/>
    {error && <p role="status" className="text-xs leading-5 text-amber-200">{error}</p>}
    <p className="text-[10px] text-white/40">Scan the learner's ZeroQ QR pass or type the 10-character code.</p>
  </div>;
}
