import type { Metadata } from "next";
import { getBoardDataAction } from "@/app/actions";
import { SummaryView } from "@/components/SummaryView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สรุปงาน | งานอาจารย์เปรม",
  description: "สรุปภาพรวมงานที่ต้องลงมือทำ งานรอผล และข้อสังเกตจากกระดานงาน",
};

export default async function SummaryPage() {
  const initialData = await getBoardDataAction();
  const fetchedAt = new Date().toISOString();

  return <SummaryView initialData={initialData} fetchedAt={fetchedAt} />;
}
