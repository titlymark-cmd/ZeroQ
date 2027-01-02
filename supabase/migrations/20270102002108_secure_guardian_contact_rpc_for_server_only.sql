-- Guardian contact mutation is invoked only by the trusted server-side
-- MobileSasa OTP service. Do not expose it to anonymous Data API callers.
REVOKE ALL ON FUNCTION public.zeroq_add_guardian_contact(text,text,text,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.zeroq_add_guardian_contact(text,text,text,text,text)
  TO service_role;
