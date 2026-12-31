"use client";

import jsQR from "jsqr";
import { useCallback,useEffect,useRef,useState } from "react";
import { Camera,CameraOff,CheckCircle2,Zap,ScanLine } from "lucide-react";

type DetectedCode={rawValue?:string};
type Detector={detect:(source:HTMLVideoElement)=>Promise<DetectedCode[]>};
type DetectorWindow=Window&{BarcodeDetector?:new(options?:{formats?:string[]})=>Detector};

function extractToken(raw:string){
 const value=raw.trim().toUpperCase();
 const direct=value.match(/^[A-Z0-9]{10}$/);if(direct)return direct[0];
 try{const url=new URL(raw);for(const key of ["token","pass","code","admission_token"]){const v=url.searchParams.get(key)?.toUpperCase().replace(/[^A-Z0-9]/g,"");if(v&&/^[A-Z0-9]{10}$/.test(v))return v;}}catch{}
 return value.match(/(?:TOKEN|PASS|CODE)[=: /-]*([A-Z0-9]{10})/)?.[1]??"";
}

export default function QrTokenScanner(){
 const [token,setToken]=useState("");
 const [cameraOpen,setCameraOpen]=useState(false);
 const [error,setError]=useState("");
 const videoRef=useRef<HTMLVideoElement>(null);
 const canvasRef=useRef<HTMLCanvasElement>(null);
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
  setError("");setToken("");
  if(!navigator.mediaDevices?.getUserMedia){setError("Camera access requires HTTPS and browser permission. Enter the 10-character code manually.");return;}
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}}});
   streamRef.current=stream;
   const video=videoRef.current;
   if(!video){stream.getTracks().forEach(t=>t.stop());return;}
   video.srcObject=stream;
   await video.play();
   setCameraOpen(true);activeRef.current=true;
   const DetectorClass=(window as DetectorWindow).BarcodeDetector;
   const detector=DetectorClass?new DetectorClass({formats:["qr_code"]}):null;
   const scan=async()=>{
    if(!activeRef.current||!videoRef.current)return;
    if(document.hidden){frameRef.current=requestAnimationFrame(scan);return;}
    if(!busyRef.current&&performance.now()-lastScanRef.current>160&&video.readyState>=2){
     busyRef.current=true;lastScanRef.current=performance.now();
     try{
      let found="";
      if(detector){const codes=await detector.detect(video);found=codes.map(c=>extractToken(c.rawValue??"")).find(Boolean)??"";}
      else{
       const canvas=canvasRef.current;
       if(canvas){const width=video.videoWidth,height=video.videoHeight;if(width&&height){canvas.width=width;canvas.height=height;const ctx=canvas.getContext("2d",{willReadFrequently:true});if(ctx){ctx.drawImage(video,0,0,width,height);const frame=ctx.getImageData(0,0,width,height);found=extractToken(jsQR(frame.data,width,height,{inversionAttempts:"attemptBoth"})?.data??"");}}}
      }
      if(found){setToken(found);stopCamera();return;}
     }catch{setError("QR not clear yet. Keep the full code inside the frame and hold steady.");}
     finally{busyRef.current=false;}
    }
    if(activeRef.current)frameRef.current=requestAnimationFrame(scan);
   };
   frameRef.current=requestAnimationFrame(scan);
  }catch(e){
   const name=e instanceof DOMException?e.name:"";
   setError(name==="NotAllowedError"?"Camera permission is blocked. Allow camera access in your browser settings.":name==="NotFoundError"?"No camera was found on this device.":"Could not open the camera. Close other camera apps and try again.");
   stopCamera();
  }
 };
 return <div className="zeroq-qr-scanner">
  <label className="sr-only" htmlFor="zeroq-admission-token">10-character admission pass code</label>
  <input id="zeroq-admission-token" name="token" value={token} onChange={e=>setToken(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,10))} required minLength={10} maxLength={10} pattern="[A-Za-z0-9]{10}" autoComplete="off" spellCheck={false} placeholder="ENTER OR SCAN PASS CODE"/>
  <button type="button" onClick={cameraOpen?stopCamera:startCamera} className="zeroq-camera-button">{cameraOpen?<CameraOff size={18}/>:<Camera size={18}/>} {cameraOpen?"Stop camera":"Open camera scanner"} <Zap size={15}/></button>
  {cameraOpen&&<div className="zeroq-camera-frame"><video ref={videoRef} muted playsInline autoPlay aria-label="Live QR scanner camera preview"/><div className="zeroq-camera-guide"><span/></div><p><ScanLine size={15}/> Fit the whole QR code inside the square</p></div>}
  <canvas ref={canvasRef} className="sr-only"/>
  {token.length===10&&<p className="zeroq-scan-ready"><CheckCircle2 size={15}/> QR captured — ready to verify</p>}
  {error&&<p role="status" className="zeroq-scan-error">{error}</p>}
  <small>Use the QR on the official ZeroQ admission pass. The server validates the pass and school before recording entry.</small>
 </div>;
}
