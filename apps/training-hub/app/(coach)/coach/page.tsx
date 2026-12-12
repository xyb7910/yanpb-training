import { redirect } from "next/navigation";

/** `/coach` has no landing content; the workspace overview lives at `/coach/dashboard`. */
export default function CoachIndexPage() {
  redirect("/coach/dashboard");
}
