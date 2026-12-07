import { AuthForm } from "@/components/auth-form";
import { resetPassword } from "@/app/login/actions";

// Reached from the reset email's link, which logs the person in first (see /auth/confirm)
export default function ResetPasswordPage() {
  return <AuthForm mode="reset" action={resetPassword} />;
}
