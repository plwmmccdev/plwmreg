import { redirect, notFound } from "next/navigation";
import { currentUser } from "@/auth";
import { localTestEnabled } from "@/lib/local-test";
import { roles, type Role } from "@/lib/domain";
import Workspace from "@/components/workspace";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ role?: string | string[] }>;
}) {
  const { role } = await searchParams;
  if (
    role &&
    (!localTestEnabled() ||
      typeof role !== "string" ||
      !roles.includes(role as Role))
  )
    notFound();
  const user = await currentUser(role as Role | undefined);
  if (!user) redirect("/login");
  return <Workspace key={user.id + ":" + user.role} user={user} />;
}
