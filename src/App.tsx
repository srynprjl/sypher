import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppProvider } from "./lib/store";
import { chatSocket } from "./lib/socket";
import { TooltipProvider } from "./components/ui/tooltip";
import PaymentAd from "./components/PaymentAd";
import ChatPage from "./pages/ChatPage";
import PayPage from "./pages/PayPage";
import AdminPage from "./pages/AdminPage";

// keep the realtime socket alive for the whole session
chatSocket.connect();

export default function App() {
  return (
    <TooltipProvider delayDuration={200}>
      <AppProvider>
        <BrowserRouter>
          <div className="flex h-full flex-col">
            <main className="relative min-h-0 flex-1 pb-12">
              <Routes>
                <Route path="/" element={<ChatPage />} />
                {/* invite link — e.g. https://host/s/42 opens that server */}
                <Route path="/s/:id" element={<ChatPage />} />
                <Route path="/pay" element={<PayPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<ChatPage />} />
              </Routes>
            </main>
            <PaymentAd />
          </div>
        </BrowserRouter>
      </AppProvider>
    </TooltipProvider>
  );
}
