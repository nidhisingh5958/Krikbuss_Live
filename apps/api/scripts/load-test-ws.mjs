import WebSocket from 'ws';

const WS_URL = process.env.LOADTEST_WS_URL ?? 'ws://127.0.0.1:4000/ws';
const MATCH_ID = process.env.LOADTEST_MATCH_ID ?? 'demo';
const CLIENT_COUNT = Number(process.env.LOADTEST_CLIENTS ?? 50);
const DURATION_MS = Number(process.env.LOADTEST_DURATION_MS ?? 8000);
const RECONNECT_SAMPLE_COUNT = Math.min(10, Math.floor(CLIENT_COUNT / 5));

function percentile(values, pct) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((pct / 100) * sorted.length));
  return sorted[idx];
}

async function run() {
  const startWall = Date.now();
  const startCpu = process.cpuUsage();

  const clients = [];
  const latenciesMs = [];
  let connectedCount = 0;
  let failedCount = 0;
  let totalBallsReceived = 0;
  let totalDuplicates = 0;
  let totalGaps = 0;
  let totalReplaysCompleted = 0;
  let reconnectSuccessCount = 0;

  const createClient = (index, since) =>
    new Promise((resolve) => {
      const state = {
        index,
        ws: null,
        seenSeqs: new Set(),
        lastSeq: since ?? 0,
        receivedSeqs: [],
        reconnected: false,
      };

      const params = new URLSearchParams({ matchId: MATCH_ID });
      if (since !== undefined) {
        params.set('since', String(since));
      }

      const ws = new WebSocket(`${WS_URL}?${params.toString()}`);
      state.ws = ws;

      const timer = setTimeout(() => {
        failedCount += 1;
        ws.terminate();
        resolve(state);
      }, 5000);

      ws.once('open', () => {
        clearTimeout(timer);
        connectedCount += 1;
        resolve(state);
      });

      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }

        if (msg.type === 'connected') {
          if (since === undefined) {
            state.lastSeq = msg.lastSeq;
          }
          return;
        }

        if (msg.type === 'replay.complete') {
          totalReplaysCompleted += 1;
          return;
        }

        if (msg.type === 'ball') {
          totalBallsReceived += 1;
          if (!msg.replayed && msg.ball?.createdAt) {
            const latency = Date.now() - Date.parse(msg.ball.createdAt);
            if (Number.isFinite(latency) && latency >= 0) {
              latenciesMs.push(latency);
            }
          }

          if (state.seenSeqs.has(msg.seq)) {
            totalDuplicates += 1;
            return;
          }

          if (state.lastSeq > 0 && msg.seq > state.lastSeq + 1) {
            totalGaps += 1;
          }

          state.seenSeqs.add(msg.seq);
          state.receivedSeqs.push(msg.seq);
          if (msg.seq > state.lastSeq) {
            state.lastSeq = msg.seq;
          }
        }
      });

      ws.once('error', () => {
        clearTimeout(timer);
        failedCount += 1;
        resolve(state);
      });
    });

  // Connect 50 clients (mix of fresh & `since=0` replay joins).
  const created = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => {
      const since = i % 5 === 0 ? 0 : undefined;
      return createClient(i, since);
    }),
  );
  clients.push(...created);

  // Mid-test: intentionally disconnect a sample of clients and reconnect with their lastSeq.
  await new Promise((r) => setTimeout(r, Math.floor(DURATION_MS / 2)));

  const reconnectTargets = clients.slice(0, RECONNECT_SAMPLE_COUNT);
  await Promise.all(
    reconnectTargets.map(async (c) => {
      const savedSeq = c.lastSeq;
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        c.ws.close(1000, 'Simulated disconnect');
      }
      await new Promise((r) => setTimeout(r, 300));
      const reconnected = await createClient(c.index, savedSeq);
      reconnected.reconnected = true;
      clients[c.index] = reconnected;
      if (reconnected.ws && reconnected.ws.readyState === WebSocket.OPEN) {
        reconnectSuccessCount += 1;
      }
    }),
  );

  // Let live deliveries continue flowing.
  await new Promise((r) => setTimeout(r, Math.floor(DURATION_MS / 2)));

  // Check strict ascending ordering per client.
  let outOfOrderCount = 0;
  for (const c of clients) {
    for (let i = 1; i < c.receivedSeqs.length; i++) {
      if (c.receivedSeqs[i] <= c.receivedSeqs[i - 1]) {
        outOfOrderCount += 1;
      }
    }
  }

  for (const c of clients) {
    try {
      c.ws?.close(1000, 'Load test finished');
    } catch {
      // Ignore already-closed sockets during teardown.
    }
  }

  await new Promise((r) => setTimeout(r, 250));

  const cpu = process.cpuUsage(startCpu);
  const mem = process.memoryUsage();
  const totalAttempts = CLIENT_COUNT + RECONNECT_SAMPLE_COUNT;
  const report = {
    clientsRequested: CLIENT_COUNT,
    totalConnectionAttempts: totalAttempts,
    connectionsSucceeded: connectedCount,
    connectionsFailed: failedCount,
    connectionSuccessRate: `${Math.round((connectedCount / totalAttempts) * 1000) / 10}%`,
    reconnectionsAttempted: RECONNECT_SAMPLE_COUNT,
    reconnectionsSucceeded: reconnectSuccessCount,
    replaysCompleted: totalReplaysCompleted,
    totalBallsReceived,
    totalDuplicates,
    totalGaps,
    outOfOrderEvents: outOfOrderCount,
    deliveryLatencyMs: {
      samples: latenciesMs.length,
      p50: percentile(latenciesMs, 50),
      p95: percentile(latenciesMs, 95),
      max: latenciesMs.length > 0 ? Math.max(...latenciesMs) : 0,
    },
    durationMs: Date.now() - startWall,
    clientRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
    clientCpuMs: {
      user: Math.round(cpu.user / 1000),
      system: Math.round(cpu.system / 1000),
    },
  };

  console.log(JSON.stringify(report, null, 2));

  if (failedCount > 0 || totalGaps > 0 || outOfOrderCount > 0 || totalDuplicates > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
