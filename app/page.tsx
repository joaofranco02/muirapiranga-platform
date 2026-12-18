import { redirect } from "next/navigation";
import { getServerSessionUser } from "@/lib/domain/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const usuario = await getServerSessionUser();
  if (usuario) {
    redirect("/operacoes");
  }
  redirect("/login");
}
