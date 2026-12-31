"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type School = { id:string; name:string; county:string|null; gender_type:string|null; boarding_type:string|null; pathways:string[]|null; cluster:string|null; verified:boolean; is_active:boolean; onboarding_status:string };
const statusLabel: Record<string,string> = { registered:"Registered", pending:"Listed · awaiting confirmation", not_registered:"Not registered" };

function AnimatedCount({ value }: { value:number }) {
  const [count,setCount]=useState(0);
  const ref=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    const node=ref.current;
    if(!node)return;
    let frame=0;
    let started=false;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting||started)return;
      started=true;
      const start=performance.now();
      const duration=1500;
      const tick=(now:number)=>{
        const progress=Math.min((now-start)/duration,1);
        const eased=1-Math.pow(1-progress,3);
        setCount(Math.round(value*eased));
        if(progress<1)frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
      observer.disconnect();
    },{threshold:0.45});
    observer.observe(node);
    return()=>{observer.disconnect();cancelAnimationFrame(frame);};
  },[value]);
  return <span ref={ref}>{count.toLocaleString("en-KE")}</span>;
}

export function PublicSchoolsDirectory() {
  const [schools,setSchools]=useState<School[]>([]);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [query,setQuery]=useState("");
  const [county,setCounty]=useState("");
  const [boarding,setBoarding]=useState("");
  const [gender,setGender]=useState("");
  const [pathway,setPathway]=useState("");
  const [status,setStatus]=useState("");
  useEffect(()=>{
    let active=true;
    const loadSchools=async()=>{
      try {
        const supabase=createClient();
        const {data,error}=await supabase.from("schools").select("id,name,county,gender_type,boarding_type,pathways,cluster,verified,is_active,onboarding_status").eq("is_active",true).order("name");
        if(error) throw error;
        if(active) setSchools((data??[]) as School[]);
      } catch(error) {
        console.error("ZeroQ school directory failed",error);
        if(active) setLoadError("The school directory could not load. Check your connection and try again.");
      } finally {
        if(active) setLoading(false);
      }
    };
    void loadSchools();
    return()=>{active=false;};
  },[]);
  const counties=useMemo(()=>Array.from(new Set(schools.map(s=>s.county).filter(Boolean) as string[])).sort(),[schools]);
  const filtered=schools.filter(s=>
    s.name.toLowerCase().includes(query.toLowerCase()) &&
    (!county||s.county===county) &&
    (!boarding||s.boarding_type===boarding||s.boarding_type==="Day and boarding") &&
    (!gender||s.gender_type===gender) &&
    (!pathway||(s.pathways??[]).includes(pathway)) &&
    (!status||s.onboarding_status===status)
  );
  return <section className="schools-directory">
    <div className="schools-heading"><div><span className="eyebrow">SENIOR SCHOOL DIRECTORY</span><h2>Find a senior <em>school.</em></h2><p>Search and compare schools listed on ZeroQ. Listings are not endorsements or confirmed partnerships.</p></div><div className="schools-count"><strong><AnimatedCount value={schools.length}/>{schools.length>=200?"+":""}</strong><small>schools listed</small></div></div>
    <div className="school-filters">
      <label className="school-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by school name"/></label>
      <select aria-label="County" value={county} onChange={e=>setCounty(e.target.value)}><option value="">All counties</option>{counties.map(c=><option key={c}>{c}</option>)}</select>
      <select aria-label="Boarding type" value={boarding} onChange={e=>setBoarding(e.target.value)}><option value="">Boarding or day</option><option>Boarding</option><option>Day</option></select>
      <select aria-label="Gender" value={gender} onChange={e=>setGender(e.target.value)}><option value="">Boys, girls, mixed</option><option>Boys</option><option>Girls</option><option>Mixed</option></select>
      <select aria-label="Pathway" value={pathway} onChange={e=>setPathway(e.target.value)}><option value="">Any pathway</option><option>STEM</option><option>Social Sciences</option><option>Arts and Sports Science</option></select>
      <select aria-label="Registration status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="registered">Registered</option><option value="pending">Pending confirmation</option><option value="not_registered">Not registered</option></select>
    </div>
    <div className="schools-results-line"><span><SlidersHorizontal size={15}/> {loading?"Loading directory…":`Showing ${filtered.length} of ${schools.length} listed schools`}</span><button onClick={()=>{setQuery("");setCounty("");setBoarding("");setGender("");setPathway("");setStatus("");}}>Clear filters</button></div>
    {loadError&&<div className="schools-empty" role="alert">{loadError} <button type="button" onClick={()=>{setLoading(true);setLoadError("");const supabase=createClient();supabase.from("schools").select("id,name,county,gender_type,boarding_type,pathways,cluster,verified,is_active,onboarding_status").eq("is_active",true).order("name").then(({data,error})=>{if(error)setLoadError("The school directory could not load. Please try again.");else setSchools((data??[]) as School[]);setLoading(false);});}}>Retry</button></div>}
    <div className="schools-grid">{filtered.map(s=><article className="school-card" key={s.id}><div className="school-card-top"><span className="school-monogram">{s.name.split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</span><span className={"school-status status-"+s.onboarding_status}>{statusLabel[s.onboarding_status]??"Awaiting confirmation"}</span></div><h3>{s.name}</h3><p>{[s.county,s.gender_type,s.boarding_type].filter(Boolean).join(" · ")||"School details awaiting confirmation"}</p><div className="school-card-bottom"><span>{(s.pathways??[]).join(" · ")||"Pathways pending"}</span><small>{s.verified?"Details verified":"Details unverified"}</small></div></article>)}</div>
    {!loading&&!filtered.length&&<div className="schools-empty">No schools match these filters. Try a wider search.</div>}
    <p className="directory-note">The directory currently contains {schools.length} school records. A listing does not mean a school has joined ZeroQ or confirmed its details. Contact and school information is being verified.</p>
  </section>;
}
