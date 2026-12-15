"use client";
import { useRouter } from "next/navigation";
import AssetForm from "../AssetForm";

export default function NewAsset() {
  const router = useRouter();
  return <AssetForm onSaved={a => router.push(`/assets/${encodeURIComponent(a.number)}?added=1`)} onCancel={() => router.push("/assets")} />;
}
