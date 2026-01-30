import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/components/ui/sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, AlertCircle } from "lucide-react";

/**
 * Handles email confirmation redirect from Supabase.
 * When the user clicks "Confirm Email" in the email:
 * - If the link points to our app with token_hash (custom template): we call verifyOtp()
 *   which tells Supabase to set email_confirmed_at = now() and returns a session.
 * - If Supabase redirects here with hash (#access_token=...) or code (?code=...):
 *   we exchange for session. Supabase has already set email_confirmed_at when the user
 *   hit the verify URL on Supabase's domain.
 * After success, user is redirected to / and can log in.
 */
const AuthCallback = () => {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"processing" | "success" | "error">("processing");

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash?.replace("#", "") || "");
      const token_hash = params.get("token_hash") || hashParams.get("token_hash");
      const type = params.get("type") || hashParams.get("type") || "email";
      const code = params.get("code");
      const access_token = hashParams.get("access_token");
      const refresh_token = hashParams.get("refresh_token");

      try {
        // 1) Token hash in URL (e.g. custom confirm link to our app) -> verifyOtp updates DB (email_confirmed_at)
        if (token_hash) {
          console.log("[AuthCallback] Verifying OTP (token_hash present); type:", type);
          const { data, error: verifyError } = await supabase.auth.verifyOtp({
            token_hash,
            type: type === "signup" ? "email" : (type as "email" | "recovery" | "invite" | "email_change"),
          });
          if (cancelled) return;
          if (verifyError) {
            console.error("[AuthCallback] verifyOtp failed:", verifyError.message);
            setError(verifyError.message || "Invalid or expired confirmation link.");
            setStatus("error");
            return;
          }
          console.log("[AuthCallback] verifyOtp success; email_confirmed_at updated for user:", data?.user?.id);
          setStatus("success");
          toast.success("Email confirmed! You can now log in.");
          navigate("/", { replace: true });
          return;
        }

        // 2) PKCE code in query
        if (code) {
          console.log("[AuthCallback] Exchanging code for session (PKCE)");
          const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (cancelled) return;
          if (exchangeError) {
            console.error("[AuthCallback] exchangeCodeForSession failed:", exchangeError.message);
            setError(exchangeError.message || "Invalid or expired link.");
            setStatus("error");
            return;
          }
          console.log("[AuthCallback] Session established; user:", data?.user?.id);
          setStatus("success");
          toast.success("Email confirmed! You are now signed in.");
          navigate("/", { replace: true });
          return;
        }

        // 3) Hash fragment with tokens (implicit flow)
        if (access_token && refresh_token) {
          console.log("[AuthCallback] Setting session from hash");
          const { error: setError_ } = await supabase.auth.setSession({ access_token, refresh_token });
          if (cancelled) return;
          if (setError_) {
            console.error("[AuthCallback] setSession failed:", setError_.message);
            setError(setError_.message || "Invalid session.");
            setStatus("error");
            return;
          }
          setStatus("success");
          toast.success("Email confirmed! You are now signed in.");
          navigate("/", { replace: true });
          return;
        }

        // 4) No token/code/hash -> maybe already confirmed and redirected; try existing session
        const { data: { session } } = await supabase.auth.getSession();
        if (cancelled) return;
        if (session) {
          setStatus("success");
          navigate("/", { replace: true });
          return;
        }

        setError("No confirmation token found. Please use the link from your email.");
        setStatus("error");
      } catch (err: unknown) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "Confirmation failed.";
        console.error("[AuthCallback] Error:", err);
        setError(message);
        setStatus("error");
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  if (status === "processing") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-primary/5 via-background to-accent/5">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin" />
              Confirming your email
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">Please wait while we verify your email address.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-primary/5 via-background to-accent/5">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              Confirmation failed
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
            <p className="text-sm text-muted-foreground">
              Please try logging in again or request a new confirmation email from the sign-up page.
            </p>
            <button
              type="button"
              className="text-primary hover:underline font-medium"
              onClick={() => navigate("/login", { replace: true })}
            >
              Go to login
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return null;
};

export default AuthCallback;
