import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppProvider } from "./lib/store";
import { chatSocket } from "./lib/socket";
import TopNav from "./components/TopNav";
import PaymentAd from "./components/PaymentAd";
import ChatPage from "./pages/ChatPage";
import PayPage from "./pages/PayPage";
import AdminPage from "./pages/AdminPage";
import MePage from "./pages/MePage";

// keep the realtime socket alive for the whole session
chatSocket.connect();

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <div className="flex h-full flex-col">
          <TopNav />
          <main className="relative min-h-0 flex-1 pb-12">
            <Routes>
              <Route path="/" element={<ChatPage />} />
              <Route path="/pay" element={<PayPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/me" element={<MePage />} />
              <Route path="*" element={<ChatPage />} />
            </Routes>
          </main>
          <PaymentAd />
        </div>
      </BrowserRouter>
    </AppProvider>
  );
}
