import { redirect } from "next/navigation";
import { getServerToken, getServerDeviceId } from "@/lib/serverAuth";
import { getApiUrl } from "@/lib/apiUrl";
import SubAdminBrandingClient from "./client";

export default async function SubAdminBrandingPage() {
  const [token, deviceId] = await Promise.all([getServerToken(), getServerDeviceId()]);
  if (!token) redirect("/login");

  const apiUrl = getApiUrl();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (deviceId) headers["X-Device-Id"] = deviceId;

  const res = await fetch(`${apiUrl}/subadmin/overview`, {
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    redirect("/subadmin");
  }

  const { hasBrandingAccess } = await res.json();
  if (!hasBrandingAccess) {
    redirect("/subadmin");
  }

  return <SubAdminBrandingClient />;
}
