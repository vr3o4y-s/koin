import { AuthForm } from "@/components/auth-form";
import { requestPasswordReset } from "@/app/login/actions";

export default function ForgotPasswordPage() {
  return <AuthForm mode="forgot" action={requestPasswordReset} />;
}
