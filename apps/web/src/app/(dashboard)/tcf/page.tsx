import { FinanceWorkspace } from "@/components/layout/finance-workspace";
import { TcfList } from "@/components/tcf/tcf-list";

export default function TcfPage() {
  return (
    <FinanceWorkspace>
      <TcfList />
    </FinanceWorkspace>
  );
}
