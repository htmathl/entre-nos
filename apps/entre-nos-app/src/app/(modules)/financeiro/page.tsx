import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { FinanceiroDashboard } from "@/components/financeiro/financeiro-dashboard";

export default async function FinanceiroPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/");
  }

  return <FinanceiroDashboard currentUserId={user.id} />;
}
