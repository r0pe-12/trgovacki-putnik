// Šalje rezultat mjerenja lokalnom serveru (tools/bench_server.py).
// Kad servera nema (obična stranica), neuspjeh se tiho ignoriše.
export async function report(kind, data = null) {
  const body = JSON.stringify({
    kind,
    data,
    userAgent: navigator.userAgent,
    time: new Date().toISOString(),
  });
  try {
    await fetch("/bench-result", { method: "POST", body, keepalive: body.length < 60000 });
  } catch {
    // bez servera za mjerenja
  }
}
