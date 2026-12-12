import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** `/student` 统一进入训练中心首页。 */
export default function StudentIndexPage() {
  redirect("/student/home");
}
