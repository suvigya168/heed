import { useNavigate } from "react-router-dom";
import HistoryList from "../components/HistoryList";
import { BackHeader } from "../components/ui";
import { t } from "../i18n";

/** Everything sent and received, across all contacts. */
export default function History() {
  const navigate = useNavigate();
  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <BackHeader title={t("home.history")} to="/home" />
      <HistoryList emptyAction={() => navigate("/new")} />
    </main>
  );
}
