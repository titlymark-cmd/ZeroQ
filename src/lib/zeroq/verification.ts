export async function runRulesVerification(supabase: any, applicationId: string) {
  const { data, error } = await supabase.rpc("zeroq_run_rules_verification", { p_application: applicationId });
  if (error) throw new Error(error.message);
  if (!data || !["provisionally_verified", "flagged"].includes(data.outcome)) {
    throw new Error("Verification returned an unexpected result.");
  }
  return data as { outcome: "provisionally_verified" | "flagged"; findings: unknown[]; message: string };
}
