import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getServerSessionUser } from "@/lib/domain/auth";

export const dynamic = "force-dynamic";

export default async function SistemaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const usuario = await getServerSessionUser();
  if (!usuario) {
    redirect("/login");
  }

  return <AppShell usuario={usuario}>{children}</AppShell>;
}
