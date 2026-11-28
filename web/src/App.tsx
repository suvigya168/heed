import { Navigate, Route, Routes } from "react-router-dom";
import GetStarted from "./screens/GetStarted";
import Permissions from "./screens/Permissions";
import Home from "./screens/Home";

export default function App() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-ivory">
      <Routes>
        <Route path="/" element={<GetStarted />} />
        <Route path="/setup/permissions" element={<Permissions />} />
        <Route path="/home" element={<Home />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
