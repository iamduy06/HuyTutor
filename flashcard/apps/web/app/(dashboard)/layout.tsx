import { SiteHeader } from "@/components/common/SiteHeader";
import { SiteFooter } from "@/components/common/SiteFooter";
import { fetchShopFooterConfig } from "@/lib/footerConfig";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const shopUrl = process.env.SHOP_URL ? process.env.SHOP_URL : "";
  const initialFooterConfig = await fetchShopFooterConfig();

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 bg-[#f8f9fa]">{children}</main>
      <SiteFooter initialConfig={initialFooterConfig} shopUrl={shopUrl} />
    </div>
  );
}
