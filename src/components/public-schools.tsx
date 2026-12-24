"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type School = { id:string; name:string; county:string|null; gender_type:string|null; boarding_type:string|null; pathways:string[]|null; cluster:string|null; verified:boolean; is_active:boolean; onboarding_status:string };
const statusLabel: Record<string,string> = { registered:"Registered", pending:"Pending", not_registered:"Not registered" };

export function PublicSchoolsDirectory() {
  const [schools,setSchools]=useState<School[]>([]);
  const [loading,setLoading]=useState(true);
  const [query,setQuery]=useState("");
  const [county,setCounty]=useState("");
  const [boarding,setBoarding]=useState("");
  const [gender,setGender]=useState("");
  const [pathway,setPathway]=useState("");
  const [status,setStatus]=useState("");
  useEffect(()=>{const supabase=createClient();supabase.from("schools").select("id,name,county,gender_type,boarding_type,pathways,cluster,verified,is_active,onboarding_status").eq("is_active",true).order("name").then(({data})=>{setSchools((data??[]) as School[]);setLoading(false);});},[]);
  const counties=useMemo(()=>Array.from(new Set(schools.map(s=>s.county).filter(Boolean) as string[])).sort(),[schools]);
  const filtered=schools.filter(s=>
    s.name.toLowerCase().includes(query.toLowerCase()) &&
    (!county||s.county===county) &&
    (!boarding||s.boarding_type===boarding||s.boarding_type==="Day and boarding"&&boarding==="Boarding") &&
    (!gender||s.gender_type===gender) &&
    (!pathway||(s.pathways??[]).includes(pathway)) &&
    (!status||s.onboarding_status===status)
  );
  return <section className="schools-directory">
    <div className="schools-heading"><div><span className="eyebrow">SENIOR SCHOOL DIRECTORY</span><h2>Find a senior <em>school.</em></h2><p>Search and compare the schools currently listed on ZeroQ.</p></div><div className="schools-count">{filtered.length}<small>schools found</small></div></div>
    <div className="school-filters">
      <label className="school-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by school name"/></label>
      <select aria-label="County" value={county} onChange={e=>setCounty(e.target.value)}><option value="">All counties</option>{counties.map(c=><option key={c}>{c}</option>)}</select>
      <select aria-label="Boarding type" value={boarding} onChange={e=>setBoarding(e.target.value)}><option value="">Boarding or day</option><option>Boarding</option><option>Day</option></select>
      <select aria-label="Gender" value={gender} onChange={e=>setGender(e.target.value)}><option value="">Boys, girls, mixed</option><option>Boys</option><option>Girls</option><option>Mixed</option></select>
      <select aria-label="Pathway" value={pathway} onChange={e=>setPathway(e.target.value)}><option value="">Any pathway</option><option>STEM</option><option>Social Sciences</option><option>Arts and Sports</option></select>
      <select aria-label="Registration status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="registered">Registered</option><option value="pending">Pending</option><option value="not_registered">Not registered</option></select>
    </div>
    <div className="schools-results-line"><span><SlidersHorizontal size={15}/> {loading?"Loading directory…":`Showing ${filtered.length} of ${schools.length} listed schools`}</span><button onClick={()=>{setQuery("");setCounty("");setBoarding("");setGender("");setPathway("");setStatus("");}}>Clear filters</button></div>
    <div className="schools-grid">{filtered.map(s=><article className="school-card" key={s.id}><div className="school-card-top"><span className="school-monogram">{s.name.split(/\\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</span><span className={"school-status status-"+s.onboarding_status}>{statusLabel[s.onboarding_status]??"Pending"}</span></div><h3>{s.name}</h3><p>{[s.county,s.gender_type,s.boarding_type].filter(Boolean).join(" · ")||"School details awaiting confirmation"}</p><div className="school-card-bottom"><span>{(s.pathways??[]).join(" · ")||"Pathways pending"}</span><small>{s.verified?"Details verified":"Details unverified"}</small></div></article>)}</div>
    {!loading&&!filtered.length&&<div className="schools-empty">No schools match these filters. Try a wider search.</div>}
    <p className="directory-note">The directory currently contains {schools.length} school records. A school’s listing does not mean it has joined ZeroQ or confirmed its details.</p>
  </section>;
}
