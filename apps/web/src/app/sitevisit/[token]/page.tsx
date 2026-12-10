import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { PublicSiteVisitClient } from "@/components/site-visits/public-site-visit-client";
import { fetchPublicSiteVisit } from "@/lib/public-site-visit-api";

type PageProps = {
  params: Promise<{ token: string }>;
};

export const metadata = {
  title: "Site Visit Confirmation",
  robots: { index: false, follow: false },
};

export default async function SiteVisitPublicPage({ params }: PageProps) {
  const { token } = await params;
  const visit = await fetchPublicSiteVisit(token);
  if (!visit) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-4xl" aria-hidden>
          🔗
        </p>
        <PageHeader
          title="Link not found"
          description="This visit link may have expired or is no longer valid. Please contact your sales consultant for a new link."
        />
      </div>
    );
  }

  return <PublicSiteVisitClient token={token} initial={visit} />;
}
