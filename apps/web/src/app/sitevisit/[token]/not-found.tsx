import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";

export default function SiteVisitNotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md text-center">
        <PageHeader
          title="Visit not found"
          description="This link may be invalid or expired. Contact your sales consultant for help."
        />
        <Link href="/login" className="mt-4 inline-block text-sm font-medium text-primary">
          Agent login
        </Link>
      </div>
    </div>
  );
}
