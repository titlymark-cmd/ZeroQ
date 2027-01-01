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
  const startingRef=useRef(false);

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
    if(startingRef.current||cameraOpen)return;
    startingRef.current=true;
    setError("");
    const DetectorClass=(window as DetectorWindow).BarcodeDetector;
    if(!DetectorClass){startingRef.current=false;setError("Your current browser does not expose its built-in QR scanner. Open this page in Chrome and allow camera access, or enter the 10-character code below.");return;}
    if(!navigator.mediaDevices?.getUserMedia){startingRef.current=false;setError("Camera access is unavailable. Open ZeroQ in a secure browser and allow camera permission.");return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}}});
      streamRef.current=stream;
      // Keep the video element mounted even before the camera opens.
      // Otherwise the first tap has no video element to attach the stream to.
      if(!videoRef.current){stream.getTracks().forEach(track=>track.stop());streamRef.current=null;startingRef.current=false;setError("Camera view could not be prepared. Please tap scan again.");return;}
      videoRef.current.srcObject=stream;
      await videoRef.current.play();
      setCameraOpen(true);
      startingRef.current=false;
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
      startingRef.current=false;
      setError("Camera permission was denied or the camera is busy. Allow camera access in your browser settings, then tap scan again.");
      stopCamera();
    }
  };
  return <div className="zeroq-qr-scanner">
    <label className="sr-only" htmlFor="zeroq-admission-token">10-character admission pass code</label>
    <input id="zeroq-admission-token" name="token" value={token} onChange={event=>setToken(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,10))} required minLength={10} maxLength={10} pattern="[A-Za-z0-9]{10}" autoComplete="off" spellCheck={false} placeholder="ENTER OR SCAN PASS CODE"/>
    <button type="button" onClick={cameraOpen?stopCamera:startCamera} className="zeroq-camera-button" aria-label={cameraOpen?"Stop QR camera scanner":"Open the phone camera and scan a ZeroQ admission QR code"}>{cameraOpen?<CameraOff size={20}/>:<Camera size={20}/>} {cameraOpen?"Stop camera":"Tap to scan QR with phone camera"} <Zap size={16}/></button>
    <video ref={videoRef} muted playsInline autoPlay aria-label="Live QR scanner camera preview" style={{display:cameraOpen?"block":"none",width:"100%",maxHeight:"320px",objectFit:"cover",borderRadius:"16px",marginTop:"12px",background:"#020806"}}/>
    {token.length===10&&<p className="zeroq-scan-ready"><CheckCircle2 size={15}/> QR captured — ready to verify</p>}
    {error&&<p role="status" className="zeroq-scan-error">{error}</p>}
    <small>Use the QR on the official ZeroQ admission pass. The server validates the pass and school before recording entry.</small>
  </div>;
}