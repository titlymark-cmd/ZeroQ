"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Zap } from "lucide-react";

type DetectedCode={rawValue?:string};
type Detector={detect:(source:HTMLVideoElement)=>Promise<DetectedCode[]>};
type DetectorWindow=Window&{BarcodeDetector?:new(options?:{formats?:string[]})=>Detector};

function extractToken(raw:string) {
  const value=raw.trim().toUpperCase();
  const direct=value.match(/^[A-Z0-9]{10}$/);
  if(direct)return direct[0];
  try {
    const url=new URL(raw);
    for(const key of ["token","pass","code","admission_token"]){
      const candidate=url.searchParams.get(key)?.toUpperCase().replace(/[^A-Z0-9]/g,"");
      if(candidate&&/^[A-Z0-9]{10}$/.test(candidate))return candidate;
    }
  } catch {}
  const embedded=value.match(/(?:TOKEN|PASS|CODE)[=: /-]*([A-Z0-9]{10})/);
  return embedded?.[1]??"";
}

export default function QrTokenScanner(){
  const [token,setToken]=useState("");
  const [cameraOpen,setCameraOpen]=useState(false);
  const [error,setError]=useState("");
  const videoRef=useRef<HTMLVideoElement>(null);
  const streamRef=useRef<MediaStream|null>(null);
  const frameRef=useRef<number|null>(null);
  const activeRef=useRef(false);
  const busyRef=useRef(false);
  const lastScanRef=useRef(0);

  const stopCamera=useCallback(()=>{
    activeRef.current=false;
    if(frameRef.current!==null)cancelAnimationFrame(frameRef.current);
    frameRef.current=null;
    streamRef.current?.getTracks().forEach(track=>track.stop());
    streamRef.current=null;
    if(videoRef.current)videoRef.current.srcObject=null;
    setCameraOpen(false);
  },[]);
  useEffect(()=>()=>{activeRef.current=false;if(frameRef.current!==null)cancelAnimationFrame(frameRef.current);streamRef.current?.getTracks().forEach(track=>track.stop());},[]);

  const startCamera=async()=>{
    setError("");
    const DetectorClass=(window as DetectorWindow).BarcodeDetector;
    if(!DetectorClass){setError("This browser does not support native QR scanning. Use Chrome on Android or enter the 10-character code below.");return;}
    if(!navigator.mediaDevices?.getUserMedia){setError("Camera access requires HTTPS and browser permission. Enter the pass code manually.");return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}}});
      streamRef.current=stream;
      if(!videoRef.current){stopCamera();return;}
      videoRef.current.srcObject=stream;
      await videoRef.current.play();
      setCameraOpen(true);
      activeRef.current=true;
      const detector=new DetectorClass({formats:["qr_code"]});
      const scan=async()=>{
        if(!activeRef.current||!videoRef.current)return;
        if(document.hidden){frameRef.current=requestAnimationFrame(scan);return;}
        const now=performance.now();
        if(!busyRef.current&&now-lastScanRef.current>=120){
          busyRef.current=true;lastScanRef.current=now;
          try{
            const codes=await detector.detect(videoRef.current);
            const found=codes.map(code=>extractToken(code.rawValue??"")).find(Boolean);
            if(found){setToken(found);stopCamera();return;}
          }catch{setError("QR not clear yet. Hold the pass steady and move closer.");}
          finally{busyRef.current=false;}
        }
        if(activeRef.current)frameRef.current=requestAnimationFrame(scan);
      };
      frameRef.current=requestAnimationFrame(scan);
    }catch{
      setError("Camera permission was denied or the camera is busy. Allow camera access, or enter the code manually.");
      stopCamera();
    }
  };
  return <div className="zeroq-qr-scanner">
    <label className="sr-only" htmlFor="zeroq-admission-token">10-character admission pass code</label>
    <input id="zeroq-admission-token" name="token" value={token} onChange={event=>setToken(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,10))} required minLength={10} maxLength={10} pattern="[A-Za-z0-9]{10}" autoComplete="off" spellCheck={false} placeholder="ENTER OR SCAN PASS CODE"/>
    <button type="button" onClick={cameraOpen?stopCamera:startCamera} className="zeroq-camera-button">{cameraOpen?<CameraOff size={17}/>:<Camera size={17}/>} {cameraOpen?"Stop camera":"Open camera scanner"} <Zap size={14}/></button>
    {cameraOpen&&<video ref={videoRef} muted playsInline autoPlay aria-label="Live QR scanner camera preview"/>}
    {token.length===10&&<p className="zeroq-scan-ready"><CheckCircle2 size={15}/> QR captured — ready to verify</p>}
    {error&&<p role="status" className="zeroq-scan-error">{error}</p>}
    <small>Use the QR on the official ZeroQ admission pass. The server validates the pass and school before recording entry.</small>
  </div>;
}