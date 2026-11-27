import { ForgotForm } from "./form";

export const metadata = { title: "Reset password · HuzefAI" };

export default function ForgotPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-navy-950 px-4 text-white">
      <ForgotForm />
    </main>
  );
}
