"use client";

import { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { proofReceiptFilename, proofReceiptTitle, type ProofReceipt } from "@/lib/proof-receipt";
import { completeVerificationSteps } from "@/lib/verification-ui";

export function ProofReceiptActions({ receipt }: { receipt: ProofReceipt }) {
  const [printRequested, setPrintRequested] = useState(false);

  useEffect(() => {
    if (!printRequested) return;
    const finishPrint = () => setPrintRequested(false);
    window.addEventListener("afterprint", finishPrint, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", finishPrint);
  }, [printRequested]);

  function downloadReceipt() {
    const data = JSON.stringify(receipt, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = proofReceiptFilename(receipt);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return (
    <>
      <div className="proof-receipt-actions flex flex-wrap items-center gap-2" role="group" aria-label="Export proof">
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Export proof</span>
        <button
          type="button"
          onClick={downloadReceipt}
          className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-slate-100"
        >
          <Download className="size-3.5" aria-hidden="true" />
          Download JSON
        </button>
        <button
          type="button"
          onClick={() => setPrintRequested(true)}
          className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-slate-100"
        >
          <Printer className="size-3.5" aria-hidden="true" />
          Print / Save as PDF
        </button>
      </div>
      {printRequested ? <ProofReceiptPrintView receipt={receipt} /> : null}
    </>
  );
}

function ProofReceiptPrintView({ receipt }: { receipt: ProofReceipt }) {
  const steps = completeVerificationSteps(receipt.steps);
  const version = receipt.record?.version;
  const chainId = receipt.asset?.chainId;

  return (
    <article className="proof-receipt-print" aria-label="Printable proof receipt">
      <header className="receipt-header">
        <div>
          <p className="receipt-brand">SentinelProof</p>
          <p className="receipt-muted">Integrity verification receipt</p>
        </div>
        <div className={`receipt-status receipt-status-${receipt.outcome}`}>
          <h1>{proofReceiptTitle(receipt.outcome)}</h1>
          <p>{receipt.outcome.replace(/_/g, " ")}</p>
        </div>
      </header>

      {receipt.simulation ? (
        <p className="receipt-simulation" role="note">SIMULATION - this result is from a demo flow.</p>
      ) : null}
      <p className="receipt-message">{receipt.message || "No verification message was provided."}</p>

      <div className="receipt-grid">
        <section className="receipt-section">
          <h2>Verification</h2>
          <dl className="receipt-data-grid">
            <div><dt>Checked at</dt><dd>{receipt.at}</dd></div>
            <div><dt>Asset</dt><dd>{receipt.asset?.name ?? "Not associated with an asset"}</dd></div>
            <div><dt>Contract</dt><dd className="receipt-hash">{receipt.asset?.contractAddress ?? "Not available"}</dd></div>
            <div><dt>Network</dt><dd>{receipt.asset?.networkName ?? "Not available"}</dd></div>
            <div><dt>Chain ID</dt><dd>{chainId ?? "Not available"}</dd></div>
            <div><dt>File fingerprint (SHA-256)</dt><dd className="receipt-hash">{receipt.fileHash ?? "Not available"}</dd></div>
            <div><dt>Registered fingerprint</dt><dd className="receipt-hash">{receipt.record?.fileHash ?? "Not available"}</dd></div>
            {receipt.matchedOlderVersion ? (
              <div><dt>Matching earlier version</dt><dd>v{receipt.matchedOlderVersion}</dd></div>
            ) : null}
          </dl>
        </section>

        <section className="receipt-section">
          <h2>Registry proof</h2>
          <dl className="receipt-data-grid">
            <div><dt>TAR ID</dt><dd className="receipt-hash">{receipt.record?.tarId ?? "Not available"}</dd></div>
            <div><dt>Registry version</dt><dd>{version ?? "Not reached"}</dd></div>
            <div><dt>Record checksum</dt><dd className="receipt-hash">{receipt.record?.checksum ?? "Not available"}</dd></div>
            <div><dt>Recomputed checksum</dt><dd className="receipt-hash">{receipt.recomputedChecksum ?? "Not available"}</dd></div>
            <div><dt>On-chain checksum</dt><dd className="receipt-hash">{receipt.onChainChecksum ?? "Not available"}</dd></div>
          </dl>
        </section>
      </div>

      <section className="receipt-section">
        <h2>Verification steps</h2>
        <ol className="receipt-steps">
          {steps.map((step) => (
            <li className="receipt-step" key={step.key}>
              <div className="receipt-step-heading">
                <span>{step.label}</span>
                <strong>{step.status === "ok" ? "Passed" : step.status === "fail" ? "Failed" : "Not reached"}</strong>
              </div>
              {step.detail ? <p>{step.detail}</p> : null}
            </li>
          ))}
        </ol>
      </section>

      <aside className="receipt-recheck">
        <h2>How to re-check this yourself</h2>
        <ol>
          <li>Compute SHA-256 of your copy of the file and compare it with the file fingerprint above.</li>
          <li>
            {version
              ? `Read getChecksum(${version - 1}) on the contract address above, on chain ${chainId ?? "not available"}.`
              : "The record version is unavailable, so its contract checksum index cannot be derived."}
          </li>
          <li>Compare the on-chain value with the record checksum above.</li>
        </ol>
      </aside>

      <footer className="receipt-footer">
        Receipt data is the verification result returned to SentinelProof; missing values mean a check was not reached or its evidence was unavailable.
      </footer>
    </article>
  );
}
