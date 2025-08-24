import "./App.css";
import Main from "./components/Main/Main.js";
import { useState } from "react";
import MyBids from "./components/MyBids";

function App() {
  const [showMyBids, setShowMyBids] = useState(false);
  const [auctionAddresses, setAuctionAddresses] = useState([]); 

  return (
    <div>
      <Main onAuctionsLoaded={setAuctionAddresses} />  
      <div style={{ marginTop: 16 }}>
        <button
          onClick={() => setShowMyBids(s => !s)}
          style={{ background: "#2563eb", color: "white", padding: "8px 12px", borderRadius: 8 }}
        >
          {showMyBids ? "Sakrij moje licitacije" : "Moje licitacije"}
        </button>
      </div>

      {showMyBids && <MyBids addresses={auctionAddresses} />} 
    </div>
  );
}
export default App;
