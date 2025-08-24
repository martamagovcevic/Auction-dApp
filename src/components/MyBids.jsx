import { useEffect, useMemo, useState } from "react";
import Web3 from "web3";

const FROM_BLOCK = Number(process.env.REACT_APP_DEPLOYMENT_BLOCK || 0);

// Event signature from your contract:
//   event HighestBidIncreased(address bidder, uint amount);
const EVENT_SIG = "HighestBidIncreased(address,uint256)";
const INPUTS = [
  { indexed: false, name: "bidder", type: "address" },
  { indexed: false, name: "amount", type: "uint256" },
];

export default function MyBids({ addresses = [] }) {
  const [account, setAccount] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  // Deduplicate and normalize addresses or a dependency array
  const uniqAddresses = useMemo(
    () =>
      Array.from(
        new Set((addresses || []).map((a) => (a || "").toLowerCase()))
      ),
    [addresses]
  );

  /**
   * Effect: fetch and assemble the bidding history.
   * Runs on: addresses change or manual refresh button click.
   */
  useEffect(() => {
    (async () => {
      try {
        if (!window.ethereum) throw new Error("MetaMask nije detektovan.");
        if (!uniqAddresses.length)
          throw new Error("Nije prosleđen spisak adresa aukcija.");

        setLoading(true);
        setErr("");

        //  Bootstrap web3 + get connected account
        const web3 = new Web3(window.ethereum);
        const [addr] = await window.ethereum.request({
          method: "eth_requestAccounts",
        });
        const me = addr.toLowerCase();
        setAccount(me);

        // Pre-calculate block range and topic0 for the target event
        const toBlock = await web3.eth.getBlockNumber();
        const topic0 = Web3.utils.sha3(EVENT_SIG);

        //  Fetch logs for each Auction address
        //    No topic filter by bidder, since bidder is NOT indexed in your event
        const perAddrLogs = await Promise.all(
          uniqAddresses.map(async (a) => {
            try {
              const logs = await web3.eth.getPastLogs({
                address: a,
                fromBlock: FROM_BLOCK,
                toBlock,
                topics: [topic0],
              });
              return logs;
            } catch {
              // If one address fails, skip it
              return [];
            }
          })
        );
        const allLogs = perAddrLogs.flat();

        //  Decode and keep ONLY logs where bidder == my account
        //    Also deduplicate by (txHash, logIndex) to avoid duplicates in StrictMode
        const seen = new Set();
        const mine = [];
        for (const l of allLogs) {
          const key = `${l.transactionHash}_${l.logIndex}`;
          if (seen.has(key)) continue;
          seen.add(key);

          try {
            // decodeLog requires data + topics

            const dec = web3.eth.abi.decodeLog(INPUTS, l.data, []);
            const bidder = String(dec.bidder).toLowerCase();
            if (bidder !== me) continue;

            mine.push({ log: l, amountWei: dec.amount.toString() });
          } catch {
            // If decoding fails, ignore this log
          }
        }

        //  Enrich with block timestamps (batch getBlock on unique block numbers)
        const uniqBlocks = [...new Set(mine.map((x) => x.log.blockNumber))];
        const blocks = await Promise.all(
          uniqBlocks.map((bn) => web3.eth.getBlock(bn))
        );
        const ts = Object.fromEntries(
          blocks.map((b) => [b.number, b.timestamp])
        );

        // Final table rows: format amount in ETH, keep original WEI for very small values
        const table = mine
          .map((x) => {
            const amountEth = Number(web3.utils.fromWei(x.amountWei, "ether"));
            return {
              tx: x.log.transactionHash,
              auction: x.log.address,
              amountWei: x.amountWei,
              amountEth,
              timeMs: Number(ts[x.log.blockNumber] || 0) * 1000,
            };
          })
          .sort((a, b) => b.timeMs - a.timeMs);

        setRows(table);
      } catch (e) {
        setErr(e.message || String(e));
      } finally {
        setLoading(false);
      }
    })();
    // Rerun when addresses change or refresh is clicked
  }, [uniqAddresses.join(","), refreshTick]);

  // All amounts shown in ETH (string-based to preserve tiny values)
  // Trims trailing zeros and caps to 12 decimals.
  const renderAmount = (r) => {
    const s = Web3.utils.fromWei(r.amountWei, "ether");
    const [intPart, fracPart = ""] = s.split(".");
    if (!fracPart) return `${intPart} ETH`;
    const trimmed = fracPart.replace(/0+$/, ""); // drop trailing zeros
    const limited = trimmed.slice(0, 12); // show up to 12 decimals
    return `${intPart}${limited ? "." + limited : ""} ETH`;
  };

  return (
    <div
      style={{
        maxWidth: 768,
        margin: "0 auto",
        padding: 24,
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xl font-bold">Istorija licitacija</h2>
        <div className="text-sm opacity-80">
          Skenirano je {uniqAddresses.length} aukcija
        </div>
      </div>

      {account && (
        <p className="text-sm mb-4">
          Adresa: <span className="font-mono">{account}</span>
        </p>
      )}

      <div className="mb-4">
        <button
          onClick={() => setRefreshTick((n) => n + 1)}
          style={{
            background: "#374151",
            color: "white",
            padding: "6px 10px",
            borderRadius: 8,
          }}
          disabled={loading}
          title="Ponovo ucitajte podatke"
        >
          {loading ? "Ucitavanje licitacija…" : "Osvezi listu licitacija"}
        </button>
      </div>

      {err && <p className="text-red-600 mb-2">Greska {err}</p>}
      {!loading && !err && rows.length === 0 && (
        <p>Za ovu adresu jos nema licitacija</p>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="p-2 border">Aukcija (ugovor)</th>
                <th className="p-2 border text-right">Iznos</th>
                <th className="p-2 border">Vreme</th>
                <th className="p-2 border">Transakcija</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.tx + i}>
                  <td className="p-2 border font-mono">
                    {r.auction.slice(0, 6)}…{r.auction.slice(-4)}
                  </td>
                  <td className="p-2 border text-right">{renderAmount(r)}</td>
                  <td className="p-2 border">
                    {r.timeMs ? new Date(r.timeMs).toLocaleString() : "—"}
                  </td>
                  <td className="p-2 border">
                    <a
                      className="text-blue-600 underline"
                      href={`https://sepolia.etherscan.io/tx/${r.tx}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {r.tx.slice(0, 10)}…
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs opacity-70 mt-2">
            Ukupno: {rows.length} licitacija na {uniqAddresses.length} aukcija
          </p>
        </div>
      )}
    </div>
  );
}
