import { BookingsPageContent } from "@/components/bookings/bookings-page-content";
import { FinanceWorkspace } from "@/components/layout/finance-workspace";

export default function BookingsPage() {
  return (
    <FinanceWorkspace>
      <BookingsPageContent />
    </FinanceWorkspace>
  );
}
