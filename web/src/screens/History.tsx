import { useNavigate } from "react-router-dom";
import BottomBar from "../components/BottomBar";
import HistoryList from "../components/HistoryList";
import { BackHeader } from "../components/ui";

/** Everything sent and received, across all contacts. */
export default function History() {
  const navigate = useNavigate();
  return (
    <main className="flex flex-1 flex-col px-6 pt-6">
      <BackHeader title="History" to="/home" />
      <HistoryList emptyAction={() => navigate("/new")} />
      <BottomBar />
    </main>
  );
}
