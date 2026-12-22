import { ArrowUpRight, FileText, Printer, QrCode, ShieldCheck, UploadCloud } from "lucide-react";

export default function App() {
  return (
    <main className="shell">
      <nav className="nav">
        <div className="brand"><span className="brand-mark">W</span><span>Wupzi</span></div>
        <a className="login" href="#owner">Shop owner login <ArrowUpRight size={16} /></a>
      </nav>
      <section className="hero">
        <div className="eyebrow"><span className="dot" /> DOCUMENT COLLECTION, SIMPLIFIED</div>
        <h1>From scan to print.<br /><em>Without the hassle.</em></h1>
        <p className="intro">A simpler way for printing shops to receive, organise and print customer documents.</p>
        <div className="actions">
          <a className="primary" href="#how">See how it works <ArrowUpRight size={17} /></a>
          <a className="secondary" href="#owner">I'm a shop owner</a>
        </div>
        <div className="preview">
          <div className="preview-head"><div><span className="mini-mark">W</span> Wupzi <span className="muted">/ Shop inbox</span></div><span className="live">● LIVE PREVIEW</span></div>
          <div className="preview-body">
            <div className="metric"><span>NEW REQUESTS</span><strong>08</strong><small>Ready to review</small></div>
            <div className="order"><div className="avatar">RS</div><div className="order-info"><b>Rahul Sharma</b><small><FileText size={13}/> Aadhaar.pdf · 2 pages</small></div><span className="pending">New</span></div>
            <div className="order"><div className="avatar peach">PK</div><div className="order-info"><b>Priya Kumar</b><small><FileText size={13}/> Application.pdf · 4 pages</small></div><span className="pending">New</span></div>
            <div className="order"><div className="avatar green">AM</div><div className="order-info"><b>Arjun Mehta</b><small><FileText size={13}/> Photo.jpg · 1 file</small></div><span className="done">Done</span></div>
          </div>
        </div>
      </section>
      <section id="how" className="features">
        <div><QrCode/><b>Scan the shop QR</b><p>Customers open the shop's upload page instantly.</p></div>
        <div><UploadCloud/><b>Send documents</b><p>Upload one or more files from a phone.</p></div>
        <div><Printer/><b>Review and print</b><p>Shop owners preview files and print from their computer.</p></div>
      </section>
      <section id="owner" className="owner"><ShieldCheck/><div><b>Built for independent print shops</b><p>Secure, shop-specific document and order management.</p></div></section>
      <footer>© {new Date().getFullYear()} Wupzi · Smart document collection</footer>
    </main>
  );
}
