import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import Workspace from "@/components/workspace";
export const dynamic = "force-dynamic";
export default async function Home() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return <Workspace key={user.id + ":" + user.role} user={user} />;
}
